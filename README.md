# FlowTime

**Adaptive focus timer, weighted daily contribution tracker, productivity analytics, and stateful AI Focus Coach.**  
Built with React 19, TypeScript, Tailwind CSS v4, Django REST Framework, LangGraph, LangChain, Groq, Gemini Embeddings, PostgreSQL (`pgvector`), Redis, and Docker.

---

## 1. The "Why" (Problem Statement)
Standard Pomodoro timers treat every work session identically—enforcing rigid 25/5 intervals without checking whether a user is finishing sessions, burning out, or focusing at their peak hours. Without persistent session history and consistency feedback, users have no visibility into completion trends, optimal focus windows, or sustainable break pacing.

## 2. Requirements Gathering
Core workflows were scoped around minimizing friction at session start while supporting deeper tracking once a habit forms:
- **Zero-Friction Entry vs. Control**: One-tap **Default Timer** (`default`) for immediate deep work, kept strictly isolated from the configurable **Custom Timer** (`custom`) and reusable **Presets**.
- **Consistency & Insights**: Server-persisted session state (`running`, `paused`, `completed`, `cancelled`), adaptive break sizing, productivity scoring, hourly heatmaps, and weighted **Daily Contributions** (`low`, `normal`, `high`).
- **Focus Environment & Multi-Tenant Isolation**: Persistent ambient **Music Player** (user uploads, playlists, favorites, and playback queues) with strict per-user JWT isolation across every endpoint.

## 3. Approach & Architectural Decisions
- **Drift-Free Client Timer (`React 19 + TypeScript + Vite`)**: Rather than trusting `setInterval` ticks (which browser background throttling breaks), `DefaultTimer` and `CustomTimer` compute remaining time from server `created_at` and accumulated `paused_seconds`, rehydrate active sessions via `/api/sessions/active/?timer_type=...`, guard navigation with `useBlocker` / `beforeunload`, and synthesize completion chimes via the Web Audio API (`sounds.ts`).
- **PostgreSQL Source of Truth + Bounded Redis (`Django + DRF`)**: PostgreSQL owns all durable records (`Session`, `Preset`, `DailyContribution`, `OTPVerification`, `MusicTrack`, `Playlist`, `PlaylistTrack`, `FavoriteTrack`). Redis is restricted to versioned per-user cache keys (`user_cache_version:{user.id}`), DRF rate limiting (`login: 5/min`, `otp: 3/min`, `signup: 5/hour`, `token_refresh: 30/min`), and volatile music playback/queue state (capped at 500 tracks with 24h TTL).
- **Email Transport Trade-Off (Brevo HTTPS API vs. SMTP)**: Cloud hosts such as Render block outbound SMTP ports (`25`, `465`, `587`). `BrevoAPIEmailBackend` uses Python's standard library over HTTPS (`api.brevo.com/v3/smtp/email`, port `443`)—avoiding extra package bloat while falling back to `console.EmailBackend` only when `DEBUG=True` and `BREVO_API_KEY` is empty.
- **Security Posture**: Enforced `IsAuthenticated` as the DRF default, `simplejwt` 15m/7d token rotation + blacklisting, verified `is_staff` JWT claims + `/api/me/` (instead of mutable `localStorage` flags), strict `ALLOWED_HOSTS`/CORS origins, boot-time `ImproperlyConfigured` checks for production `SECRET_KEY`/`DEBUG`, non-root Docker images (`appuser`, `nginxinc/nginx-unprivileged`), and loopback-bound DB/Redis ports.

## 4. Challenges Solved
- **Docker `.env` Exclusion Breaking Brevo Delivery**: `backend/backend/.dockerignore` excludes `.env` from the build context, and empty `${VAR:-}` Compose interpolations blanked host values. Wired `env_file: ./backend/backend/.env` (`required: false`) in `docker-compose.yml` and added `LOGGING` initialization above production checks so Brevo API status/error codes surface immediately without logging secrets or OTPs.
- **Render Non-Root Compatibility & Windows Port Collisions**: Switched frontend Nginx to `nginx-unprivileged` with `envsubst` `${PORT:-8080}` templating, configured `appuser` ownership for Gunicorn control sockets and `/app/media` + `/app/staticfiles`, and moved local PostgreSQL host binding to `127.0.0.1:${POSTGRES_HOST_PORT:-5433}:5432`.
- **OTP Purpose Isolation & Session Revocation**: Split `OTPVerification` into `purpose="login"` (`POST /api/send-login-otp/`) and `purpose="reset"` (`POST /api/forgot-password/`), removed plaintext OTP JSON/log exposure, added a 5-attempt OTP lockout (`attempt_count`), and blacklisted active `OutstandingToken` records on password reset.
- **Database Wipe Safeguards**: Added `wait_for_db.py`, `check_db_safety.py` (`EXPECT_EXISTING_DB=true` fast-fail on unexpected empty databases), and `scripts/backup_db.sh` / `restore_db.sh`.

