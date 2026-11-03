# Part 6 backlog: extras

Part 6 of the v3 brief was to be built only if time remained. It was not started. One item, the **muscle coverage heat map per program week**, was delivered with the training calendar (D-178). What is left, in the brief's order, with how each would be built on what exists:

1. **Reactions and short comments on sessions and PRs.** Reuse `session_media_comments` for comments on media; add `session_reactions` (session or PR id, author, a fixed emoji list, RLS like the comments: the client and their own coach). Notify with names only (the pattern in `lib/notifications/content.ts`). Never a count the client is compared by.
2. **Coach-approved progression suggestions.** Pure rules over the last sessions of an exercise (all reps at the top of the range at the target RPE for two sessions: suggest +2.5 kg). Shown to the coach as a suggestion on the client's Training tab, with Approve (writes the next week's target) and Dismiss. Same shape as the request suggestions (`lib/requests/suggest.ts`): rules, a stable key, a table of decisions, nothing automatic.
3. **Annotated form-check review.** A video player with timestamped comments on a request submission (`request_submission_notes`: submission, second, text) and, if wanted, a drawn line over a paused frame. Builds on the review screen (`/coach/requests/[id]`). First cut if short, per the brief.
4. **Three-tap readiness check.** Sleep, soreness, energy as three taps before a workout; stored as counts-only quick data, never blocks starting a workout, never shown as a score to the client. Fits the quick-log pattern (`quick_logs`).
5. **"Usual training time" nudge.** From the times a client's finished sessions started, one quiet in-app nudge shortly before their usual hour, off by default, respecting `QUIET_HOURS` (`lib/requests/rules.ts`) and the existing nudge job.
6. **Wearable sync.** Backlog only, as the brief says.

Each item needs its own migration, RLS tests (the meta tests already fail a table without coverage), and the no-shame copy scan on anything a client reads.
