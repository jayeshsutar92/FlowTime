---
name: auto-readme-docs
description: Automatically updates FlowTime's root README.md after implementing major or module-level changes (new frameworks, integrations, user-facing modules, architecture changes, API additions, or new environment variables) while skipping trivial fixes, typos, formatting tweaks, and minor refactors.
---

# Automatic README Documentation (`README.md`)

## Purpose
Keep FlowTime's root `README.md` accurate, developer-ready, and easy to understand whenever meaningful architectural, feature, dependency, or configuration changes are implemented—without adding noise for routine maintenance. Inherits all baseline rules from `project-standards.md` and `documentation.md`.

## Trigger Condition

### Run Automatically After Implementing:
- **New frameworks or integrations**: AI/ML libraries, vector extensions, email providers, auth providers, caching layers, or container/deployment changes (e.g., LangChain, LangGraph, `pgvector`, Groq, Gemini Embeddings, Brevo).
- **New user-facing modules or workflows**: Major frontend routes/screens, interactive flows, or backend feature modules (e.g., AI Focus Coach, Contribution History future-day tasks).
- **Major architecture or API changes**: Significant new REST endpoints, background sync/checkpointing mechanisms, state machines, or database schema patterns.
- **New environment variables or setup steps**: New required or optional keys documented in `.env.example` or new initialization/management commands (e.g., `setup_ai_checkpoints`, `backfill_task_embeddings`).

### Skip Automatically For:
- Trivial bug fixes, UI alignment tweaks, copy/typo corrections, or Prettier/ESLint formatting fixes.
- Minor internal refactors that do not change capabilities, architecture, dependencies, API surface, or setup requirements.
- Dependency patch/minor updates that introduce no new tech stack components or configuration changes.

## Documentation Rules for `README.md`

1. **Accessible & Technically Accurate**:
   - Explain clearly what the feature does for any reader, while giving developers exact architectural facts (approach, data/state flow, key technologies, routes/endpoints, management commands, and setup).
   - Verify every file path, endpoint, command, dependency, and environment variable directly against the codebase (`urls.py`, `settings.py`, `requirements.txt`, `package.json`, `docker-compose.yml`, `.env.example`) before writing.
2. **Concise & Tone-Matched**:
   - Match the existing scannable, direct engineering-brief style of `README.md`.
   - Avoid marketing fluff, filler paragraphs, unverified claims, or invented metrics/placeholders.
3. **Keep Tech Stack Synchronized**:
   - Update the Tech Stack overview whenever a major framework, database extension, AI provider, or infrastructure tool is added or replaced.
4. **Placeholder Environment Variables Only**:
   - Document newly introduced environment variables by name and safe example/placeholder only (e.g., `GEMINI_API_KEY`, `GEMINI_EMBEDDING_MODEL=gemini-embedding-001`).
   - **Never** write real secrets, API keys, tokens, passwords, or private host credentials into `README.md`.
5. **Minimal, Non-Destructive Edits**:
   - Edit only the relevant sections (Tech Stack, feature section, Local Setup).
   - **Never** rewrite, reformat wholesale, or delete unrelated sections of `README.md` (including database safety and backup warnings).

## Workflow
1. **Assess Change Scope**: After finishing and verifying an implementation task, check whether it meets any Trigger Condition above. If not, stop and leave `README.md` untouched.
2. **Inspect Current Context**: Read the affected sections of `README.md` alongside the modified manifests/configs (`.env.example`, `requirements.txt`, `package.json`, `docker-compose.yml`, URLs/routes).
3. **Apply Surgical Updates**:
   - Add or update the Tech Stack summary if a major technology was introduced.
   - Update or add a concise bullet/section describing what the feature does, how it works under the hood, and any safety/isolation guardrails.
   - Update Local Setup if new env vars or one-time initialization commands are required.
4. **Verify `git diff README.md`**:
   - Confirm all documented details strictly match the implemented code.
   - Confirm no secrets or unrelated section edits exist.

## Completion Checklist
- [ ] Trigger condition genuinely met (major/module-level change, not a trivial fix).
- [ ] Feature purpose is clear to everyone and technically accurate for developers.
- [ ] Tech Stack and Local Setup reflect any new major dependencies, commands, or env vars.
- [ ] Only placeholder/example env var names appear (zero real secrets).
- [ ] Unrelated sections of `README.md` were preserved untouched.
