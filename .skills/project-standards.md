---
name: project-standards
description: Master engineering standards, repository layout, tool restrictions, and workflow rules across FlowTime Web, Mobile, Backend, and Infrastructure.
---

# Project Standards

## Purpose
Establish the baseline engineering standards, architectural boundaries, and working procedures that apply to every change across the FlowTime project. All other skills in `skills/` inherit and defer to these rules.

## Scope
- **Web Frontend (`frontend/`)**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Axios (served via Nginx in Docker; Next.js standards also apply where applicable).
- **Mobile Frontend (external/future React Native Android)**: Shares the Django REST `/api/` contract; keep Web UI and React Native UI isolated unless explicitly instructed to modify both.
- **Backend (`backend/backend/`)**: Django 5.2 and Django REST Framework (`config/` project, `focusapp/` application), Gunicorn, WhiteNoise.
- **Data & Infrastructure (`docker-compose.yml`, `scripts/`)**: PostgreSQL (persistent source of truth), Redis (caching, throttling, transient queues), Docker Compose, and database backup/restore scripts.

## Mandatory Rules
1. **Code Quality & Maintainability**:
   - Write clean, readable, modular code following separation of concerns, single responsibility, and DRY principles without overengineering.
   - Use meaningful names, consistent formatting (`.prettierrc`), and explicit error handling.
   - Never introduce mock, placeholder, or hardcoded production data.
   - Never silently swallow errors or leave empty `catch` blocks.
   - Avoid duplicated logic, dead code, unnecessary abstractions, and unexplained magic values.
   - Add comments only to explain non-obvious invariants or design decisions.
2. **Preserve Existing Architecture & Contracts**:
   - Inspect relevant files (`package.json`, `requirements.txt`, `docker-compose.yml`, existing views/contexts) before editing.
   - Preserve existing functionality, shared REST API contracts, and user-scoped data isolation unless explicitly asked to change them.
   - Do not refactor unrelated code, overwrite files without clear cause, or advance to another phase without user instruction.
3. **Browser, Emulator & Tool Restrictions**:
   - **Never** open, launch, navigate, or interact with a browser or Android emulator unless explicitly requested in the user's prompt.
   - Do not autonomously run browser automation, screenshot capture, or visual inspection tools.
   - Terminal commands, Django checks, lint/type-checks, and Gradle checks are permitted within the bounds of `skills/testing-and-verification.md`.
4. **Ambiguity Protocol**:
   - When a requirement is ambiguous or conflicts with existing code, ask the user for clarification instead of guessing.

## Skill Routing Table
Consult `skills/project-standards.md` plus every domain skill relevant to the task before editing:
- Web / React / Next.js / React Native UI: `skills/web-frontend-development.md`
- Django / DRF / PostgreSQL / Redis: `skills/backend-development.md`
- Timers, adaptive breaks, analytics, contributions, music/queues: `skills/timer-and-media-domain.md`
- Tests, builds, verification, reporting: `skills/testing-and-verification.md`
- Secrets, JWT/OTP auth, CORS/CSRF, uploads, isolation: `skills/security.md`
- Git, Lovable history safety, dependencies, lockfiles: `skills/git-and-dependencies.md`
- README, API docs, setup/backup docs, ADR notes: `skills/documentation.md`

## Workflow
1. Read `skills/project-standards.md` and all task-relevant skills in `skills/`.
2. Inspect target files and surrounding dependencies before planning or editing.
3. Implement focused, incremental changes adhering to all active rules.
4. Run applicable verification commands per `skills/testing-and-verification.md`.
5. Report files changed, implementation decisions, commands run, exact results, and limitations.

## Completion Checklist
- [ ] Relevant files were inspected before making changes.
- [ ] All applicable skills in `skills/` were consulted and followed.
- [ ] No unrelated refactors, dead code, mock data, or empty `catch` blocks were introduced.
- [ ] No browser or emulator was launched without explicit user request.
- [ ] Ambiguities were surfaced rather than assumed.
