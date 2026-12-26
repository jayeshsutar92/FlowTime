---
name: git-and-dependencies
description: Rules for Git safety, Lovable history preservation, ignored artifacts, dependency discipline, and lockfile integrity across FlowTime.
---

# Git and Dependencies

## Purpose
Prevent accidental Git history corruption, unauthorized commits/pushes, leaked artifacts, or unstable dependency changes across FlowTime. Inherits all rules from `skills/project-standards.md`.

## Scope
- Git operations across the repository (`AGENTS.md` Lovable rules, `.gitignore`).
- Dependency manifests and lockfiles: `frontend/package.json`, `frontend/package-lock.json`, `backend/backend/requirements.txt`, Dockerfiles, and future mobile Gradle/package manifests.

## Mandatory Rules
1. **Strict Version Control Boundaries**:
   - **Never** commit or push files to Git unless the user explicitly instructs you to do so.
   - **Never** rewrite published Git history (no `git push --force`, `rebase`, `commit --amend`, or `squash` on pushed commits) to preserve Lovable synchronization.
   - Never stage or commit `node_modules/`, `.env`, `.env.*` (except `.env.example`), build outputs (`dist/`, `staticfiles/`), APKs, local databases (`*.sqlite3`), or caches (`__pycache__/`, `.vite/`).
2. **Dependency Discipline**:
   - Inspect `frontend/package.json`, `backend/backend/requirements.txt`, and `docker-compose.yml` / Dockerfiles before proposing or making changes.
   - Do not add a new dependency when existing project packages or a small, maintainable implementation suffices.
   - Never resolve conflicts using `npm install --force`, `--legacy-peer-deps`, or by disabling compatibility/Codegen checks without explicit user approval.
3. **Lockfile & Environment Sync**:
   - Keep `frontend/package-lock.json` consistent with `frontend/package.json` whenever dependencies are intentionally updated.
   - Keep `backend/backend/requirements.txt` synchronized with backend Docker builds (`backend/backend/Dockerfile`).
   - Keep changes minimal and scoped strictly to the requested task.

## Workflow
1. Before installing or editing anything, inspect `package.json` / `requirements.txt` / `.gitignore`.
2. Verify whether an existing library already solves the need.
3. After changes, check `git status` to confirm no unwanted artifacts or `.env` files were created, and stop without committing/pushing unless explicitly asked.

## Completion Checklist
- [ ] No `git commit` or `git push` was run without explicit user instruction.
- [ ] No published Git history was rewritten.
- [ ] No `node_modules`, `.env`, APKs, caches, or build artifacts are slated for tracking.
- [ ] No unnecessary dependencies or `--force` / `--legacy-peer-deps` workarounds were used.
