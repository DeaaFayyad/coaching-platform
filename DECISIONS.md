# DECISIONS

Log of every non-obvious choice made while planning and building. Format: **Decision** → *Why* → *Alternatives*.
All entries are **Proposed** until the plan is approved, then **Accepted**. New entries are appended as I build;
reversals are recorded as new entries that supersede old ones (never silently edited).

Phase 0 entries: D-001 … D-047. Phase 1 entries: D-048 … D-056 and Phase 2 entries: D-057 … D-064, Phase 3 entries: D-065 … D-072 (listed at the end, plus *revisions* of earlier entries noted inline). Phase 4 entries: D-073 … D-088. Phase 5 entries: D-089 … D-100. Phase 6 entries: D-101 … D-109.

---

## Tooling and environment

**D-001 — npm as package manager.** pnpm isn't installed here and npm 11 is fine. *Alt:* install pnpm (extra setup step for you, no real gain at this size).

**D-002 — One Next.js app, no monorepo, `src/` directory.** Single deployable, shared types between server and UI, simplest README. *Alt:* Turborepo workspaces (overhead with no second consumer).

**D-003 — Route layout: `/coach/*` and `/client/*` in separate route groups, `/` redirects by role.** Two clear shells with their own layouts (sidebar vs bottom tabs); easy to guard in `proxy.ts`. *Alt:* single shell with role switches (muddles two very different UX targets).

