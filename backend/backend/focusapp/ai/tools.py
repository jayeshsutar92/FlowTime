"""Deterministic Django ORM tools for the FlowTime AI Focus Coach.

Security invariant: every function requires a trusted server-supplied ``user_id``
from authenticated state. Never expose ``user_id`` as an LLM-controllable
argument, and never execute raw SQL.
"""

from datetime import timedelta
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr, field_validator

MIN_STATS_DAYS = 1
MAX_STATS_DAYS = 90
DEFAULT_STATS_DAYS = 7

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
