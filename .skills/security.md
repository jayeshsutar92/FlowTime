---
name: security
description: Dedicated mandatory security skill for FlowTime across Web (Next.js/React), Mobile (React Native Android), Backend (Django/DRF), PostgreSQL, Redis, Docker, and AI integrations.
---

# Security Engineering Skill — FlowTime

## Purpose
Enforce mandatory security controls across the entire FlowTime codebase (Web: Next.js/React, Mobile: React Native Android, Backend: Django/DRF, PostgreSQL, Redis, Docker, and AI integrations) on every task. Inherits baseline standards from `project-standards.md`.

## Scope
- Backend configuration, serializers, models, views, and URLs (`backend/backend/config/settings.py`, `focusapp/`).
- Web frontend (`frontend/src/`) and Mobile frontend (React Native Android).
- PostgreSQL persistence, Redis caching/throttling/queues, Dockerfiles/Compose, and AI/LLM integrations.

## Mandatory Rules

### 1. Secrets & Configuration
- **Never** hardcode Django `SECRET_KEY`, JWT signing keys, database URLs/passwords, Redis URLs, SMTP credentials, or API keys.
- Load all secrets exclusively from environment variables (`os.getenv` / `.env` on backend; `VITE_*` / `NEXT_PUBLIC_*` / native env config on clients—never expose private keys to client bundles).
- Keep `.env` and local credential files in `.gitignore`, maintain a sanitized `.env.example` without real secrets, and never log secrets, tokens, or OTP codes.

### 2. Input Validation & Injection Defense
- Validate all incoming request bodies, query params, and headers at the API boundary using strict **Django REST Framework (DRF) Serializers** (and client-side TypeScript validation on Web & Mobile) with unknown fields rejected.
- **Never** concatenate or interpolate raw strings (e.g., Python f-strings) into SQL queries—strictly use the **Django ORM** or parameterized queries.
- **Never** render unsanitized HTML (`dangerouslySetInnerHTML`) in the Next.js/React frontend, and safely handle media URLs/streams across Web and React Native.

### 3. Authentication & User Isolation
- Enforce DRF authentication (`IsAuthenticated` + `JWTAuthentication`) on all non-public endpoints (preserving `simplejwt` rotation/blacklisting and `/logout/` invalidation).
- **Prevent IDOR**: Scope every database read, update, or delete on user-owned resources (timer sessions, presets, analytics, daily contributions, music tracks, playlists, favorites) strictly to `request.user`—never trust a `user_id` sent in the request body or URL without ownership verification. Enforce admin checks on `/api/admin/*`.
- Namespace all Redis keys (`user:{user_id}:*`) per authenticated user to prevent cross-user leakage across cache, playback state, queues, and OTP storage.
- Hash passwords exclusively with Django's built-in password hashers (`Argon2` / `PBKDF2` / `BCrypt`), and never store or log plaintext passwords or unhashed OTPs.
- Store web session/auth cookies with `HttpOnly`, `Secure`, and `SameSite=Strict` flags in production (note: if a CSRF double-submit cookie is intentionally read by client JS, scope that exception explicitly rather than weakening auth/session cookies).

### 4. Rate Limiting & Payload Caps
- Enforce DRF/Redis rate limits (`ScopedRateThrottle`) on auth endpoints (`/login`, `/signup`, `/verify-otp`, `/forgot-password`, and FlowTime's `/api/login/`, `/api/signup/`, `/api/forgot-password/`, `/api/reset-password/`) and any expensive AI/LLM routes.
- Enforce strict request body and audio upload size limits (`DATA_UPLOAD_MAX_MEMORY_SIZE`, `FILE_UPLOAD_MAX_MEMORY_SIZE`, Nginx `client_max_body_size`) and MIME-type + extension checks (`ALLOWED_AUDIO_EXTENSIONS`) with safe `MEDIA_ROOT` storage.

### 5. AI & LLM Guardrails
- Keep system prompts strictly separated from untrusted user session notes or inputs.
- Validate all LLM outputs against strict schemas before downstream execution, persistence, or display on Web or Mobile.
- Restrict AI/agent tool and database permissions strictly to the authenticated user's read-only scope.

### 6. Safe Error Handling & CORS
- Return generic, standardized JSON error responses (`{"error": "..."}`)—never expose Python tracebacks, raw database errors, or internal server paths in production (`DEBUG=False`).
- Restrict `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` to explicit environment-configured URLs (`FRONTEND_ORIGINS`); never use `*` with credentials enabled.

## Workflow
1. Read `.skills/security.md` before creating or modifying any backend, web frontend, mobile frontend, database, Redis, or AI integration code.
2. Verify authentication (`IsAuthenticated` + `JWTAuthentication`), DRF serializer validation, `request.user` ORM filtering, and `user:{user_id}:*` Redis key namespacing on every touched code path.
3. Complete the Pre-Completion Security Audit Gate below before finishing any task or committing code.

## Pre-Completion Security Audit Gate
Before finishing any task or committing code, verify:
- [ ] No secrets, API keys, passwords, or `.env` files are hardcoded or staged in Git.
- [ ] All new or modified endpoints validate input (rejecting unknown/malformed fields), enforce authentication, and enforce `request.user` ownership + `user:{user_id}:*` Redis namespace isolation.
- [ ] No raw SQL string concatenation, `dangerouslySetInnerHTML`, unvalidated uploads (size + MIME/extension), permissive `*` CORS with credentials, or unvalidated LLM output exists.
- [ ] Production error handling returns generic JSON errors (`DEBUG=False`), and production session/auth cookie flags (`HttpOnly`, `Secure`, `SameSite=Strict`) are intact.
