---
name: testing-and-verification
description: Verification procedures, parameter honesty rules, tool restrictions, and reporting requirements for FlowTime Web, Mobile, Backend, and Docker.
---

# Testing and Verification

## Purpose
Ensure all verification across Web, Mobile, and Backend is thorough, non-destructive, deterministic, and reported with strict factual accuracy. Inherits all rules from `skills/project-standards.md`.

## Scope
- Frontend checks (`npm run lint` / `tsc --noEmit`, `npm run build`, ESLint/Prettier if configured).
- Backend checks (`python manage.py check`, `python manage.py makemigrations --check --dry-run`, `python manage.py test`).
- Mobile checks (Gradle / React Native TypeScript & lint checks when a mobile directory exists).
- Infrastructure checks (`docker compose config`, container health/logs).

## Mandatory Rules
1. **No Invented Test Parameters or User Inputs**:
   - **Never** invent test parameters, sample inputs, credentials, environment values, or expected outputs and claim they came from the user.
   - Use parameters and test data explicitly provided by the user. If required integration or acceptance parameters are missing, ask the user before running dependent tests.
2. **Safe & Isolated Test Execution**:
   - Never run tests against production data, real user credentials, or destructive database commands (`docker compose down -v`, dropping live databases/volumes) without explicit user approval.
   - Isolated unit tests with clearly labeled synthetic fixtures are allowed for deterministic timer math, analytics, or serializer validation, but must not be presented as substitutes for user-provided acceptance tests.
   - Do not wait through full real-time timer/break durations; test via targeted state/API or deterministic time fixtures.
3. **Browser & Emulator Prohibition**:
   - Never open, launch, or automate a browser or Android emulator unless explicitly requested by the user. Rely on CLI builds, static checks, API/unit tests, and code inspection.
4. **Honest & Complete Reporting**:
   - Run relevant checks after the final edit and before declaring work complete.
   - Clearly separate: (a) checks/builds actually executed and their exact pass/fail output, (b) checks not run (and why), and (c) conclusions inferred from code inspection.
   - Never claim a build passes or a feature works without running sufficient verification.

## Workflow
1. Identify which codebases changed (Web, Mobile, Backend, Docker).
2. Run the corresponding non-destructive checks:
   - Web (`frontend/`): `npm run lint` (`tsc --noEmit`) and `npm run build`.
   - Backend (`backend/backend/`): `python manage.py check` and targeted `manage.py test` modules.
   - Mobile (when present): TypeScript/ESLint checks and `./gradlew` build/test tasks.
3. Record exact command output and note any unverified areas or missing user parameters.

## Completion Checklist
- [ ] All relevant lint, type-check, Django check, or build commands were run after the final edit.
- [ ] No real credentials, production data, or destructive DB operations were used.
- [ ] No browser or Android emulator was opened without explicit user request.
- [ ] Report explicitly distinguishes executed checks, skipped checks, and inspection-based inferences.
