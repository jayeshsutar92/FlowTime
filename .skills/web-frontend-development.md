---
name: web-frontend-development
description: Standards for FlowTime Web (React 19, TypeScript, Vite, Tailwind CSS v4, and Next.js patterns) and UI isolation from React Native Android.
---

# Web Frontend Development

## Purpose
Ensure clean, accessible, type-safe, and responsive frontend implementations in `frontend/` while keeping Web and React Native UI layers cleanly decoupled. Inherits all rules from `skills/project-standards.md`.

## Scope
- `frontend/src/App.tsx`, `pages/`, `components/`, `contexts/` (`AuthContext`, `MusicContext`, `ThemeContext`), `services/` (`api.ts`, `contributions.ts`), `lib/` (`sounds.ts`, `utils.ts`), and `frontend/nginx.conf`.
- Any future Next.js web modules or React Native Android UI modules (kept isolated unless explicitly asked to update both).

## Mandatory Rules
1. **Zero TypeScript & Lint Errors**:
   - Maintain zero TypeScript (`tsc --noEmit`) and ESLint errors or warnings introduced by changes.
   - Never use `any` (unless explicitly justified), `@ts-ignore`, or disable ESLint/Prettier/TS rules to silence diagnostics; fix root type and hook issues instead.
2. **React, Next.js & React Native Best Practices**:
   - Prevent stale closures in `useEffect`, unnecessary re-renders, and unsafe type assertions.
   - Guard browser-only globals (`window`, `document`, `localStorage`, `AudioContext`) safely for SSR compatibility when working with Next.js patterns.
   - Keep Web UI and React Native Android UI isolated; reuse backend API contracts rather than coupling UI components across platforms.
   - On Android/mobile viewports, respect SafeArea insets and native navigation patterns; on web, support desktop and mobile responsive viewports cleanly.
3. **Centralized API & State Architecture**:
   - Route all HTTP requests through `frontend/src/services/api.ts` (which handles base URL normalization, CSRF cookies, JWT `Authorization` headers, and `/token/refresh/` queueing).
   - Reuse existing contexts (`AuthContext`, `MusicContext`, `ThemeContext`) and route guards (`ProtectedRoute`, `AdminRoute`, `RouteErrorBoundary`) instead of duplicating auth or audio state.
4. **UX, Accessibility & Resilience**:
   - Handle loading, empty, offline, and error states gracefully with clear user feedback (never mask failed API requests as success).
   - Enforce client-side boundary validation on timer and form inputs before dispatch.
   - Maintain semantic HTML, keyboard accessibility, and consistent dark/light CSS variable theming (`index.css`).

## Workflow
1. Inspect existing pages, contexts, and `services/api.ts` before adding state or API calls.
2. Verify response payload shapes match `backend/backend/focusapp/serializers.py` and `views.py`.
3. Implement minimal, typed UI and state changes using Tailwind CSS v4 utilities and Lucide icons.
4. Run `npm run lint` (`tsc --noEmit`) and `npm run build` (plus ESLint/Prettier checks if configured) from `frontend/` without launching a browser.

## Completion Checklist
- [ ] `tsc --noEmit` (`npm run lint`) passes with zero errors.
- [ ] Production build (`npm run build`) succeeds if runtime/build code changed.
- [ ] No `any`, `@ts-ignore`, disabled lint rules, or empty `catch` blocks were added.
- [ ] API calls go through `services/api.ts` and handle error/loading/empty states properly.
- [ ] Web UI remains isolated from React Native UI unless explicitly requested.
