# Part 6 backlog: extras

Delivered (see DECISIONS.md D-178 and D-181 to D-185):

* Muscle coverage heat map per program week (with the training calendar).
* Reactions and short comments on a workout and on its personal bests.
* Coach-approved progression suggestions ("Ready for a little more?").
* Form-check review with notes pinned to moments of the video.
* Three-tap readiness check (optional, never blocks training, no score).
* Opt-in nudge near the client's usual training time.

Still in the backlog:

1. **Wearable sync.** As the brief says, backlog only. Likely shape: a read-only import of daily steps and resting heart rate from a health platform into `daily_logs`-style rows, per client opt-in, shown in the Progress hub the same way weight is. Needs a provider decision (and a native bridge or an aggregator) before any code.
2. **Drawing on a paused frame** of a form-check video (the brief's lowest priority). The notes at moments are done; a drawn line over a still would add a table of strokes per note and a canvas overlay in `components/coach/requests/annotated-video.tsx`.
3. **Reactions in the coach's feed.** Today a coach opens a workout to react. A "recent workouts" strip on the client page with one-tap reactions would make it faster; the tables and actions already support it.
4. **Readiness over time** for the coach (a small row of the last 14 days of words, no score), if coaches ask for it.