## 5. AI Focus Coach
Available on the protected `/coach` route, the Focus Coach lets users query their recent focus statistics, look up saved tasks, inspect saved custom presets, and create new Custom Timer presets conversationally without cluttering the Default 25/5/4 Timer.

- **Natural Greetings & Courtesies**: Classifies casual and professional English greetings, thanks, and farewells (`greeting_or_courtesy` → `courtesy_node`) to respond warmly without triggering unnecessary database or RAG queries.
- **Saved Tasks Awareness (RAG)**: Looks for saved tasks—both upcoming future-day tasks (`get_upcoming_tasks`) and past completed tasks (`get_completed_tasks`)—using deterministic Django ORM queries combined with `pgvector` semantic search over `TaskEmbedding` (`search_task_history`), indexed via Gemini Embeddings (`gemini-embedding-001`) with automatic post-commit sync and `manage.py backfill_task_embeddings`.
- **Sync Django + LangGraph Architecture**: Two synchronous DRF endpoints (`POST /api/ai/coach/` and `POST /api/ai/coach/resume/`, rate-limited at `15/min`) run `graph.invoke(...)` directly inside Django without blocking Gunicorn sync workers or migrating to ASGI.
- **Conditional Routing & HITL (`interrupt()` / `resume`)**: A LangGraph `StateGraph` (`backend/backend/focusapp/ai/graph.py`) routes requests cleanly; `ambiguity_gate` pauses with `interrupt()` when preset parameters (`name`, `work_duration`, `break_duration`, `total_sessions`) are missing, and `preset_approval_node` requires explicit user approval before saving.
- **Deterministic ORM Tools & Guardrails**: Stats (`get_focus_stats`), saved-task lookups, preset listing (`list_user_presets`), and preset persistence (`create_custom_preset`) use strictly typed Pydantic validation and Django ORM queries—never LLM arithmetic or raw SQL—and explicitly reject `timer_type == "default"` to keep the 25/5/4 Default Timer immutable.
- **PostgreSQL Checkpointing & Isolation**: Uses `langgraph-checkpoint-postgres` (`PostgresSaver`) initialized via `manage.py setup_ai_checkpoints` (and pruned via `manage.py prune_ai_checkpoints`), enforcing server-minted `user:{user_id}:{uuid}` threads and `verify_thread_ownership` on every call.
- **Custom AI Provider / Model & Embeddings**: Set `GROQ_API_KEY`, `GROQ_MODEL` (defaults to `openai/gpt-oss-120b`), `GEMINI_API_KEY`, and `GEMINI_EMBEDDING_MODEL=gemini-embedding-001` via environment variables, or swap the `ChatGroq` client returned by `get_focus_coach_llm()` in `backend/backend/focusapp/ai/graph.py` with any LangChain chat model supporting `.with_structured_output()`.

## 6. Iteration & Usability Loop
Early prototype usage surfaced edge cases—tabs drifting while backgrounded, accidental route exits mid-focus, malformed query/playlist inputs causing `500`s, and cross-timer state collisions—which drove wall-clock recovery, `useBlocker` prompts, strict DRF serializer validation across all analytics/music/queue views, and isolated `timer_type` state keys.

---

## 7. Local Setup (Quick Start)

**Docker Compose (Recommended)**
1. Copy `backend/backend/.env.example` to `backend/backend/.env` and set local, Brevo (`BREVO_API_KEY` optional in dev), Groq (`GROQ_API_KEY`), and Gemini (`GEMINI_API_KEY`, `GEMINI_EMBEDDING_MODEL=gemini-embedding-001`) values.
2. Start PostgreSQL, Redis, Django backend, and Nginx frontend (`setup_ai_checkpoints` initializes the AI checkpoint tables when needed):
   ```bash
   docker compose up --build
   ```
   - Frontend: `http://localhost:3000` | Backend API: `http://localhost:8000` | Postgres: `127.0.0.1:5433` | Redis: `127.0.0.1:6379`
3. Stop safely without deleting the database volume (never run `down -v` without a backup—see `scripts/README.md`):
   ```bash
   bash scripts/backup_db.sh   # optional backup before schema/infra changes
   docker compose down
   ```

**Manual Local Dev (Without Docker)**
- **Backend** (`backend/backend/`): `pip install -r requirements.txt && python manage.py migrate && python manage.py runserver`
- **Frontend** (`frontend/`): `npm install && npm run dev`