**D-004 — Hosted Supabase (Sydney, `ap-southeast-2`) for running the app; own SQL migration runner.** No Docker here, so `supabase start` is unavailable; hosted free tier is a 2-minute setup and keeps data in Australia. `scripts/db-migrate.ts` applies `supabase/migrations/*.sql` via `pg` (tracking table compatible in spirit with the CLI's). Migrations remain plain SQL so CLI users can `supabase db push`. *Alt:* require Docker (extra install; blocks me from running anything).

**D-005 — RLS tests run on PGlite with a Supabase auth shim, applying the real migrations.** Zero infrastructure, runs in CI and on `npm test`, and lets me verify RLS in this environment. Shim provides `auth.uid()/jwt()`, roles, `storage.objects`/`foldername()`, `supabase_realtime` publication. `RLS_TEST_DATABASE_URL` runs the identical suite on real Postgres/Supabase. Known gap: PGlite isn't Supabase's exact build, so I re-run on the hosted project once creds exist. *Alt:* only test against hosted Supabase (needs creds, slow, shared state); local Homebrew Postgres only (not reproducible for you).

**D-006 — Native Postgres enums; TS types generated from the migrated schema.** `scripts/gen-db-types.ts` introspects PGlite after migrations and emits `Database`-shaped types plus an enum `Constants` object, so Zod enums derive from the DB (one source of truth). If `supabase gen types` works without Docker I'll prefer it. *Alt:* text + CHECK constraints with hand-mirrored Zod enums (drift risk).

**D-045 — `git init` at scaffold, one commit per phase, GitHub Actions CI (lint, typecheck, unit, RLS).** You asked for a commit after each phase. CI needs no secrets. No remote is configured or pushed to.

**D-046 — Logging and analytics.** `lib/logger.ts` logs event names and IDs only; `no-console` lint in `src`; no analytics/tracking/third-party scripts; no error-reporting SaaS; `noindex` on app routes. *Why:* health data, Privacy Act mindset.

**D-042 — Working name "FitnessApp".** Matches the folder; `NEXT_PUBLIC_APP_NAME` makes renaming a one-line change. No branding work until you pick a name.

## Auth and data model

**D-007 — Profiles and roles are created only by server code (admin client); nothing trusts `user_metadata`.** A user signing up directly against the Supabase API gets an `auth.users` row but no profile, hence no access (all policies require a profile role). Coach signup and invite acceptance are server actions. README recommends disabling open signups. *Alt:* `handle_new_user` trigger reading metadata (privilege-escalation risk).

**D-008 — `clients` (shared) is split from `client_private` (coach-only: notes, tags, renewal date, `ai_excluded`).** RLS is row-level, so mixing coach-private fields into a row the client can read would leak them. *Alt:* column-level privileges (can't differ per user), or views (extra surface).

**D-009 — Denormalised `client_id` on every client-written table; trees use "parent is visible" EXISTS policies.** Single-column policies are simple, fast and easy to test; trees (programs, meal plans) avoid duplication by relying on the parent's RLS. Indexed everywhere.

**D-010 — Column-level limits are enforced by triggers.** Ownership columns (`coach_id`, `client_id`, `profile_id`, `role`) are immutable for non-service roles; `check_ins`, `food_log_entries`, `messages`, `profiles` get role-specific limits. RLS alone can't restrict columns by actor.

**D-011 — Assigning a program or meal plan clones it into the client's own copy (`client_id` set, `is_template = false`).** Later template edits never silently change a client's plan or history. Editing a client's copy is allowed and live. *Alt:* reference the template plus overrides (complex diffing, surprising behaviour).

**D-012 — The program builder saves via a `save_program_tree(jsonb)` RPC that upserts/diffs by client-generated UUIDs.** Gives atomicity (supabase-js has no multi-statement transactions) and keeps IDs stable so past `workout_sets.program_exercise_id` links survive edits (`ON DELETE SET NULL` for removed items). Runs `SECURITY INVOKER`, so RLS still applies.

**D-044 — Builder reordering via up/down buttons and keyboard, not drag-and-drop, for v1.** Accessible and quick to build; dnd-kit can be added later without data-model change.

**D-047 — Dates and time.** Log dates are `date` values in the **client's** timezone (default `Australia/Sydney`); instants are `timestamptz`; weeks start Monday; all conversions go through `lib/format/au.ts` with tests across AEST/AEDT changeovers.

## Training

**D-018 — PR rules.** Per exercise, excluding warm-ups: `max_weight` (heaviest `weight_kg` at ≥ 1 rep), `est_1rm` (Epley `w × (1 + reps/30)`, only for 1–12 reps), `max_reps` for bodyweight exercises (weight 0). A PR must beat the prior best from earlier sessions; ties don't count; the first-ever log for an exercise sets a baseline and is not celebrated (avoids noise). Detected server-side on save, stored in `personal_records`.

**D-021 — In-progress workouts are drafted in local storage and restored after refresh/offline.** Gyms have poor signal; losing sets is the worst client-side failure. Synced on finish. (Local storage holds only the draft and is cleared on submit.)

## Nutrition

**D-013 — Placeholder foods live in code, not in the `foods` table.** The DB `foods` table holds custom foods (and any future cached external foods). Log entries and recipe/meal-plan items reference a food by `(provider, provider_food_id)` or `food_id`, so a future real database plugs in without migrating data. Every placeholder item: `source = "placeholder"`, `verified = false`.

**D-014 — Nutrient values are per serving; log entries snapshot the computed nutrients.** Editing or replacing a food (or swapping the TBC provider) never rewrites diaries. Coach corrections keep `original_values` for audit.

**D-015 — Day-type resolution.** Training-day targets apply if (a) the client set a `day_type_override` for that date, else (b) the date's weekday is in the active program's `schedule_weekdays`, else (c) a workout session was logged that day; otherwise rest-day targets. If only one target type exists it applies to all days.

**D-016 — Adherence formula (configurable in `lib/nutrition/config.ts`).** Per metric, kcal/carbs/fat: `max(0, 1 − |actual − target| / target)`; protein is a floor: `min(actual / target, 1)`. Day score weights: kcal 40 %, protein 30 %, carbs 15 %, fat 15 %. Weekly adherence = mean over *logged* days; a day counts as logged if it has ≥ 1 entry and ≥ 500 kcal. Also reported: days logged, average vs target, macro split. Simple enough for a coach to explain to a client.

**D-017 — Energy check uses the 4/4/9 factors as specified.** Flags when logged kcal differs from `4P + 4C + 9F` by more than 10 %. Skipped for quick-add entries without macros and for entries under 50 kcal. Known limitation: alcohol (7 kcal/g) and fibre (≈ 2 kcal/g in FSANZ practice) will legitimately trip it; flags are advisory and coach-dismissable. Outlier limits (e.g. single entry > 2,000 kcal) are config.

**D-038 — Barcode scanning behind `NEXT_PUBLIC_FEATURE_BARCODE`: native `BarcodeDetector` where supported, manual code entry elsewhere.** Camera permission flow with clear denied/unsupported states; wired to `registry.getByBarcode()`; shows "Barcode lookup: TBC" until a provider is configured. No decoding library dependency yet (iOS Safari lacks `BarcodeDetector`; manual entry covers it). *Alt:* bundle zxing (size, and pointless while the database is TBC).

**D-039 — "Food database: TBC (placeholder data only)" banner shows when `role = coach` or `NODE_ENV = development`; never to clients in production.** Matches the brief. The TBC comment is at the registry, plus a README section.

## Progress, habits, storage

**D-019 — Weight moving average.** For each day with a weigh-in: mean of the per-day values in the trailing 7 calendar days (same-day duplicates averaged first); `null` until there are ≥ 2 distinct days in the window. Raw points are drawn faintly under the line.

**D-022 — Photos and storage.** Photos are re-encoded and resized (max 1600 px) in the browser before upload, which strips EXIF/GPS. `progress-photos` and `message-attachments` are private with `{client_id}/…` paths and signed URLs from the user-scoped client; `branding` is public-read (logo needed on the pre-login invite page), write limited to the coach's own folder. No avatars table in v1 (initials).

## Check-ins, messaging, notifications, jobs

**D-023 — Check-ins are rows generated per due date by the daily job.** Two separate fields: `state` (pending/submitted/missed) and `review_status` (new/reviewed/needs_follow_up). Each check-in stores a `form_snapshot` so editing a form later never changes past answers. Linked metrics (e.g. weight) are written to `body_metrics` on submit. Missed = still pending after the due date has passed.

**D-024 — Messaging.** One thread per coach/client pair. Read state changes only through a narrow `mark_thread_read` RPC (messages are otherwise immutable). `messages.draft_source` records AI provenance. The coach style sample = the last ~20 messages with `draft_source IS NULL` (fully human-written), each trimmed — never AI drafts, which would cause voice drift.

**D-025 — Notifications.** In-app row plus optional email via an `EmailProvider` interface (`ResendEmailProvider`, `ConsoleEmailProvider` when no key). Emails contain **no health data** (just "new message / check-in due" and a link). Message emails are batched by the daily job rather than sent per message. Push is v2.

**D-026 — One daily job endpoint, Vercel-cron compatible (`CRON_SECRET`), also runnable as `npm run jobs:daily`.** Scheduled 20:00 UTC (≈ 06:00–07:00 Sydney); that instant falls on the same calendar date across all Australian timezones. Steps are independent and idempotent. Hourly granularity is v2. Job logs hold counts only.

**D-027 — The rule-based risk engine ships in Phase 4 (with the Today dashboard); Phase 5 adds only the LLM "why" sentence.** The dashboard's "who needs attention" needs scores, and the rules are deterministic. Initial tunable weights (sum 100): missed check-ins 30, missed logs 20, adherence drop 20, weight trend vs goal 15, message silence 10, negative sentiment 5; levels at 25 / 50 / 75. Sentiment starts from a keyword lexicon so the signal exists without AI.

## AI

**D-028 — Structured output via forced tool-use + Zod validation, one retry with the validation error, then deterministic fallback.** Zod 4's JSON-schema export feeds the tool `input_schema`. I'll check current SDK docs before implementing.

**D-029 — Models and cost.** `AI_MODEL` required to enable AI; optional `AI_MODEL_FAST` for themes and risk reasons (falls back to `AI_MODEL`). Prices live in `lib/ai/pricing.ts` as an explicit *estimate* table; `ai_usage` stores raw token counts so cost can be recomputed later.

**D-030 — Data minimisation for AI.** Prompts contain first names, IDs and the needed metrics/text only (no email, DOB, surname, phone). **Raw prompts are not stored**; `ai_insights` keeps outputs, `input_hash` and `source_refs` (table + row IDs). Insights cascade-delete with the client.

**D-031 — AI cannot send or write client-facing data.** `lib/ai/**` may not import `lib/messaging/send` or any client-facing writer (lint `no-restricted-imports` plus a test). Drafts are returned to the editor; a human action sends them.

**D-032 — Ask-your-data tools run on the coach's user-scoped Supabase client and citations are validated.** Even a fully jailbroken model can't cross tenants; invented citations (not in tool results) are rejected; max 6 tool calls per question; no SQL from the model, ever.

**D-033 — Limits.** Defaults per coach: 30 AI requests/hour, 200/day, 2,000,000 tokens/month (input + output); overridable via env defaults and per-coach columns. Counted from `ai_usage` (works on serverless, no Redis). Hitting a limit triggers the same graceful fallback as an API failure.

**D-034 — Caching by `input_hash`.** Key = hash of (kind, prompt_version, model, normalised input). Hits return the stored `ai_insights` row; TTL 24 h (check-in briefs: until the underlying data changes, which changes the hash). Cache hits are logged in `ai_usage` with zero tokens.

**D-035 — AI consent controls.** Coach-level `ai_enabled`, per-client `ai_excluded` (in `client_private`), and an AI-use disclosure in the invite-acceptance privacy notice. Excluded clients are skipped by every AI feature, including Ask.

**D-036 — `AI_PROVIDER=mock` runs the whole AI surface with canned, schema-valid outputs.** Needed for tests and for demoing without a key; dev-only. Unit tests use an injected fake LLM and never touch the network. An opt-in `npm run ai:eval` can hit the real API.

**D-037 — A deterministic safety screen runs on every check-in/message regardless of AI.** It raises `attention_flags` for injury, disordered-eating and self-harm language, and when a flag is open no AI advice or draft is produced for that subject. Safety must not depend on an API key or model availability. It is intentionally recall-biased (false positives are cheap; the coach just looks).

## Account, privacy, branding, data

**D-040 — Client deletion is a hard delete; export is JSON plus a CSV zip.** Deletion removes rows, storage objects and the auth user and requires typing their email; the coach sees the client disappear. Export is self-serve and built from RLS-scoped reads. Coach-account deletion is out of scope for the MVP.

**D-041 — Branding.** Brand colour is applied to the client shell through CSS variables; text colour is chosen by a tested WCAG-contrast helper so a poor colour choice can't make the UI unreadable. Logo goes to the public `branding` bucket.

**D-043 — Seed data is deterministic.** Seeded PRNG so every run produces identical data; coach plus 8 archetype clients (two slipping); demo password printed by the script, not committed; includes an injury mention (raises a flag) and a benign prompt-injection string. Built incrementally each phase and finalised in Phase 6.

## PWA and design

**D-020 — Hand-written service worker, no Serwist/next-pwa.** Fewer moving parts with Next 16/Turbopack; the requirement is "installable with a sensible offline shell", which is ~60 lines: cache-first static assets, network-first navigations, `/offline` fallback, versioned cache names.


---

## Phase 1 additions and revisions

**D-048 — Cache Components and partial prefetching are OFF; every route renders per request.** The Next 16 scaffold enables both by default. This app is entirely per-user and authenticated, so there is no shared static shell to cache, and Cache Components would force a Suspense boundary around every session read. `export const dynamic = "force-dynamic"` in the root layout also guarantees a build made *before* Supabase env vars exist can't bake in stale redirects (found when the first build prerendered `/coach` as a redirect to `/login`).

**D-049 — REVISES D-005: the RLS suite targets PGlite only for now.** I had planned `RLS_TEST_DATABASE_URL` to run the same suite on real Postgres. Pointing a suite that creates tables at a live database is a foot-gun (it could be your hosted project), so it is deferred. Instead, once Supabase credentials exist, a separate read-only script will log in as real users through the real API and assert the same isolation end to end. Fidelity gap vs. real Supabase stays on the risk list.

**D-050 — REVISES the mechanism in D-007 (the invariant is unchanged): coach sign-up uses standard Supabase `signUp` plus a server-side onboarding step.** Using `admin.createUser` for coaches would bypass email confirmation. Now: `signUp` (with confirmation if enabled) -> `/onboarding` -> server action creates the `profiles`/`coaches` rows with the service role. Roles are still granted only by server code, never from metadata; a login with no profile can access nothing (tested). `user_metadata` is used only to prefill the onboarding form.

**D-051 — Coach AI settings move out of `coaches`.** `coaches` is readable by that coach's clients (for branding), so it only holds brand fields (`business_name`, `brand_colour`, `logo_path`). AI toggle/limits/budget will live in a coach-only `coach_settings` table in Phase 5.

**D-052 — Migration files use 14-digit timestamp names** (`20261101000100_foundation.sql`) instead of `0001_...`, so the same files work with `supabase db push`. `scripts/db-migrate.ts` records them in `supabase_migrations.schema_migrations`.

**D-053 — One account = one role, and an invited email must not already have an account.** If an invited address already has a login (e.g. the person is also a coach), acceptance fails with "contact your coach". Supporting multi-role accounts is out of scope.

**D-054 — Invite acceptance claims the invite first.** The single-use token is claimed with an atomic `UPDATE ... WHERE accepted_at IS NULL ... RETURNING`; any later failure releases it and removes the half-created user. Two simultaneous clicks cannot both succeed.

**D-055 — The shadcn registry's `cn` package is kept.** Current shadcn components import `cn` from the shadcn-maintained `cn` npm package (a drop-in for clsx + tailwind-merge). It is the upstream default, so future `shadcn add` calls need no rewrite.

**D-056 — npm lockfile discipline.** `npm install <pkg>` after the first install silently dropped native optional dependencies (rolldown) from the lockfile, breaking Vitest. The lockfile was regenerated with a clean install and now contains all platform bindings; after adding any dependency, verify `npm test` still runs (and regenerate with `rm -rf node_modules package-lock.json && npm install` if not). CI uses `npm ci`.


---

## Phase 2 additions

**D-057 — The built-in library is strength-focused (105 exercises); cardio and conditioning are out for v1.** Logging a run or ride needs time/distance fields that the set model (reps, kg, RPE) doesn't have, and half-supporting them would confuse clients. `muscle_group` therefore has no `cardio` value (adding one later is a one-line `ALTER TYPE`). Coaches can prescribe cardio in a day's notes or as a custom exercise. The library lives in a data migration (not the demo seed) so it exists in every environment.

**D-058 — REFINES D-009: program-tree children carry `program_id` and composite foreign keys keep it honest.** `program_days (week_id, program_id)` and `program_exercises (day_id, program_id)` reference their parent's `(id, program_id)`, so a day can never point at a week of a different program. Policies are then a single-column check through two reviewed SECURITY DEFINER helpers (`coach_owns_program`, `can_read_program`). Position uniqueness is `DEFERRABLE INITIALLY DEFERRED` so a reorder can swap positions inside one transaction.

**D-059 — Finishing a workout is one RPC; PRs are computed on the server from a PR ledger.** `save_workout` replaces the session's sets and PR rows and marks it complete atomically. The action reads prior bests from `personal_records` (which includes baselines, so no formula is duplicated in SQL), runs `detectPrs`, and passes the result to the RPC. The browser never supplies PRs. Accepted limitation: `personal_records` is client-writable under RLS (like their own sets), so a client could forge their own PRs through the API; the only person misled would be their coach, and the same is true of faking a set's weight.

**D-060 — Program weeks are consecutive 7-day blocks from the start date, not calendar weeks.** A program that starts on a Wednesday has week 1 run Wednesday to Tuesday. If the number of ticked training weekdays equals the number of days in a week, day N is scheduled for the Nth weekday (so "missed" and "due today" are meaningful); otherwise the program is flexible and nothing is ever "missed". See `lib/training/schedule.ts`.

**D-061 — One active program per client, enforced by a partial unique index.** Assigning a new program completes the previous one inside `clone_program`. Past programs stay readable to the client and coach for history.

**D-062 — Seed data is validated against the real schema in a test.** The seed's pure `buildTrainingData` is loaded into the in-process Postgres (every constraint, FK and RLS rule applies) and checked for determinism, archetype shapes and PR-ledger consistency, because the seed can't be run against Supabase in this environment. Ids are deterministic (`stableId`), so reseeding is idempotent.

**D-063 — Destructive confirmations use the browser's native `confirm()`.** Delete template, end program, remove a day/week. It's accessible, works on every device and needs no extra component; a styled dialog is a polish item.

**D-064 — Workout-logger scope.** Exercises added on the fly don't show "last time" numbers (only planned ones do); completed workouts are read-only (editing past logs is out of scope); RPE tracking is a per-workout toggle, defaulting on when the program prescribes RPE. The in-progress draft lives in local storage (D-021) and is cleared on finish or discard.

**Bug found by rendering it (Phase 1 carry-over):** shadcn's `<CommandDialog>` in this version doesn't provide the cmdk `<Command>` context, so `<CommandInput>` threw when the dialog opened: it broke the ⌘K palette from Phase 1 as well as both new exercise pickers. All three call sites now wrap their content in `<Command>`, and `src/test/command-dialog.test.ts` fails the build if a future usage forgets.


---

## Phase 3 additions

**D-065 — Recipes, meal-plan meals and saved meals are validated jsonb arrays of snapshot items, not child tables.** The data model lists `meal_plan_days` as a table (kept), but `recipe_items`, `meal_plan_meals` and `meal_plan_items` are folded into jsonb (`recipes.items`, `meal_plan_days.meals`, `saved_meals.items`). Every item already carries a nutrient snapshot and a provider reference (D-014), so there is no foreign-key integrity to lose, whole-document saves are atomic, and RLS stays tiny (two policies for a whole plan). Reads re-validate each item with Zod and drop anything invalid rather than trusting stored JSON. Trade-off: no SQL-level querying of "which plans use food X"; not needed for the MVP.

**D-066 — REVISES D-016: adherence scoring is steeper.** The first version scored a client eating 25 % over target and logging less at 83 %, barely below their usual 89 %, so a coach would not notice. Found by the seed-data test. Closeness now falls to zero at a deviation of 50 % of the target (`zeroDeviation`, in `lib/nutrition/config.ts`): 10 % off scores 80 %, 25 % off 50 %. Protein stays a floor and the day weights are unchanged.

**D-067 — Who computes nutrient snapshots.** For the client's diary the server always resolves the food from its provider and computes the snapshot, so the browser never supplies nutrients (except quick-add, where the client types them on purpose). Coach recipe and meal-plan builders send snapshot items that are validated by schema: a coach can only affect their own data, and the numbers come from the same search results the server returned.

**D-068 — Food visibility and verification.** A coach's foods are visible to all their clients. A client's own foods go into their coach's network *unverified* and are private to the author and the coach until the coach verifies them, after which they're shared with the coach's other clients. `source` (`coach`/`client`) is set by a database trigger from who created the row, and clients cannot set `verified` (policy plus trigger). A "Needs review" filter on the coach's Foods page lists client-made foods awaiting verification.

**D-069 — Progress photos.** The browser re-encodes the image (D-022), uploads it straight to the private `progress-photos` bucket under `{client_id}/…` (storage RLS: client writes, client and coach read), then calls `registerPhoto`, which checks the path, confirms the object exists, and inserts the row (the table's CHECK ties the path to the client). Reads use 5-minute signed URLs created with the caller's own session. Deleting removes the object then the row. The seed does not include demo photos (it would need binary assets); upload through the app.

**D-070 — Water is a diary field and a built-in habit.** Water lives in `daily_logs.water_ml` (with the +250/+500 mL tracker on the Food tab) and is shown as a built-in "Water" habit with streaks computed from the same data, so there is one source of truth. `habit_kind` therefore has no water value; steps, sleep, tick-box and count habits are rows in `habits`.

**D-071 — Targets over time and day type.** `nutrition_targets` gets a new row per effective date (history preserved, so changing targets never rewrites how past weeks are scored). The day type for a date resolves per D-015; the client can override a day ("Auto / Training day / Rest day"), which is stored in `daily_logs`.

**D-072 — Review checks are computed, not stored.** The energy-mismatch (4/4/9, 10 %) and outlier checks are derived whenever an entry is read, so changing the thresholds applies retroactively. Only the coach's manual flag/correction is stored, and corrections keep the client's original values in `original_values` via a database trigger, so the audit trail can't be skipped by any code path.

**UI notes from rendering it:** shadcn's `SheetContent` (bottom) and `TabsList` set their heights through `data-[side=bottom]:h-auto` and `group-data-horizontal/tabs:h-8`; overriding them needs the *same variant* (`data-[side=bottom]:h-[92dvh]`, `group-data-horizontal/tabs:h-auto`), a plain `h-[92dvh]` loses.


---

## Phase 4 additions

**D-073 — A check-in carries a frozen copy of its form; answers are typed rows.** Editing a form later never changes a check-in already sent (`check_ins.form_snapshot`), and the question's label and type are copied into each answer row by the database function, never trusted from the caller. A whole submission is one transaction, `submit_check_in`: it replaces the answers, writes any linked measurement into `body_metrics` (an allow-list of seven columns; an unknown one is rejected before it reaches dynamic SQL) and flips the state. The RPC is SECURITY INVOKER, so RLS still decides what it may touch. Answers use one of four typed columns plus a photo reference, and a CHECK requires exactly one.

**D-074 — The client's draft lives on their device only.** One question per screen, a progress bar, large touch targets, "Skip" on optional questions and a review screen. Half-finished answers are kept in `localStorage` (wrapped in try/catch so a blocked store never breaks it) and never sent to the server, so a coach can never see something the client hasn't submitted. The default form is 10 questions with 4 required; the page says "about N minutes" from the question count. Found by rendering: a controlled number field that re-rendered from the *parsed* number swallowed the decimal point ("81.4" became "814"); the field now keeps the text as typed (`lib/checkins/number-input.ts`, with a regression test).

**D-075 — Who may change what on a check-in is enforced three ways.** The state machine is `pending → submitted` (the client, once) or `pending → missed` (the daily job). `review_status` exists only on submitted check-ins (a CHECK). A trigger lets a client change nothing except submitting and a coach nothing except reviewing; `reviewed_at`/`reviewed_by` are stamped by the database so a coach cannot forge who reviewed it. The RLS policy, the trigger and the RPC's own `state = 'pending'` filter overlap on purpose. Mutation testing confirmed it: deleting any one of those layers alone changes no test result, because the others still block the action (three of the twenty mutations survived for exactly this reason). That is the point of defence in depth, but it also means no test proves each layer in isolation.

**D-076 — Scheduling.** One weekly schedule per client (MVP). The daily job creates a check-in for today and any of the previous two days it may have missed (the unique `(client_id, due_on)` makes reruns harmless), never before the schedule existed and never for a client who hasn't joined yet (they could only ever become noise as "missed"). A client has 2 days of grace, gets one reminder the day after, and after the grace period the job marks it missed. A coach can also send a check-in now, outside the schedule.

**D-077 — The safety screen is deterministic and runs without AI.** It reads every client check-in answer and message for self-harm, disordered-eating, medical red-flag and injury language and raises a coach-only `attention_flags` row. Because a missed flag costs far more than a noisy one: self-harm and disordered-eating phrases are **never** suppressed (not by "not", not by context); only injury and medical terms ignore a plain "no pain / none / not injured", scoped to the clause (a "but", "however" or comma ends it) so the default "any pain or injuries?" question doesn't flag every honest "none". It stores only the matched phrase (at most 40 characters), shows it to the coach inside the app, and the app **never generates advice** for these topics. Notifications and emails say only that someone "needs a personal follow-up", never why or what. It runs at submit/send time and again in the daily job over the last two days, so a submission that reached the database another way is still caught (flags are idempotent per source and category). Known limits: English keywords only, simple normalisation (case, accents, curly quotes, zero-width characters, but not leetspeak beyond a couple of cases), the first 20,000 characters, and no understanding of sarcasm. False positives are accepted by design. Tests include hostile input (no catastrophic backtracking) and text that tries to instruct the screen.

**D-078 — Risk is rules-first, explainable and tunable.** `lib/risk/config.ts` holds every number: six signals worth 30 / 20 / 20 / 15 / 10 / 5 points (missed check-ins, days without food logged, adherence drop or persistently low adherence, weight moving the wrong way for the goal, message silence, a small word-list sentiment signal), with levels at 25 / 50 / 75. Each signal produces a plain sentence built **only from counts and dates** ("Missed 2 of the last 3 check-ins"), so the reason can never contain a client's words and a test with a hostile message proves it. Signals that lack history are "not applicable" and add nothing, so a brand-new client is never at risk for being new. One consequence worth knowing: a client who has stopped logging altogether has no adherence or weight to judge, so their maximum is 65 ("At risk"); reaching "Needs attention" takes the data itself turning bad. The score is stored with the rule version, so old scores stay explainable. The Today page uses stored scores and calculates any missing ones itself, up to 25 per visit, so a new client or a freshly seeded demo isn't blank before the first job run.

**D-079 — Notifications are made by the server, from words that contain no client data.** There is no INSERT policy on `notifications`: users cannot notify anyone, so a recipient is always worked out server-side (a client's own coach, a coach's own client). The copy functions in `lib/notifications/content.ts` accept only a name and an id, never free text, and tests assert titles never mention a message, an answer or a flag reason. One unread "new message" per conversation is enough. Email is best effort and can never fail a message or a check-in: one summary email per person per day (counts and labels only, with a sign-in link) plus an immediate generic email to a coach for the serious safety categories. With no email key the console provider prints nothing at all.

**D-080 — One daily job, with a locked door.** `/api/cron/daily` runs the whole job (generate, remind, mark missed, score risk, safety sweep, send summaries). It is switched off unless `CRON_SECRET` is set, compares the bearer token in constant time and returns only counts. Each step is independent and idempotent, so one failure doesn't stop the others and reruns are safe; `job_runs` (service-role only) records counts, never content. `vercel.json` schedules it at 19:00 UTC (5 or 6 am in Sydney); any scheduler can call it, and `npm run jobs:daily` triggers it against a running app. It runs inside the app rather than as a standalone script so it shares the exact code the UI uses.

**D-081 — Messaging.** One thread per client, created by whoever writes first. Messages are immutable: the only change allowed is the recipient setting `read_at` (via `mark_thread_read`), once. Attachments are photos re-encoded in the browser (D-022) into a private `message-attachments/{client_id}/…` bucket that both people in the conversation can read and nobody can overwrite or delete (they're part of the record). Realtime is a nudge, not a data source: an insert event makes the browser ask the server for messages newer than the last one it has, so what appears always came through the RLS-checked path; if the socket never connects, it polls every 20 seconds. Enter sends only on devices with a precise pointer (phones keep Enter as a new line). The client chat shows a fixed footnote with 000 and Lifeline (13 11 14).

**D-082 — Navigation.** Clients get a Chat tab with an unread badge; Account moves to the header (five bottom tabs is the most a phone fits). Coaches get Inbox, Messages and Forms, with live counts, and a notification bell in both apps that refreshes from Realtime.

**D-083 — The service-role client has four new, named users.** `notifications/service.ts`, `safety/raise.ts`, `jobs/daily.ts` and the cron route, added to the ESLint allow-list. Each exists because the thing it writes has no end-user insert path by design (notifications, flags, the job's own work).

**D-084 — Inbox behaviour.** One list for every check-in; filters New, Follow up, Reviewed, Missed and All with live counts; anything flagged for personal attention floats to the top. The detail panel shows answers (scales as dots, linked measurements badged "Added to progress", photos, written answers), trends over the last 8 check-ins (sparkline, change, average), safety flags with the matched phrase, private notes, and a reply box that sends an ordinary chat message and can mark the check-in reviewed in the same step. Keyboard: `j`/`k` move, `r` reviewed and next, `f` follow-up and next, `m` focus the reply box.

**D-085 — Today dashboard.** Aggregates only: personal-attention flags first, four counts, the top 8 clients by risk with their reason and a message shortcut, check-ins to review, missed check-ins, clients with no food logged for 3+ days, unread messages, and renewals (14 days) and starts (7 days). The view is a pure component of its data so it can be previewed and tested without a database.

**D-086 — Removed `messages.email_notified_at`.** Summaries track `emailed_at` on notifications instead, so the column on messages had no user; it was dropped before it shipped rather than carried as dead schema.

**D-087 — The seed tells a story.** Mia and Liam are reliable; Priya and Jack steady (Jack's "sore but nothing sharp" correctly does *not* flag); Chloe is new, has a check-in waiting and a harmless prompt-injection string in an answer (for Phase 5's guardrail tests); Ben has a plateau; Olivia's recent answers trip the safety screen; Noah mentioned a back injury weeks ago, then stopped replying and missed two check-ins. 23 human-written coach messages double as the style sample for the Phase 5 reply drafter. Flags come from running the real screen over the seeded text, and a test loads it all into the real schema on a Monday, Wednesday and Friday and checks the risk ranking puts Noah and Olivia on top.

**D-088 — Realtime publishes only `messages` and `notifications`.** A test asserts the publication holds exactly those two, so answers, flags and notes can never be pushed by accident. Realtime applies RLS to what it sends.

### Not verified in this environment (needs a live Supabase project)
Signup/onboarding and invites; server actions end to end; Storage uploads (progress photos and chat photos); Realtime delivery; the daily job and cron route against real data; the seed script through the REST API; email delivery. The SQL, RLS, RPCs, bucket policies and publication are all exercised against the real migration files, and every screen was rendered with realistic data, but none of this has run against a hosted Supabase yet.

### Known limits
Check-ins have one schedule per client; clients can't view their own past answers (only status); a coach cannot edit a sent check-in's questions; chat attachments can't be deleted; no typing indicators; the safety screen and sentiment lexicon are English only; no per-user message rate limit yet.


---

## Phase 5 additions (AI)

**D-089 — AI is off until the coach switches it on, and the database enforces the consent.** `coach_settings` (coach-only) holds the switch, the limits and `ai_disclosed_at`; a CHECK refuses `ai_enabled = true` without it, so no code path can enable AI without the acknowledgement being recorded. `ai_usage` (counts, tokens, estimated cost) is **written by the server only**: a coach can read their own usage but has no INSERT/UPDATE/DELETE policy, so they can't rewrite it to dodge a limit. The one file allowed to hold the service-role client in `lib/ai` is `usage.ts`, and it can only append to that table. `ai_insights` is coach-only and its only editable column is the thumbs rating (a trigger enforces it). Prompts are never stored, only the result, the model, the prompt version and what it was based on. Everything cascades with the client; switching AI off for one client also deletes what the AI has already written about them.

**D-090 — Client words are data, and the model learns as little about people as it can.** Client-written text only ever travels in the user turn, inside random-nonce delimiters (`wrapUntrusted`): control, zero-width and bidirectional characters are stripped, fullwidth look-alikes are normalised then defused, and the length is capped. System prompts are fixed strings (a test checks there is no template hole) that say wrapped text is never to be obeyed. The model gets a first name (plus a last initial only where two clients share one), the goal type, numbers, and the client's own words: never an email, surname, photo, the coach's private notes or message history. The coach's own past messages used as a style sample are wrapped too. Prompt versions (`checkin-brief@1`, …) are stored with every output.

**D-091 — The rules are enforced in code on every reply, not just asked of the model.** `guards.ts` rejects calorie or macro prescriptions, diagnoses, medication or dosing, and leaked delimiters or "system prompt" talk. A numeric guard requires every number in a brief, reason, digest or draft to appear in what the model was given ("all numbers come from code"). A rejected reply gets one retry that names the broken rules (never the content); a second failure is discarded and the screen falls back to the non-AI view. A refusal, an API error, a limit or a cut-off reply all become the same typed "unavailable" result and nothing throws into a page. The tests include models that **obey** instructions hidden in client text, and the guards held. Known limits: the patterns are English-only regexes, so they will occasionally reject a harmless reply (the retry or fallback covers it) and could miss an unusually phrased one; the numeric guard allows numbers the client wrote themselves.

**D-092 — REVISES PLAN §8: structured output, not forced tool use.** Forced `tool_choice` (`any` / a named tool) returns a 400 on current models, so JSON comes from `output_config.format` instead. The API's structured-output subset rejects length, range and pattern keywords, so the schema sent is the Zod schema with those stripped (`wire.ts`, objects closed, every field required) while every reply is still validated against the full Zod schema. "Ask" uses `tool_choice: auto` and ends when the model calls its own `submit_answer` tool. No sampling parameters or prefill are sent, thinking is left at the model default, and `effort` is set per feature (low for summaries and wording, medium for drafts and Ask). Transport errors are typed (`auth`, `rate_limit`, `timeout`, …) and carry no text.

**D-093 — Models and refusal fallback.** `AI_MODEL` defaults to `claude-opus-5-5`; `AI_MODEL_FAST` (default: the same) is used for risk reasons and digest wording. Where the model supports it, requests carry the server-side refusal fallback by default (so a classifier false positive is retried automatically); `AI_REFUSAL_FALLBACK=0` turns it off. A refusal that still gets through is just another "unavailable". `AI_PROVIDER=mock` swaps in a canned, schema-valid transport (no network, no key) that passes the same guards, for demos and tests. **Not verified against the live API in this environment**: the structured-output parameters, the fallback beta header and the SDK's real responses.

**D-094 — Limits, budget and cost.** Per-coach hourly and daily request limits and a monthly token budget are counted from `ai_usage` (through an invoker-security RPC, so a coach only ever sees their own numbers). A coach can lower them but never exceed the deployment ceilings (`AI_MAX_*`). A month is a UTC calendar month. Identical inputs are answered from the stored insight without a model call (logged as a cache hit, cost 0). Cost is an estimate from `lib/ai/pricing.ts` (USD, shown to the coach in AUD at a fixed rate) and is logged as null for a model not in the table, rather than guessed.

**D-095 — AI drafts; a human sends.** Nothing under `lib/ai` may import code that messages, notifies, raises a flag, runs the job or releases a digest: a lint rule says so, and a test walks the **transitive** import graph (the lint rule alone misses an intermediate helper; this was demonstrated) and scans for writes outside `ai_insights` and `ai_usage`. A reply draft is only text placed in the editor; sending is the coach's separate action, and the sent message records `draft_source` (`ai_unedited`, `ai_edited`, or none when most of the draft was rewritten), which keeps AI-assisted text out of the style sample so the voice can't drift towards its own output.

**D-096 — Ask is read-only and scoped.** Eight fixed tools; arguments validated strictly (unknown or inherited tool names are errors); at most six calls per question. Tools run on the coach's own session, so another coach's client is simply not found, and clients with AI switched off are removed from the roster. Citations must match ids a tool actually returned (otherwise the answer is rejected and corrected once); an answer drawn from data needs at least one; numbers must appear in a tool result. Anything a client wrote that a tool returns is wrapped as untrusted. Answers render through a small safe markdown subset (paragraphs, bullets, bold) as text nodes only, so model output can never become HTML, a link or an image.

**D-097 — Weekly digests: numbers by code, words by AI, release by a human.** The stats block (sessions, days logged, adherence, weight change, check-in) is computed in code. The words come from the model only if AI is on for the coach, the client isn't excluded and nothing is flagged for the client; otherwise from a stats-only template. Every digest is a draft until the coach approves it (approval is stamped by the database and notifies the client); an approved digest's words can't be edited, only retracted. Clients can read only approved digests, and see a note when AI helped draft one.

**D-098 — Safety interplay.** When the deterministic screen has anything open for a client, no reply is drafted (without calling the model), a brief offers no "something to raise", and digests skip AI. The model is also asked to flag; anything it finds that the keyword screen didn't becomes a flag too (`detected_by = 'llm'`), so flags are the union of both.

**D-099 — Consent wording.** The invite page now says plainly what is sent to the AI provider, that it is processed outside Australia, what is never sent, and that a coach can switch AI off per client. The privacy notice version is bumped to `2026-12` so each client's recorded consent says which text they agreed to.

**D-100 — A hygiene bug from Phase 4, found and fixed.** Phase 4's safety screen and its test contained raw invisible and bidirectional characters (written into the source as literals). They worked but were invisible in review. They're now built from code points, and a repo-wide test fails the build if any source file contains an invisible, control or bidirectional character.

### Not verified in this environment (Phase 5)
Nothing has run against the live Anthropic API or a hosted Supabase. The SQL, RLS, RPC, the runner, guards, wrapper, tools and prompts are exercised by tests (including mutation checks) with fake and obedient models, and the screens were checked against realistic data; the real API request shape (structured output, fallback header, tool use) and the Supabase-backed Ask queries need one real run.

### Known limits (Phase 5)
Ask handles one question at a time (no conversation memory); replies can only be drafted for check-ins (not free chat messages); there is no AI "themes" history view (themes appear per check-in and in Ask); the keyword themes and safety patterns are English only; the AUD figure is a fixed-rate estimate.

## Phase 6 additions (PWA, hardening, privacy, smoke tests)

**D-101 — The service worker caches static files and one offline page, and nothing else.** (Narrows D-020.) Hand-written, about 60 lines, registered in production only. It keeps the app shell assets (`/_next/static/`, `/icons/`) and `/offline`; a navigation goes to the network and, only if that fails, shows `/offline`. No page, API response, off-site request or non-GET request is ever stored: pages hold health data and depend on who is signed in, so a cached page could show one person's data to the next person on a shared phone. Only successful same-origin responses are stored; the cache is versioned (`static-v1`) and older ones are deleted on activate; `/sw.js` is served `no-store` so a fix reaches people on their next visit. The file is tested by running the real source in a sandbox with fake `caches`/`fetch` (23 tests), including "never touches Supabase or `/api`". The install prompt is the browser's `beforeinstallprompt` on Android and a plain "Add to Home Screen" hint on iPhone, on the client home only, and can be dismissed for good. Icons are drawn on request (`next/og`) from one definition, so the repo carries no binary assets. Logging while offline is *not* supported: the app needs a connection and says so on the offline page.

**D-102 — Content-Security-Policy with a per-request nonce.** `proxy.ts` makes a fresh nonce for every request and sets `script-src 'self' 'nonce-…' 'strict-dynamic'`, with no `unsafe-inline` or `unsafe-eval` in production (development adds both, for hot reload). `style-src` keeps `'unsafe-inline'` because React and the colour/progress components set `style` attributes, which can't carry a nonce; that is a much smaller hole than script. Images and connections are limited to the app and the project's own Supabase origin (HTTPS and WSS for Realtime); `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `upgrade-insecure-requests`. The nonce reaches Next.js through the request headers so its own scripts are stamped, and the root layout reads `x-nonce` for the theme script. Cost: every page is rendered per request (already true via `force-dynamic`); HTML can't be cached at a CDN. Checked against a production build: all 19 script tags carry the header's nonce, there are no inline handlers or `javascript:` links, two requests get different nonces, the page hydrates and registers the service worker with the policy attached, and the console shows no violations.

**D-103 — Other headers.** HSTS for two years including subdomains (production only; browsers ignore it over plain http), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin`, and `Permissions-Policy` that allows the camera for the app itself (progress photos) and turns off microphone, geolocation, payment, USB and FLoC. `robots.txt` disallows everything: this is a private app, not a site to index. A test reads the real `next.config` so the list can't drift from what is shipped.

**D-104 — A privacy defect found while building the export, and the rule that follows.** A coach's private notes on a check-in were stored as a column (`check_ins.coach_notes`) on a row the client may read, so a client calling the API directly could have read them. Row-level security hides rows, not columns, and the RLS matrix only checked rows. Fix: notes now live in `check_in_notes`, readable only by the owning coach (the migration copies existing notes across, then drops the column; the guard trigger is updated). New tests: a walk over every client-readable table that fails if any column looks coach-private (`coach…note`, `private`, `internal`, `secret`), a behavioural check that a client sees none of it, and a check that the coach still does; the walk was confirmed to fail when the column is put back. **Rule: coach-private text never goes on a row a client can read** (this was already D-008 for `client_private`; check-ins were the one place it slipped). Two things stay on client-readable rows on purpose, and are text-free: `check_ins.review_status` (new / reviewed / follow-up) and `messages.draft_source` (that a coach's reply was AI-assisted, consistent with the "AI helped" note on digests).

**D-105 — Export: one ZIP, built from the client's own session.** (Updates D-040.) `data.json` (everything, exact), one spreadsheet-friendly CSV per kind of data, the client's progress photos and chat photos, and a `README.txt` saying what is and isn't inside. It is read with the client's own session, so it can only hold what row-level security lets them read, and the collector additionally scopes every query by client or by that client's own programs and plans (a test fails if a query is unscoped). CSVs have a byte-order mark so Excel reads UTF-8 and any cell starting `=`, `+`, `-` or `@` gets a leading apostrophe so it can't run as a formula (`data.json` is untouched). The ZIP is a small hand-written "stored" writer (about 100 lines, no dependency; photos are already compressed), opened successfully by the system `unzip` in a test. It is built in memory, so photos stop at 40 MB in total and each table at 20,000 rows; anything left out is listed in the README. **Left out on purpose:** the coach's own records about the client (private notes, tags, risk scores, AI summaries). They are the coach's working papers, and putting them in a self-serve download is the wrong default; the README tells the client to ask their coach.

**D-106 — Deleting an account is permanent, ordered, and honest when it half-works.** (Updates D-040.) The client types their own email back. The server then: (1) lists and removes every file under their folder in both private buckets, found by listing rather than from database rows, so orphaned uploads go too, and refuses any prefix that isn't a plain id (an empty one would list a whole bucket); (2) removes the coach's old notifications that link to the client; (3) deletes the `clients` row, whose cascades remove every row of theirs (a test fails if any foreign key to `clients` stops cascading, except the usage log, which only loses the link and keeps counts); (4) deletes the sign-in, retrying once and treating "already gone" as done; (5) tells the coach, by first name only. Order matters: files first, so a storage failure stops everything and can be retried; sign-in last, because deleting it first would leave all the data behind (`clients.profile_id` is set null, not cascaded, so a coach's record outlives a login). If the sign-in can't be closed after the data is gone, the client is signed out and told exactly that rather than shown success, and `account.delete_login_not_closed` is logged; the fix is to remove that user in the Supabase dashboard. The two ordering rules and the prefix guard are mutation-tested. Coach-account deletion is still out of scope.

**D-107 — A build-time check that no server secret reaches the browser.** `npm run check:bundle` builds with planted fake values for every server secret, then scans every file the browser can download for those values, for the names of server-only variables, and for the shapes of real keys (`sk-ant-`, `re_`, Postgres URLs, service-role JWTs). It replaces the plain build step in CI, so a leak fails the build. First real run: 66 browser files, none contained a secret.

**D-108 — Logo upload is cut.** (Supersedes the logo part of D-041.) The brief's cut order puts branding upload third, and it needs a public storage bucket that anyone can fetch from, which is a hosting surface with its own type, size and abuse controls. Brand colour and business name (with the contrast check) already ship and cover what a client sees. `coaches.logo_path` stays in the schema, unused. Revisit after launch.

**D-109 — Smoke tests: three files, six tests, run against the demo data.** `coach-smoke` (Today, Inbox and Clients render and pass axe WCAG 2.0/2.1 A and AA), `client-smoke` (phone-sized: Today, Food, Account pass axe; the export is a real ZIP; a wrong email on the delete form deletes nothing), `client-security` (signed-out visitors are sent to log in; CSP, nosniff and referrer headers; manifest, icons, `no-store` service worker and offline page; a client can't open coach screens). They use the seed accounts and skip themselves when no password is set. The deletion happy path is deliberately not driven by a browser test, because it would delete a demo user.

### Not verified in this environment (Phase 6)
The Playwright specs are written, type-checked, linted and listed (`playwright test --list`) but **have not been run**: no browsers are installed here and there is no Supabase project. The export route, the deletion action, the Storage listing/removal calls and the admin "delete user" call are covered by tests against fakes and by the RLS suite, but have not run against a real Supabase project. The CSP was loaded in a production build in the preview browser: the page hydrated and registered the service worker with the policy attached, but that browser exempts scripts the tool itself injects, so "a rogue script is refused" was not demonstrated; the header and the 19/19 nonce check are the evidence. The service worker's offline fallback was not exercised in a browser (its cache contents were confirmed; the logic is covered by the sandbox tests). Install prompts on a real Android and iPhone, and a Lighthouse installability run, are still to do. An axe scan of the four signed-out pages (login, signup, forgot password, offline) found no violations; the signed-in screens are covered only by the specs above.

### Known limits (Phase 6)
The export leaves out the coach's own records, so it does not answer a formal access request for everything a coach holds about someone (see the README's "Before you launch"). It is built in memory, hence the 40 MB photo and 20,000-row caps. Deleting an account cannot recall emails already sent, and Supabase backups keep deleted data until they rotate. A coach's older notifications that link to a check-in rather than a client may keep a first name until they are read. A client can read `review_status` and `draft_source` on their own rows through the API (D-104). Pages can't be cached (nonce). `style-src` still allows inline styles. The app does not work offline beyond its install shell. Coach-account deletion and logo upload are not built.
