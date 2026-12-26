"""Deterministic Django ORM tools for the FlowTime AI Focus Coach.

Security invariant: every function requires a trusted server-supplied ``user_id``
from authenticated state. Never expose ``user_id`` as an LLM-controllable
argument, and never execute raw SQL.
"""

from datetime import timedelta
import logging
import os
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr, field_validator

logger = logging.getLogger(__name__)

MIN_STATS_DAYS = 1
MAX_STATS_DAYS = 90
DEFAULT_STATS_DAYS = 7

DEFAULT_UPCOMING_DAYS = 14
DEFAULT_COMPLETED_DAYS = 7
DEFAULT_SEARCH_LIMIT = 5
MAX_SEARCH_LIMIT = 20
MAX_SEARCH_QUERY_LENGTH = 500

MAX_PRESET_NAME_LENGTH = 100
MAX_WORK_DURATION_MINUTES = 240
MAX_BREAK_DURATION_MINUTES = 120
MAX_TOTAL_SESSIONS = 20
DEFAULT_LONG_BREAK_MINUTES = 15


class UserScopedInput(BaseModel):
    """Schema validating a positive integer server-supplied user ID."""

    model_config = ConfigDict(extra="forbid")

    user_id: StrictInt = Field(gt=0)


class FocusStatsInput(UserScopedInput):
    """Schema validating inputs for ``get_focus_stats``."""

    days: StrictInt = Field(default=DEFAULT_STATS_DAYS, ge=MIN_STATS_DAYS)


class TaskWindowInput(UserScopedInput):
    """Schema validating lookahead/lookback days for task queries."""

    days: StrictInt = Field(default=DEFAULT_UPCOMING_DAYS, ge=MIN_STATS_DAYS)


