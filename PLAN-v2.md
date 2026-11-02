# PLAN v2: Client Progress Hub and Honest Check-ins

Status: written before any Part 2 code; all five phases are now built (see the "Delivered" note at the end for what changed from this plan). Read with [PLAN.md](PLAN.md) and [DECISIONS.md](DECISIONS.md) (Part 2 decisions start at D-121).

Two goals: keep clients motivated and connected (retention), and get coaches accurate information (clients under-report slips out of shame and weak memory). Everything below is additive: no destructive migration, nothing rebuilt that already works.

## 1. What already exists, and what happens to it

| Existing | Where | Part 2 does |
|---|---|---|
| Personal-record detection, estimated 1RM, the PR ledger (`personal_records`, baselines flagged) | `lib/training/pr.ts` | **Reuse** for the strength charts and the PR timeline. No second PR logic. |
| Weight moving average and trend | `lib/progress/moving-average.ts` | **Reuse** as the (supporting, never hero) weight line. |
| Progress screen: weight chart, measurements table, photo gallery with compare | `components/progress/progress-view.tsx`, `/client/progress` | **Upgrade**: becomes the "Body" section inside the new hub; the photo compare becomes the Then-vs-Now photo slider. |
| Week-by-week training status (planned days, done count) | `lib/training/schedule.ts` | **Reuse** as the source of "planned sessions" for weekly consistency. |
| Weekly digest stats (sessions done/planned, days logged, adherence, weight change) | `lib/digests/stats.ts` | **Reuse**: the hub's consistency numbers and the digest come from the same stats layer, so they cannot disagree. |
| **Habit streaks: a DAILY streak that resets** ("🔥 12 days", "No streak yet") | `lib/habits/streak.ts`, `HabitList` | **Upgrade, not parallel**: replaced by weekly consistency with the grace rule. The "No streak yet" text goes; a lapse never shows a broken counter. This is the one place the brief's rules directly contradict what was built. |
| Coach quick facts at the top of a client page | `components/coach/client-summary.tsx` (Part 1) | **Keep**, sits above the same hub the client sees. |
| Check-in wizard, form snapshots, answers, inbox detail, trends, brief | `components/client/check-in-wizard.tsx`, `lib/checkins/*`, `inbox-detail.tsx` | **Upgrade**: the wizard opens with the client's own week summary; the starter form asks specific questions; the inbox gets a Week story panel. |
| Safety screen (self-harm, disordered eating, injury) → flags → coach notification that never says why | `lib/safety/*`, `attention_flags` | **Extend**: also screens journal and quick-log text; adds punishing-compensation phrases; flags can come from a journal entry or quick log. |
| Messaging, notifications service, email to coach | `lib/actions/messages.ts`, `lib/notifications/*` | **Reuse** for "I need help now", congratulations and the evening nudge. |
| AI layer: runner, guards, untrusted-text wrapper, limits, cost log, `ai_insights`, brief / draft / risk / digest / ask | `lib/ai/*` | **Extend** (Phase D): new features go through the same runner and guards; Ask tools keep reading as the coach, so RLS keeps private entries out. |
| Risk engine (six weighted signals, versioned config) | `lib/risk/*` | **Extend**: two new rule-based signals (hub inactivity, quick-log silence); weights rebalanced; version bumped. |
| Dashboard (Today), batched risk scores, `nutrition_day_totals` | `lib/data/dashboard.ts` | **Extend** with Milestones to celebrate, Recaps due, early-journey view. |
| Seed with archetype stories | `scripts/seed/*` | **Extend** (Phase E) with quick logs, journal entries, milestones, recaps. |

## 2. What is new

**Stats layer** (`lib/stats/*`, pure and unit-tested; the single source for the hub, the coach view, the digest and recaps): weekly consistency with a grace rule and make-up repair, never-reset counters, volume, strength series, milestone detection (idempotent), win ranking (a plateau still gets a positive win), then-vs-now snapshot, next-milestone (goal gradient), journey timeline, calendar heatmap, comeback detection, pattern detection over quick logs.

**Client Progress Hub** (`/client/progress`): journey header, Then vs Now (signature card), wins this week, strength, consistency (weekly rings, heatmap, weekly streak with a grace indicator), body and nutrition (supportive), next milestone, coach note, journey timeline. First visit asks for a main goal and three headline metrics; the coach sets defaults and can override; the client can change them later. Compares people only to their past selves.

**Coach side**: the same hub inside the client page, plus pinned note and "celebrate"; dashboard cards for milestones to celebrate, recaps due, and clients still in their first 90 days who have not hit early milestones. Nothing is sent automatically.

**Recaps**: generated at day 30 / 60 / 90, then monthly; a draft until the coach releases it; the client chooses what a share includes (photos and body weight are opt-in, off by default); the coach sees only a count of shares. Numbers come from code; an AI caption (labelled) is optional.

