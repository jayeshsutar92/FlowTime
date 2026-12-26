---
name: backend-development
description: Standards for Django 5.2, Django REST Framework, PostgreSQL persistence, Redis caching/throttling, and Docker backend configuration.
---

# Backend Development

## Purpose
Maintain clean, reliable, and non-destructive REST API, database, and caching behavior in `backend/backend/`. Inherits all rules from `skills/project-standards.md`.

## Scope
- `backend/backend/config/` (`settings.py`, `urls.py`, `wsgi.py`, `asgi.py`).
- `backend/backend/focusapp/` (`models.py`, `serializers.py`, `views.py`, `urls.py`, `migrations/`, `management/commands/`).
- `backend/backend/wait_for_db.py`, `check_db_safety.py`, `docker-entrypoint.sh`, `Dockerfile`, and `requirements.txt`.

## Mandatory Rules
1. **Separation of Concerns**:
   - Keep URL routing (`urls.py`), request/response handling (`views.py`), validation (`serializers.py`), domain helpers, and ORM models (`models.py`) cleanly separated.
   - Reuse existing serializers, response helpers (`success_response`, `error_response`, `simple_error_response`, `auth_error_response`), and query helpers instead of duplicating logic.
2. **Input Validation & Error Responses**:
   - Validate and sanitize all untrusted request payloads through DRF serializers.
   - Return consistent HTTP status codes and structured JSON error payloads.
   - Explicitly handle malformed input, missing/unauthorized resources, and invalid state transitions.
   - Never expose stack traces, secrets, JWT signing keys, or internal implementation details in API responses.
3. **PostgreSQL as Single Source of Truth**:
   - Persist all durable domain records (`User`, `Session`, `Preset`, `OTPVerification`, `MusicTrack`, `Playlist`, `PlaylistTrack`, `FavoriteTrack`, `DailyContribution`) in PostgreSQL.
   - Keep models, serializers, migrations, and API responses synchronized.
   - Write non-destructive migrations; never drop user data or wipe volumes (`check_db_safety.py` and `EXPECT_EXISTING_DB=true` enforce startup protection).
4. **Redis Usage Boundaries**:
   - Use Redis strictly for caching (e.g., versioned per-user keys `user_cache_version:{user.id}` and `user_{user.id}_contrib_cache_version`), DRF rate limiting (`AnonRateThrottle`, `UserRateThrottle`, `ScopedRateThrottle`), and transient music playback state/queues.
   - Never treat Redis as the durable source of truth for user accounts, sessions, presets, or contributions.

## Workflow
1. Inspect `models.py`, `serializers.py`, `urls.py`, and `views.py` for existing contracts before editing.
2. Validate `DATABASE_URL` and migration safety when changing models; generate migrations cleanly without destructive operations.
3. Invalidate versioned user caches whenever mutations affect cached analytics, stats, heatmaps, or contributions.
4. Run Django system checks (`python manage.py check`) and applicable tests inside the backend environment.

## Completion Checklist
- [ ] Existing REST API contracts and response envelope formats are preserved.
- [ ] All untrusted inputs are validated via DRF serializers.
- [ ] No stack traces, secrets, or internal errors leak in JSON responses.
- [ ] PostgreSQL remains source of truth and migrations are non-destructive.
- [ ] Redis is used only for caching, throttling, and transient playback state/queues.
- [ ] `manage.py check` (and relevant checks) executed and reported accurately.
