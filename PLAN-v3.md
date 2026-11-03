# PLAN-v3: testing fixes, a full UI pass, the exercise database, Hevy-style training, and coach Requests

Written after reading PLAN.md, PLAN-v2.md, DECISIONS.md (D-001 to D-142), every migration, and the code each part touches. Rule for the whole plan: **extend what exists, never rebuild it, and never run a destructive migration** (every migration below only adds; the few that replace a trigger re-create it with the same behaviour plus the new column).

**Status:** Part 1 delivered (D-143 to D-152). Part 2's design system and Part 3 delivered (D-153 to D-158): tokens, brand roles, the component set, `/dev/design`, `npm run ui:shots`; the exercise types, library migration, import, search, picker and sheet (`docs/exercise-data.md`). Part 4 delivered (D-159 to D-168): the Hevy-style workout screen, session photos and videos in private storage with an offline queue, records, calendar, edit and repeat. Part 5 delivered (D-169 to D-175): requests, templates, multi-client send, review screen, in-workout reminders, the client's Requests card, Engagement completion rate. The Part 2 restyles are delivered (D-176 to D-180): the client shell and Today hero, the coach client page rail, the training calendar with the muscle heat map, the Clients table, shaped skeletons. Part 6 delivered except wearable sync (D-181 to D-185): reactions and comments, progression suggestions, form-check notes, readiness, the training-time nudge. What is left is in `docs/backlog-part6.md`. The Part 2 restyle of the real screens finishes after Parts 4 and 5.

Order, as asked: Part 1 (P0 first) -> stop for "continue" -> Part 2 design system -> Part 3 -> stop for "continue" -> Part 4 -> Part 5 -> Part 2 screen restyles -> Part 6. Never cut: the privacy fix, RLS tests, private media storage rules, the no-shame copy rules.

## What already exists and is reused

| Area | Already there | Reused for |
|---|---|---|
| Stack | Next 16 (App Router, Turbopack, `proxy.ts`), React 19, Tailwind 4, shadcn/ui (`src/components/ui`), Lucide, Geist font, `next-themes` (dark and light), coach brand colour (`lib/brand`) | Part 2 builds tokens on top of the existing CSS variables and shadcn primitives instead of replacing them |
| Shared UI | `shared/empty-state`, `page-header`, `form-fields`, `copy-button`, `call-action` (+ sonner toasts), `Sparkline`, weight/lift charts, `CalorieRing`/`MacroBar`, `Hub` sections, `bottom-nav` (client), coach `nav.ts` | Part 2 consolidates these into the named component set (StatTile, ProgressRing, SegmentedControl, BottomSheet, Skeleton, Avatar, ListRow, StickyActionBar) and adds only what is missing |
| Training data | `exercises` (105 built-in + coach custom; `muscle_group` enum of 12, `equipment_type` enum of 8, `instructions`, `video_url`), `programs`/`program_weeks`/`program_days`/`program_exercises`, `workout_sessions`, `workout_sets` (reps, weight_kg, rpe, is_warmup, note), `personal_records` (`max_weight`, `est_1rm`, `max_reps`, baseline flag), `lib/training/pr.ts`, `last-session.ts` | Part 3 and 4 add columns/enum values; session, set and PR history keep their IDs |
| Session screen | `workout-logger.tsx`: set table, rest timer (per-exercise seconds), PR notice, notes, localStorage draft saved as you go and restored, ad hoc exercises, "last time" values | Part 4 extends this component; nothing is rewritten |
| Media | Private `progress-photos` and `message-attachments` buckets, client-side `reencode` (strips metadata, resizes), signed URLs with the caller's own session, `photo-uploader`, export and deletion of photos | Part 4/5 add a `session-media` bucket with the same rules and the same re-encode step |
| Safety and honesty | Deterministic safety screen, flags with RLS, sealed journal, Just-for-me, AI boundary test, tone safeguard, analytics (counts only), Engagement page | Part 5's AI suggestions go through the same runner and boundary; request events are counts only |
| Inbox, Messages, Today dashboard, client page, Engagement | All exist (Part 1 changes them) | Part 2 restyles; Part 5 adds Request entry points |
| Program builder | Weeks/days/exercises tree, templates, assign (clone) | Part 2's training calendar view reads the same tree; Part 6 heat map reads the same exercises' muscle groups |
| Jobs | Daily job, hourly nudge job, `CRON_SECRET`, `job_runs` | Request reminders for "next check-in" reuse the check-in flow; no new scheduler is needed |

