"""Synchronous LangGraph state machine and HITL workflow for the Focus Coach."""

import json
import os
from typing import Any, Literal

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt
from pydantic import BaseModel

from focusapp.ai.checkpointer import get_checkpointer, verify_thread_ownership
from focusapp.ai.prompts import (
    COURTESY_RESPONSE_PROMPT,
    GENERAL_REPLY_PROMPT,
    GROUNDED_RESPONSE_PROMPT,
    INTENT_CLASSIFICATION_PROMPT,
    PRESET_CLARIFICATION_EXTRACTION_PROMPT,
    RAG_TASK_HISTORY_PROMPT,
    format_clarification_question,
)
from focusapp.ai.state import FocusCoachState
from focusapp.ai.tools import (
    DEFAULT_COMPLETED_DAYS,
    DEFAULT_STATS_DAYS,
    DEFAULT_UPCOMING_DAYS,
    MAX_BREAK_DURATION_MINUTES,
    MAX_PRESET_NAME_LENGTH,
    MAX_STATS_DAYS,
    MAX_TOTAL_SESSIONS,
    MAX_WORK_DURATION_MINUTES,
    create_custom_preset,
    get_completed_tasks,
    get_focus_stats,
    get_upcoming_tasks,
    list_user_presets,
    search_task_history,
)

DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
_PRESET_PARAM_KEYS = (
    "name",
    "work_duration",
    "break_duration",
    "total_sessions",
    "timer_type",
)
_APPROVAL_TOKENS = {"yes", "y", "approve", "approved", "confirm", "ok", "true"}
_CANCEL_TOKENS = {"cancel", "stop", "never mind", "nevermind", "abort", "quit"}


class IntentClassification(BaseModel):
    """Structured LLM output for routing Focus Coach user turns."""

    intent: Literal[
        "greeting_or_courtesy",
        "task_or_history_query",
        "stats_query",
        "list_presets",
        "create_preset",
        "general_help",
        "out_of_scope",
    ]
    days: int | None = None
    search_query: str | None = None
    name: str | None = None
    work_duration: int | None = None
    break_duration: int | None = None
    total_sessions: int | None = None
    timer_type: str | None = None


class ClarificationExtraction(BaseModel):
    """Structured LLM output for parsing missing preset details on resume."""

    name: str | None = None
    work_duration: int | None = None
    break_duration: int | None = None
    total_sessions: int | None = None
    timer_type: str | None = None


def get_focus_coach_llm():
    """Lazily construct the Groq chat model from runtime environment variables."""
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GROQ_API_KEY must be configured to invoke the Focus Coach LLM."
        )

    from langchain_groq import ChatGroq

    model_name = os.getenv("GROQ_MODEL", DEFAULT_GROQ_MODEL).strip() or DEFAULT_GROQ_MODEL
    return ChatGroq(
        model=model_name,
        groq_api_key=api_key,
        temperature=0,
        max_retries=2,
        request_timeout=30,
    )


def _require_user_id(state: FocusCoachState) -> int:
    user_id = state.get("user_id")
    if not isinstance(user_id, int) or isinstance(user_id, bool) or user_id <= 0:
        raise ValueError("Authenticated server-supplied user_id is required.")

    thread_id = state.get("thread_id")
    if thread_id is not None and not verify_thread_ownership(thread_id, user_id):
        raise PermissionError("Thread does not belong to the authenticated user.")

    return user_id


def _extract_text_content(response: Any) -> str:
    content = getattr(response, "content", response)
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(item["text"])
            elif isinstance(item, str):
                parts.append(item)
        return " ".join(parts).strip()
    return str(content).strip()


def _is_valid_strict_int(value: Any, min_val: int, max_val: int) -> bool:
    return (
        isinstance(value, int)
        and not isinstance(value, bool)
        and min_val <= value <= max_val
    )


def _inspect_preset_params(params: dict[str, Any]) -> tuple[list[str], list[str], dict[str, Any]]:
    cleaned: dict[str, Any] = {}
    missing: list[str] = []
    invalid: list[str] = []

    raw_name = params.get("name")
    if raw_name is None:
        missing.append("name")
    elif not isinstance(raw_name, str) or not raw_name.strip() or len(raw_name.strip()) > MAX_PRESET_NAME_LENGTH:
        invalid.append("name")
    else:
        cleaned["name"] = raw_name.strip()

    bounds = {
        "work_duration": MAX_WORK_DURATION_MINUTES,
        "break_duration": MAX_BREAK_DURATION_MINUTES,
        "total_sessions": MAX_TOTAL_SESSIONS,
    }
    for key, upper in bounds.items():
        val = params.get(key)
        if val is None:
            missing.append(key)
        elif not _is_valid_strict_int(val, 1, upper):
            invalid.append(key)
        else:
            cleaned[key] = val

    raw_timer_type = params.get("timer_type")
    if isinstance(raw_timer_type, str) and raw_timer_type.strip():
        cleaned["timer_type"] = raw_timer_type.strip().lower()
    else:
        cleaned["timer_type"] = "custom"

    return missing, invalid, cleaned


