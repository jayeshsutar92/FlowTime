---
name: timer-and-media-domain
description: Core FlowTime domain rules covering Default/Custom timer isolation, session state machine, adaptive breaks, analytics, contributions, and user-scoped audio/queues.
---

# Timer and Media Domain

## Purpose
Protect FlowTime's core product invariants across timer lifecycles, adaptive break calculations, productivity analytics, daily contributions, and music streaming/queue management. Inherits `skills/project-standards.md`, `skills/web-frontend-development.md`, and `skills/backend-development.md`.

## Scope
- Frontend: `DefaultTimer.tsx`, `CustomTimer.tsx`, `TimerSelection.tsx`, `Dashboard.tsx`, `Contributions.tsx`, `Presets.tsx`, `Music.tsx`, `GlobalPlayer.tsx`, `MusicContext.tsx`, `lib/sounds.ts`.
- Backend: `Session`, `Preset`, `MusicTrack`, `Playlist`, `PlaylistTrack`, `FavoriteTrack`, and `DailyContribution` models, views, and cache invalidation helpers.

## Mandatory Rules
1. **Strict `timer_type` Isolation (`default` vs `custom`)**:
   - Always pass and filter by `timer_type` (`"default"` or `"custom"`) on `/sessions/active/`, `/start-session/`, and client storage keys (e.g., `flowtime_{userId}_default_break_state` vs custom keys).
   - Starting, pausing, resuming, skipping, or ending one timer type must never leak into or overwrite the other timer type's session.
2. **Explicit Session Lifecycle & Drift-Free Timing**:
   - Respect `Session` states (`running`, `paused`, `completed`, `cancelled`) and `Session.transition_to` rules.
   - Track `created_at`, `paused_at`, `paused_seconds`, and `completed` accurately on `/start-session/`, `/pause-session/`, `/resume-session/`, and `/end-session/`.
   - On the client, compute remaining time from wall-clock timestamp differentials minus `paused_seconds` rather than relying on `setInterval` ticks, and protect active timers with `useBlocker` and `beforeunload`.
   - Synthesize timer completion alerts via Web Audio API in `lib/sounds.ts`.
3. **Adaptive Breaks, Analytics & Contributions**:
   - Preserve backend heuristic bounds in `adjust_session_durations` (based on recent completion rate and average duration) and keep analytics/streak/productivity-score calculations deterministic.
   - Keep `DailyContribution` weights (`low=1`, `normal=2`, `high=3`) and completion timestamps consistent, and bump per-user cache versions (`invalidate_user_cache` / contribution cache version) on every session or contribution mutation.
4. **User-Scoped Audio Streaming & Queue Handling**:
   - Scope `MusicTrack`, `Playlist` (`PlaylistTrack` position ordering), `FavoriteTrack`, and Redis queue/playback state strictly to `request.user`.
   - Keep `MusicContext` and `GlobalPlayer` synchronized with `/music/*` endpoints, handling playback, seek, volume/mute, shuffle, and repeat (`off`, `track`, `queue`) cleanly without breaking navigation persistence.

## Workflow
1. Verify both frontend timer/music callers and backend endpoints before altering any domain payload.
2. Check cache invalidation and `timer_type` scoping whenever session or contribution state changes.
3. Use isolated deterministic unit tests (with explicit fixtures) for timer math or analytics logic when verification is needed—never wait through full real-time timer cycles.

## Completion Checklist
- [ ] `default` and `custom` timer sessions and storage keys remain strictly isolated.
- [ ] All session state transitions (`running`, `paused`, `completed`, `cancelled`) and `paused_seconds` accounting are valid.
- [ ] Analytics/contribution mutations invalidate the user's versioned Redis cache.
- [ ] Music tracks, playlists, favorites, and Redis queues are strictly user-scoped.
