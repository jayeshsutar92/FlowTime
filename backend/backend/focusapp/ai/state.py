from typing import Annotated, Any, TypedDict

from langgraph.graph.message import AnyMessage, add_messages


class FocusCoachState(TypedDict, total=False):
    """Typed state schema persisted per user-isolated LangGraph thread."""

    user_id: int
    thread_id: str
    message: str
    messages: Annotated[list[AnyMessage], add_messages]
    intent: str | None
    extracted_params: dict[str, Any]
    needs_clarification: bool
    clarification_question: str | None
    draft_preset: dict[str, Any] | None
    reply: str