def _merge_preset_params(
    current_params: dict[str, Any],
    updates: dict[str, Any],
) -> dict[str, Any]:
    merged = {k: v for k, v in current_params.items() if k in _PRESET_PARAM_KEYS}
    for key in _PRESET_PARAM_KEYS:
        if key in updates and updates[key] is not None:
            merged[key] = updates[key]
    return merged


def _parse_approval_decision(decision: Any) -> bool:
    if isinstance(decision, bool):
        return decision
    if isinstance(decision, dict):
        return bool(decision.get("approved", False))
    if isinstance(decision, str):
        return decision.strip().lower() in _APPROVAL_TOKENS
    return False


def get_focus_coach_graph(checkpointer: Any = None, llm: Any = None):
    """Compile and return the Focus Coach StateGraph lazily.

    When ``checkpointer`` is omitted, uses the PostgreSQL checkpointer factory.
    When ``llm`` is omitted, resolves ``get_focus_coach_llm()`` dynamically at call time.
    """

    def _resolve_llm():
        return llm if llm is not None else get_focus_coach_llm()

    def intent_router(state: FocusCoachState) -> dict[str, Any]:
        _require_user_id(state)
        message = (state.get("message") or "").strip()
        if not message:
            return {
                "intent": "general_help",
                "extracted_params": {},
                "needs_clarification": False,
                "clarification_question": None,
                "draft_preset": None,
                "reply": "",
            }

        recent_history = list(state.get("messages") or [])[-6:]
        classifier = _resolve_llm().with_structured_output(IntentClassification)
        classification: IntentClassification = classifier.invoke(
            [
                SystemMessage(content=INTENT_CLASSIFICATION_PROMPT),
                *recent_history,
                HumanMessage(content=message),
            ]
        )

        extracted: dict[str, Any] = {}
        if classification.days is not None:
            extracted["days"] = classification.days
        if classification.search_query is not None and classification.search_query.strip():
            extracted["search_query"] = classification.search_query.strip()
        for key in _PRESET_PARAM_KEYS:
            value = getattr(classification, key)
            if value is not None:
                extracted[key] = value

        return {
            "intent": classification.intent,
            "extracted_params": extracted,
            "needs_clarification": False,
            "clarification_question": None,
            "draft_preset": None,
            "reply": "",
            "messages": [HumanMessage(content=message)],
        }

    def stats_node(state: FocusCoachState) -> dict[str, Any]:
        user_id = _require_user_id(state)
        params = state.get("extracted_params") or {}
        raw_days = params.get("days")
        if _is_valid_strict_int(raw_days, 1, MAX_STATS_DAYS):
            days = raw_days
        elif isinstance(raw_days, int) and not isinstance(raw_days, bool) and raw_days > MAX_STATS_DAYS:
            days = MAX_STATS_DAYS
        else:
            days = DEFAULT_STATS_DAYS

        stats = get_focus_stats(user_id=user_id, days=days)
        user_message = (state.get("message") or "Summarize my focus stats.").strip()
        response = _resolve_llm().invoke(
            [
                SystemMessage(content=GROUNDED_RESPONSE_PROMPT),
                HumanMessage(
                    content=(
                        f"User question: {user_message}\n"
                        f"Verified focus stats JSON:\n{json.dumps(stats)}"
                    )
                ),
            ]
        )
        reply = _extract_text_content(response)
        return {
            "reply": reply,
            "messages": [AIMessage(content=reply)],
        }

    def list_presets_node(state: FocusCoachState) -> dict[str, Any]:
        user_id = _require_user_id(state)
        presets = list_user_presets(user_id=user_id)
        if not presets:
            reply = (
                "You do not have any saved custom presets yet. "
                "Tell me a preset name, work minutes, break minutes, and session count if you want to create one."
            )
        else:
            lines = [
                f"- {preset['name']}: {preset['work_duration']}m focus / "
                f"{preset['break_duration']}m break (long break {preset['long_break']}m)"
                for preset in presets
            ]
            reply = "Your saved custom presets:\n" + "\n".join(lines)

        return {
            "reply": reply,
            "messages": [AIMessage(content=reply)],
        }

    def ambiguity_gate(state: FocusCoachState) -> dict[str, Any]:
        _require_user_id(state)
        current_params = dict(state.get("extracted_params") or {})
        missing_fields, invalid_fields, cleaned_params = _inspect_preset_params(
            current_params
        )

        if not missing_fields and not invalid_fields:
            return {
                "extracted_params": cleaned_params,
                "needs_clarification": False,
                "clarification_question": None,
            }

        question = format_clarification_question(missing_fields, invalid_fields)
        clarification_response = interrupt(
            {
                "type": "clarification",
                "question": question,
                "missing_fields": missing_fields,
                "invalid_fields": invalid_fields,
                "current_params": current_params,
            }
        )

        if isinstance(clarification_response, str):
            text = clarification_response.strip()
            if text.lower() in _CANCEL_TOKENS:
                reply = "Preset creation cancelled. No changes were saved."
                return {
                    "needs_clarification": False,
                    "clarification_question": None,
                    "draft_preset": None,
                    "reply": reply,
                    "messages": [HumanMessage(content=text), AIMessage(content=reply)],
                }

            extractor = _resolve_llm().with_structured_output(ClarificationExtraction)
            parsed: ClarificationExtraction = extractor.invoke(
                [
                    SystemMessage(content=PRESET_CLARIFICATION_EXTRACTION_PROMPT),
                    HumanMessage(
                        content=(
                            f"Already collected params: {json.dumps(current_params)}\n"
                            f"Clarification reply: {text}"
                        )
                    ),
                ]
            )
            merged = _merge_preset_params(current_params, parsed.model_dump())
            updated_messages = [HumanMessage(content=text)]
        elif isinstance(clarification_response, dict):
            if clarification_response.get("cancelled"):
                reply = "Preset creation cancelled. No changes were saved."
                return {
                    "needs_clarification": False,
                    "clarification_question": None,
                    "draft_preset": None,
                    "reply": reply,
                    "messages": [AIMessage(content=reply)],
                }
            merged = _merge_preset_params(current_params, clarification_response)
            updated_messages = []
        else:
            merged = current_params
            updated_messages = []

        next_missing, next_invalid, next_cleaned = _inspect_preset_params(merged)
        if not next_missing and not next_invalid:
            result: dict[str, Any] = {
                "extracted_params": next_cleaned,
                "needs_clarification": False,
                "clarification_question": None,
            }
            if updated_messages:
                result["messages"] = updated_messages
            return result

        next_question = format_clarification_question(next_missing, next_invalid)
        result = {
            "extracted_params": merged,
            "needs_clarification": True,
            "clarification_question": next_question,
        }
        if updated_messages:
            result["messages"] = updated_messages
        return result

    def preset_approval_node(state: FocusCoachState) -> dict[str, Any]:
        _require_user_id(state)
        params = state.get("extracted_params") or {}
        draft = {
            "name": params["name"],
            "work_duration": params["work_duration"],
            "break_duration": params["break_duration"],
            "total_sessions": params["total_sessions"],
            "timer_type": params.get("timer_type", "custom"),
        }
        decision = interrupt(
            {
                "type": "preset_approval",
                "draft_preset": draft,
                "question": (
                    f"Approve creating preset '{draft['name']}' "
                    f"({draft['work_duration']}m work / {draft['break_duration']}m break, "
                    f"{draft['total_sessions']} sessions, timer_type='{draft['timer_type']}')?"
                ),
            }
        )
        approved = _parse_approval_decision(decision)
        return {
            "draft_preset": {**draft, "approved": approved},
        }

    def preset_execute_node(state: FocusCoachState) -> dict[str, Any]:
        user_id = _require_user_id(state)
        draft = state.get("draft_preset") or {}
        if not draft.get("approved"):
            reply = "Preset creation cancelled. Your saved presets were not modified."
            return {
                "draft_preset": None,
                "reply": reply,
                "messages": [AIMessage(content=reply)],
            }

        try:
            created = create_custom_preset(
                user_id=user_id,
                name=draft["name"],
                work_duration=draft["work_duration"],
                break_duration=draft["break_duration"],
                total_sessions=draft["total_sessions"],
                timer_type=draft.get("timer_type", "custom"),
            )
        except ValueError as exc:
            reply = f"Could not create preset: {exc}"
            return {
                "draft_preset": None,
                "reply": reply,
                "messages": [AIMessage(content=reply)],
            }

        reply = (
            f"Saved custom preset '{created['name']}': "
            f"{created['work_duration']}m focus / {created['break_duration']}m break "
            f"for {created['total_sessions']} sessions."
        )
        return {
            "draft_preset": created,
            "reply": reply,
            "messages": [AIMessage(content=reply)],
        }

    def courtesy_node(state: FocusCoachState) -> dict[str, Any]:
        _require_user_id(state)
        message = (state.get("message") or "").strip()
        response = _resolve_llm().invoke(
            [
                SystemMessage(content=COURTESY_RESPONSE_PROMPT),
                HumanMessage(content=message),
            ]
        )
        reply = _extract_text_content(response)
        return {
            "reply": reply,
            "messages": [AIMessage(content=reply)],
        }

    def rag_query_node(state: FocusCoachState) -> dict[str, Any]:
        user_id = _require_user_id(state)
        params = state.get("extracted_params") or {}
        message = (state.get("message") or "").strip()

        raw_days = params.get("days")
        if _is_valid_strict_int(raw_days, 1, MAX_STATS_DAYS):
            upcoming_days = raw_days
            completed_days = raw_days
        elif (
            isinstance(raw_days, int)
            and not isinstance(raw_days, bool)
            and raw_days > MAX_STATS_DAYS
        ):
            upcoming_days = MAX_STATS_DAYS
            completed_days = MAX_STATS_DAYS
        else:
            upcoming_days = DEFAULT_UPCOMING_DAYS
            completed_days = DEFAULT_COMPLETED_DAYS

        search_query = str(params.get("search_query") or message).strip()
        upcoming_tasks = get_upcoming_tasks(user_id=user_id, days=upcoming_days)
        completed_tasks = get_completed_tasks(user_id=user_id, days=completed_days)
        semantic_matches = (
            search_task_history(user_id=user_id, query=search_query)
            if search_query
            else []
        )

        context_payload = {
            "upcoming_tasks": upcoming_tasks,
            "completed_tasks": completed_tasks,
            "semantic_matches": semantic_matches,
        }
        response = _resolve_llm().invoke(
            [
                SystemMessage(content=RAG_TASK_HISTORY_PROMPT),
                HumanMessage(
                    content=(
                        f"User question: {message}\n"
                        f"Verified task context JSON:\n{json.dumps(context_payload)}"
                    )
                ),
            ]
        )
        reply = _extract_text_content(response)
        return {
            "reply": reply,
            "messages": [AIMessage(content=reply)],
        }

    def general_reply_node(state: FocusCoachState) -> dict[str, Any]:
        _require_user_id(state)
        intent = state.get("intent") or "general_help"
        message = (state.get("message") or "").strip()
        response = _resolve_llm().invoke(
            [
                SystemMessage(content=GENERAL_REPLY_PROMPT),
                HumanMessage(content=f"Intent: {intent}\nUser message: {message}"),
            ]
        )
        reply = _extract_text_content(response)
        return {
            "reply": reply,
            "messages": [AIMessage(content=reply)],
        }

    def _route_after_intent(state: FocusCoachState) -> str:
        intent = state.get("intent")
        if intent == "greeting_or_courtesy":
            return "courtesy_node"
        if intent == "task_or_history_query":
            return "rag_query_node"
        if intent == "stats_query":
            return "stats_node"
        if intent == "list_presets":
            return "list_presets_node"
        if intent == "create_preset":
            return "ambiguity_gate"
        return "general_reply_node"

    def _route_after_ambiguity(state: FocusCoachState) -> str:
        if state.get("reply") and not state.get("needs_clarification"):
            return END
        if state.get("needs_clarification"):
            return "ambiguity_gate"
        return "preset_approval_node"

    builder = StateGraph(FocusCoachState)
    builder.add_node("intent_router", intent_router)
    builder.add_node("courtesy_node", courtesy_node)
    builder.add_node("rag_query_node", rag_query_node)
    builder.add_node("stats_node", stats_node)
    builder.add_node("list_presets_node", list_presets_node)
    builder.add_node("ambiguity_gate", ambiguity_gate)
    builder.add_node("preset_approval_node", preset_approval_node)
    builder.add_node("preset_execute_node", preset_execute_node)
    builder.add_node("general_reply_node", general_reply_node)

    builder.add_edge(START, "intent_router")
    builder.add_conditional_edges(
        "intent_router",
        _route_after_intent,
        {
            "courtesy_node": "courtesy_node",
            "rag_query_node": "rag_query_node",
            "stats_node": "stats_node",
            "list_presets_node": "list_presets_node",
            "ambiguity_gate": "ambiguity_gate",
            "general_reply_node": "general_reply_node",
        },
    )
    builder.add_edge("courtesy_node", END)
    builder.add_edge("rag_query_node", END)
    builder.add_edge("stats_node", END)
    builder.add_edge("list_presets_node", END)
    builder.add_edge("general_reply_node", END)
    builder.add_conditional_edges(
        "ambiguity_gate",
        _route_after_ambiguity,
        {
            "ambiguity_gate": "ambiguity_gate",
            "preset_approval_node": "preset_approval_node",
            END: END,
        },
    )
    builder.add_edge("preset_approval_node", "preset_execute_node")
    builder.add_edge("preset_execute_node", END)

    resolved_checkpointer = (
        checkpointer if checkpointer is not None else get_checkpointer()
    )
    return builder.compile(checkpointer=resolved_checkpointer)