## Part 1: what the audit found (delivered)

* **The Mia flag (P0).** The seed does not create one (proved by building every seeded text through the real screen on three run-dates, and by a test that now asserts Mia has no flag). Every code path that can raise a flag was read: check-in answers, messages, shared notes (urgent only), "I need help now", the daily sweep, the AI brief, and the "Let [coach] know" tap. None reads a private note except the tap, which the client chooses. So the likely cause is a hosted-database row made by an earlier action in testing (for example that tap), but the screen could not show it. Whatever the cause, it can no longer happen silently: the database now refuses a flag from a private note, and a flag the client asked for says so in the generic words and carries no topic.
* **Why the early items and nudges appeared.** They read stored milestone rows, which only exist after something has looked at a client. Jack, Priya and Noah had never been opened, so they looked like they had done nothing. Both now read what actually happened.
* **Why "0 of 0".** The metric counted analytics events and the seed wrote none; it now reads the check-ins themselves.

## Part 2: UI redesign (design system first)

* **Reuse:** CSS variables and shadcn tokens already in `globals.css`; Geist; Lucide; `next-themes`; the brand colour derivation in `lib/brand`.
* **New:** a `src/components/ds/` set (Card variants, StatTile, ProgressRing, Sparkline wrapper, SegmentedControl, BottomSheet, EmptyState with illustration, Skeleton, Toasts (sonner, themed), Avatar, Badge variants, ListRow, StickyActionBar), tabular numerals on every number, an elevation and motion scale, `prefers-reduced-motion` honoured everywhere, auto-contrast of the brand colour (WCAG AA checked in a test).
* **Screens that change:** every client tab (Today card stack with one primary action, Train, Food, Progress, Chat) inside a centred max-width shell; coach Today (KPI strip, triage queue, client table with sparkline/adherence ring/last active/risk), client page (sticky header, tabs, right rail for notes, AI brief, requests), program calendar (1/2/4 week views, drag and drop, muscle heat map), inbox, messages, engagement.
* **Quality gate:** before/after screenshots at 390 and 1440 for each main screen into `/docs/ui`, axe checks (contrast, labels, focus) in the Playwright smoke specs, skeleton loaders wherever data loads. Playwright and axe need a running Supabase with the seed, so they are written and wired here and run by the user (this environment has none).

## Part 3: the full exercise database