class TaskSearchInput(UserScopedInput):
    """Schema validating inputs for ``search_task_history``."""

    query: StrictStr = Field(min_length=1, max_length=MAX_SEARCH_QUERY_LENGTH)
    limit: StrictInt = Field(default=DEFAULT_SEARCH_LIMIT, ge=1)

    @field_validator("query")
    @classmethod
    def validate_query(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Search query must not be empty.")
        return stripped


class CreateCustomPresetInput(UserScopedInput):
    """Strict validation schema for custom timer preset creation."""

    name: StrictStr = Field(min_length=1, max_length=MAX_PRESET_NAME_LENGTH)
    work_duration: StrictInt = Field(ge=1, le=MAX_WORK_DURATION_MINUTES)
    break_duration: StrictInt = Field(ge=1, le=MAX_BREAK_DURATION_MINUTES)
    total_sessions: StrictInt = Field(ge=1, le=MAX_TOTAL_SESSIONS)
    timer_type: StrictStr = Field(default="custom")

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Preset name must not be empty.")
        if len(stripped) > MAX_PRESET_NAME_LENGTH:
            raise ValueError(
                f"Preset name must be at most {MAX_PRESET_NAME_LENGTH} characters."
            )
        return stripped

    @field_validator("timer_type")
    @classmethod
    def validate_timer_type(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized == "default":
            raise ValueError(
                "Cannot create or modify a 'default' timer preset; "
                "the fixed 25/5/4 Default Timer is protected."
            )
        if normalized != "custom":
            raise ValueError("timer_type must be 'custom'.")
        return normalized


def _serialize_preset_summary(
    preset: Any,
    build_preset_payload: Any,
    total_sessions: int | None = None,
) -> dict[str, Any]:
    payload = build_preset_payload(preset, sessions_before_long_break=total_sessions)
    return {
        "id": payload["id"],
        "name": payload["name"],
        "work_duration": payload["work_duration"],
        "break_duration": payload["break_duration"],
        "short_break": payload["short_break"],
        "long_break": payload["long_break"],
        "total_sessions": total_sessions,
        "timer_type": "custom",
    }


def get_focus_stats(user_id: int, days: int = DEFAULT_STATS_DAYS) -> dict[str, Any]:
    """Query deterministic PostgreSQL focus session aggregates for one user.

    Window length is bounded to ``1..90`` days (values above 90 are capped to 90).
    """
    validated = FocusStatsInput(user_id=user_id, days=days)
    window_days = min(validated.days, MAX_STATS_DAYS)

    from django.db.models import Avg, Count, Q, Sum
    from django.utils import timezone

    from focusapp.models import Session
    from focusapp.views import get_completed_streak

    since = timezone.now() - timedelta(days=window_days)
    aggregates = (
        Session.objects.filter(
            user_id=validated.user_id,
            created_at__gte=since,
        )
        .exclude(status=Session.STATUS_RUNNING)
        .aggregate(
            total_sessions=Count("id"),
            completed_sessions=Count("id", filter=Q(completed=True)),
            skipped_sessions=Count("id", filter=Q(status=Session.STATUS_CANCELLED)),
            total_focus_minutes=Sum("work_duration", filter=Q(completed=True)),
            average_focus_minutes=Avg("work_duration", filter=Q(completed=True)),
        )
    )

    total_sessions = int(aggregates["total_sessions"] or 0)
    completed_sessions = int(aggregates["completed_sessions"] or 0)
    skipped_sessions = int(aggregates["skipped_sessions"] or 0)
    total_focus_minutes = int(aggregates["total_focus_minutes"] or 0)
    avg_raw = aggregates["average_focus_minutes"]
    average_focus_minutes = round(float(avg_raw), 1) if avg_raw is not None else 0.0
    completion_rate = (
        round(completed_sessions / total_sessions, 4) if total_sessions > 0 else 0.0
    )
    skip_rate = (
        round(skipped_sessions / total_sessions, 4) if total_sessions > 0 else 0.0
    )
    current_streak = int(get_completed_streak(validated.user_id))

    return {
        "days": window_days,
        "total_sessions": total_sessions,
        "completed_sessions": completed_sessions,
        "skipped_sessions": skipped_sessions,
        "total_focus_minutes": total_focus_minutes,
        "average_focus_minutes": average_focus_minutes,
        "completion_rate": completion_rate,
        "skip_rate": skip_rate,
        "current_streak": current_streak,
    }


def list_user_presets(user_id: int) -> list[dict[str, Any]]:
    """Return all saved custom presets owned by the authenticated user."""
    validated = UserScopedInput(user_id=user_id)

    from focusapp.models import Preset
    from focusapp.views import build_preset_payload

    presets = Preset.objects.filter(user_id=validated.user_id).order_by("-id")
    # Preset rows store work_duration, short_break, and long_break (total_sessions is runtime-configured).
    return [
        _serialize_preset_summary(preset, build_preset_payload, total_sessions=None)
        for preset in presets
    ]


def create_custom_preset(
    user_id: int,
    name: str,
    work_duration: int,
    break_duration: int,
    total_sessions: int,
    timer_type: str = "custom",
) -> dict[str, Any]:
    """Validate and persist a custom timer preset scoped strictly to ``user_id``.

    Explicitly rejects ``timer_type == "default"`` to protect the 25/5/4 Default Timer.
    """
    if isinstance(timer_type, str) and timer_type.strip().lower() == "default":
        raise ValueError(
            "Cannot create or modify a 'default' timer preset; "
            "the fixed 25/5/4 Default Timer is protected."
        )

    validated = CreateCustomPresetInput(
        user_id=user_id,
        name=name,
        work_duration=work_duration,
        break_duration=break_duration,
        total_sessions=total_sessions,
        timer_type=timer_type,
    )

    from django.contrib.auth import get_user_model
    from django.db import IntegrityError

    from focusapp.models import Preset
    from focusapp.views import build_preset_payload

    User = get_user_model()
    if not User.objects.filter(id=validated.user_id).exists():
        raise ValueError("Authenticated user does not exist.")

    long_break = max(DEFAULT_LONG_BREAK_MINUTES, validated.break_duration)
    try:
        preset = Preset.objects.create(
            user_id=validated.user_id,
            name=validated.name,
            work_duration=validated.work_duration,
            short_break=validated.break_duration,
            long_break=long_break,
        )
    except IntegrityError as exc:
        raise ValueError(
            f"A custom preset named '{validated.name}' already exists."
        ) from exc

    return _serialize_preset_summary(
        preset,
        build_preset_payload,
        total_sessions=validated.total_sessions,
    )


def _serialize_contribution_task(contribution: Any) -> dict[str, Any]:
    return {
        "id": contribution.id,
        "date": contribution.scheduled_date.isoformat(),
        "title": contribution.title,
        "notes": contribution.notes,
    }


def get_upcoming_tasks(
    user_id: int,
    days: int = DEFAULT_UPCOMING_DAYS,
) -> list[dict[str, Any]]:
    """Return uncompleted future-dated DailyContribution tasks scoped to ``user_id``."""
    validated = TaskWindowInput(user_id=user_id, days=days)
    window_days = min(validated.days, MAX_STATS_DAYS)

    from django.utils import timezone

    from focusapp.models import DailyContribution

    today = timezone.localdate()
    end_date = today + timedelta(days=window_days)
    rows = DailyContribution.objects.filter(
        user_id=validated.user_id,
        scheduled_date__gt=today,
        scheduled_date__lte=end_date,
        completed=False,
    ).order_by("scheduled_date", "id")

    return [_serialize_contribution_task(item) for item in rows]


def get_completed_tasks(
    user_id: int,
    days: int = DEFAULT_COMPLETED_DAYS,
) -> list[dict[str, Any]]:
    """Return completed DailyContribution tasks over the recent window for ``user_id``."""
    validated = TaskWindowInput(user_id=user_id, days=days)
    window_days = min(validated.days, MAX_STATS_DAYS)

    from django.utils import timezone

    from focusapp.models import DailyContribution

    today = timezone.localdate()
    start_date = today - timedelta(days=window_days)
    rows = DailyContribution.objects.filter(
        user_id=validated.user_id,
        scheduled_date__gte=start_date,
        scheduled_date__lte=today,
        completed=True,
    ).order_by("-scheduled_date", "-id")

    return [_serialize_contribution_task(item) for item in rows]


def search_task_history(
    user_id: int,
    query: str,
    limit: int = DEFAULT_SEARCH_LIMIT,
) -> list[dict[str, Any]]:
    """Run user-isolated pgvector cosine similarity search over TaskEmbedding rows.

    Returns ``[]`` gracefully when GEMINI_API_KEY is unset or an embedding/query error occurs.
    """
    validated = TaskSearchInput(user_id=user_id, query=query, limit=limit)
    top_k = min(validated.limit, MAX_SEARCH_LIMIT)

    if not os.getenv("GEMINI_API_KEY", "").strip():
        logger.info(
            "Skipping task history search for user_id=%s: GEMINI_API_KEY not set.",
            validated.user_id,
        )
        return []

    from pgvector.django import CosineDistance

    from focusapp.ai.embeddings import embed_text
    from focusapp.models import TaskEmbedding

    try:
        query_vector = embed_text(validated.query)
        rows = (
            TaskEmbedding.objects.filter(
                user_id=validated.user_id,
                contribution__user_id=validated.user_id,
            )
            .select_related("contribution")
            .annotate(distance=CosineDistance("embedding", query_vector))
            .order_by("distance")[:top_k]
        )

        results: list[dict[str, Any]] = []
        for row in rows:
            distance_val = float(row.distance) if row.distance is not None else 1.0
            similarity = round(max(-1.0, min(1.0, 1.0 - distance_val)), 4)
            results.append(
                {
                    "date": row.contribution.scheduled_date.isoformat(),
                    "content_text": row.content_text,
                    "is_completed": bool(row.contribution.completed),
                    "similarity": similarity,
                }
            )
        return results
    except Exception as exc:
        logger.warning(
            "Task history semantic search failed for user_id=%s (%s)",
            validated.user_id,
            exc.__class__.__name__,
        )
        return []