**Honest check-ins**: daily quick log (training and nutrition: on plan / mostly / off day, optional reason chips and a short note); journal ("Notes for my coach") that is sealed until the check-in is submitted or due, with a "Just for me" option the coach can never read; "I need help now"; a pre-filled check-in; a coach Week story with rule-detected patterns; clarifying questions the coach edits and sends; a tone check on replies to lapses; safety flags and crisis support text.

**Analytics** (own database only): events for the features above and a coach-only Engagement page.

## 3. Migrations (additive only; never destructive)

| File | Adds |
|---|---|
| `20261109000100_progress_hub.sql` | `hub_preferences` (main goal, three headline metrics, quick-log reminder time), `milestones` (unique per client + key, so a milestone is never awarded twice), `hub_notes` (coach's pinned note), `coach_settings.journal_release` (`at_check_in` default, or `immediately`). |
| `20261109000200_honest_checkins.sql` | `quick_logs`, `journal_entries` (with `visibility` coach / private and `themes`), `app.journal_released()` (the sealing rule, a reviewed SECURITY DEFINER helper), `attention_flags.source_type` widened to `journal` and `quick_log`, `check_ins.prefill` (what the client saw). |
| `20261109000300_recaps_analytics.sql` | `recaps`, `recap_shares` (client inserts a row per share; the coach can only count), `analytics_events`. |

Every new table has RLS on, a row in the RLS matrix and, where it matters, a dedicated test: **a coach can never read a "Just for me" entry; a coach cannot read a sealed entry before the check-in is submitted or due, and can afterwards; "immediately" mode releases at once; a client reads only their own; analytics are scoped; a client never sees a draft recap.**

## 4. Screens that change

Client: Progress (becomes the hub), Today (quick-log card, "welcome back" and milestone cards, hub link), Check-in (opens with the week summary), Habits (weekly consistency instead of a daily streak), Account (privacy and crisis-support copy). New: Quick log, Journal, Recaps.
Coach: client page Overview (hub + quick facts), Today (three new cards), Inbox detail (Week story, clarifying questions, tone check), Settings (journal release rule, crisis-behaviour disclosure). New: Engagement.
Invite page: the consent text gains the crisis-support behaviour.

## 5. Decisions made up front (details in DECISIONS.md)

1. **Weekly, not daily.** A week is "hit" at `floor(0.75 × planned)` sessions (min 1), so 3 of 4 counts. One non-hit week per rolling four weeks is forgiven (the grace). A missed week is repaired if make-up sessions in the following week (beyond that week's own plan) cover the shortfall. A broken streak is never shown, never notified: after a lapse the copy is "Welcome back" and the return session is celebrated.
2. **Quick-log and journal follow the same sealing rule.** What a client writes in the moment is not read by the coach until the check-in; the coach sees *that* the client logged (for risk signals) but not what. Safety flags are the one deliberate exception, and say nothing about why.
3. **Voice notes are the phone keyboard's own dictation.** Storing client audio (or sending it to a speech service) for health notes is a privacy cost this feature does not need; the box says "tap the microphone on your keyboard".
4. **"Just for me" entries and crisis language.** The coach never reads them and they never go to AI. If one contains crisis language the client is shown support numbers (Lifeline 13 11 14, 000) and offered a one-tap "Tell my coach"; the coach is *not* told automatically, because that would break the promise the label makes. Entries shared with the coach do notify the coach. Both behaviours are disclosed at onboarding and in settings.
5. **The evening nudge needs an hourly scheduler** (Vercel's free plan only schedules daily). A second route and an hourly GitHub Actions workflow are included; without them the rest works and only the nudge is missing.
6. **Cut order if time runs short** (from the brief): theme tagging of journal entries, shareable recap images, coach reply templates. Never cut: RLS and its tests, the forgiving-streak logic, Then vs Now, the sealed-journal safety behaviour.

## 6. Phases

A: audit + this plan, migrations with RLS and tests, stats layer with tests. B: hub, milestone detection and storage, coach view, dashboard cards. C: quick log, sealed journal, help-now, pre-filled check-in, safety. D: AI (week story, clarifying questions, tone check, congratulations, themes) with injection tests. E: recaps and sharing, analytics page, seed, smoke tests, docs. After each: lint, typecheck, tests, commit, a five-line summary.

## 7. Delivered, and what changed from this plan

All five phases are built and tested. Differences from the plan above, all recorded in DECISIONS.md (D-121 to D-141):

* `check_ins.prefill` was dropped: the pre-filled check-in is computed from current data each time it opens (D-130).
* A sixth and seventh migration were added (`my_journal_release()` so a client's screens can say truthfully who can read what; the AI insight kinds for the week story, questions, congratulations and recap captions).
* The risk engine's two new signals (app inactivity, quick-log silence) were added in a follow-up from dates only, with the weights rebalanced and the config version bumped (D-142).
* **Cut, as allowed:** AI theme tagging of notes, and coach reply templates. Shareable recap images were kept (drawn in the browser, D-139).
* Added beyond the plan: a tone safeguard (D-135), a dev-only design preview (`/dev/hub`, `/dev/honest`, D-127) and a boundary test proving the AI layer cannot reach private notes.