* **Reuse:** `exercises` and its two unique indexes (a built-in name is unique, so the import must dedupe by mapping), `instructions`, `video_url`.
* **Licence check first:** read the repository licence and image notes before importing; record provenance in `/docs/exercise-data.md`; if image rights are unclear, import text only and flag it.
* **Additive migration `…_exercise_library.sql`:** columns on `exercises`: `source`, `license`, `external_id`, `aliases text[]`, `level`, `category`, `force`, `mechanic`, `secondary_muscles`, `images text[]` (our own storage paths, never hotlinked), `exercise_type` (new enum: `weight_reps`, `bodyweight_reps`, `weighted_bodyweight`, `assisted_bodyweight`, `duration`, `distance_duration`, `weight_duration`); `exercise_import_map` (external id -> our id, so re-running is idempotent and built-in IDs are preserved); `exercise_favourites`; `exercise_requests` (the coach's "request an exercise" to-do list for the owner); a public-read `exercise-images` bucket (non-personal data) written by the import script only.
* **Set model:** `workout_sets` gains `duration_seconds`, `distance_m`, `set_type` (`normal|warmup|drop|failure`, replacing the `is_warmup` boolean in the UI while keeping the column), and assisted bodyweight stores assistance kg with the type deciding the sign. `pr_type` gains values for best set volume, longest duration, longest distance, so PR logic is per type (tested).
* **New:** `npm run import:exercises` (idempotent), fuzzy and alias search with filters, recently used, favourites, "My custom", "Create custom exercise" from an empty result, the exercise sheet (images, instructions, cues, coach video link or upload, the client's history, records, estimated 1RM).

## Part 4: Hevy-style tracking and session media

* **Reuse:** `workout-logger.tsx` (set table, rest timer, PR notice, localStorage draft), `last-session.ts` (previous values), `pr.ts`, the finish summary, the progress-photo upload and re-encode path.
* **New in the logger:** always-visible workout timer and an optional wake lock, PREVIOUS column (tap to copy), set-type menu, RPE column, tick-to-complete starting the rest timer (+/-15 s, end-of-rest sound or vibration, per-exercise default with client override), real-time PR celebration (non-shaming, brief), plate calculator (AU kg defaults, configurable bar), per-exercise session notes, coach notes above each exercise, supersets, reorder/replace/skip/add from library, exercise sheet from the name, a richer finish screen (title, description, duration, volume, sets, PR list, muscle-group volume graph, notes), history and records pages (best per rep count), workout calendar, edit finished workouts, repeat a workout.
* **Session media:** table `session_media` (client, session, optional exercise and set, path, kind, size, duration, status) and a private `session-media` bucket (client folder, coach read via the existing ownership function, signed URLs only); limits from config (60 s, 100 MB); client-side compression and the existing metadata strip; direct-to-storage resumable upload with progress and retry; an IndexedDB offline queue that syncs when back online; coach sees media inline and can comment (`session_media_comments`). Export and deletion extended and tested.
* **Offline:** the existing "saved on this device as you go" draft stays the source of truth; new fields are part of the same draft; sync is idempotent (client-generated set ids).

## Part 5: Coach Requests

* **Tables (new, RLS on all):** `request_templates`, `coach_requests` (coach, client, type, title, instructions, linked exercise, example link, due, reminder mode, repeat cap, status `open|submitted|reviewed|needs_redo|closed`), `request_submissions` (media or text, reviewer comment, verdict), `request_events` (shown, passed, snoozed, "can't, because…" reason chips; counts only), `request_suggestions` (AI proposals awaiting the coach's approval).
* **Rules:** clients see only their own requests, coaches only their own clients'; media reuses the Part 4 pipeline and private bucket; AI never reads media and never sends; the coach approves every suggestion; per-request per-session reminder cap (default 3), quiet hours respected, finishing a workout is never blocked, no shame wording (the client-copy scan test already guards this).
* **Screens:** a Request button on the client page, session view and inbox; template library and multi-client send; review screen; Requests card on Today; in-workout card on the linked exercise; end-of-workout checklist item; finish-screen list; completion rate on Engagement.

## Part 6: extras (only if time remains, else backlog)

Reactions and short comments on sessions/PRs; coach-approved progression suggestions; annotated form-check review; 3-tap readiness check (never blocks training); "usual training time" nudge; muscle coverage heat map per program week; wearable sync (backlog only).

## Additive migrations planned

| File | Adds |
|---|---|
| `20261110000100_flag_provenance.sql` (done) | `attention_flags.via`, guard trigger refusing flags from private notes |
| `…_exercise_library.sql` | exercise metadata columns, `exercise_type`, import map, favourites, exercise requests, `exercise-images` bucket |
| `…_set_types.sql` | `workout_sets` duration/distance/set_type; new `pr_type` values |
| `…_session_media.sql` | `session_media`, `session_media_comments`, private bucket + storage policies |
| `…_coach_requests.sql` | the five request tables with RLS |
| `…_reactions.sql` (Part 6) | session reactions/comments |

Every migration ships with RLS tests (meta tests already fail the build for a table without coverage) and is applied to the in-process Postgres by the test harness.

## Not verifiable here

No hosted Supabase, so server actions, storage uploads, realtime and the Playwright/axe runs are verified by unit tests, the in-process RLS harness and made-up-data previews only. Each part's summary says exactly what was and was not run.
