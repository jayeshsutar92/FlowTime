---
name: documentation
description: Standards for maintaining README.md, API docs, Docker/local setup instructions, database backup guides, and architectural decisions in FlowTime.
---

# Documentation

## Purpose
Keep FlowTime documentation accurate, concise, and synchronized with the actual codebase and infrastructure. Inherits all rules from `skills/project-standards.md`.

## Scope
- `README.md`, `frontend/README.md`, `scripts/README.md`.
- Environment templates (`frontend/.env.example`, backend `.env.example` if present).
- Inline API docstrings/comments and architectural documentation when requested.

## Mandatory Rules
1. **Truthfulness & Code Alignment**:
   - Document only features, endpoints, environment variables, commands, and file paths directly verified in the repository.
   - Never invent unsupported features, placeholder outputs, or unverified commands.
   - Ensure API documentation stays aligned with `backend/backend/focusapp/urls.py`, `serializers.py`, and `views.py`.
2. **Setup & Infrastructure Accuracy**:
   - Keep Docker Compose instructions (`docker compose up --build`, ports `3000`, `8000`, `5432`, `6379`) and local setup steps (`frontend/`, `backend/backend/`) consistent with `docker-compose.yml` and entrypoints.
   - Preserve database safety documentation in `scripts/README.md`, including explicit warnings against destructive `docker compose down -v` and instructions for `scripts/backup_db.sh` and `scripts/restore_db.sh`.
   - Maintain accurate `.env.example` files containing variable descriptions and safe placeholder names (never real secrets).
3. **Architectural Decisions & Minimalism**:
   - Record important architectural decisions concisely when architecture or infrastructure changes, avoiding duplication or contradiction with `skills/project-standards.md`.
   - Only update documentation files relevant to the current task unless asked to perform a broader doc audit.

## Workflow
1. Verify actual implementation details (`urls.py`, `settings.py`, `package.json`, `docker-compose.yml`) before writing or updating docs.
2. Update the relevant Markdown or `.env.example` file concisely.
3. Cross-check all referenced paths, commands, ports, and endpoints against the codebase.

## Completion Checklist
- [ ] All documented paths, endpoints, ports, and commands match the verified codebase.
- [ ] No secrets or real credentials appear in documentation or `.env.example`.
- [ ] Database safety/backup warnings remain clear and intact when infra docs are touched.
- [ ] No contradictions with `skills/project-standards.md` were introduced.
