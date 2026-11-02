# PLAN — Coaching platform MVP

> Working name: **FitnessApp** (configurable via `NEXT_PUBLIC_APP_NAME`).
> Status: **Phases 0-6 complete, plus the Part 1 fixes from the first hands-on review (D-110 to D-120).** The logo upload cut in Phase 6 was built after all (D-112). What remains is running it against a real Supabase project (see README, "Before you launch"). Part 2 (Progress Hub, honest check-ins) is not started.
> Every non-obvious choice is logged in [DECISIONS.md](DECISIONS.md) (IDs like `D-012` are referenced below).

---

## 0. TL;DR

- One Next.js 16 app (App Router, TypeScript, Tailwind 4, shadcn/ui) on Supabase (Postgres + Auth + Storage + Realtime).
  Two shells: a desktop-first **coach** shell (`/coach/*`) and a mobile-first PWA **client** shell (`/client/*`).
- **RLS is the security boundary.** Every table has RLS on, policies follow six reusable patterns (§5), and a
  table-driven test suite runs against an in-process Postgres (PGlite) with a Supabase auth shim, so it runs on
  `npm test` with zero infrastructure (D-005).
- **AI is optional and sandboxed.** Rules compute, the LLM explains. All nutrition maths is deterministic. All
  client text is untrusted data. AI code cannot import anything that sends a message (enforced by lint + test).
  The app works fully with `ANTHROPIC_API_KEY` unset.
- **Food database is TBC.** `FoodProvider` + `FoodProviderRegistry` with Custom, Placeholder (~40 AU foods + a few
  supplements, `source="placeholder"`, `verified=false`) and an External stub that throws `NotConfiguredError`.
- 6 phases, ~16–17 working days of effort. Cut order if tight: **f (themes) → d (weekly digest) → branding upload
  → habits.** Never cut RLS, the check-in inbox, or AI guardrails.

### What I need from you (none of it blocks starting Phase 1)

| Need | When | Why / fallback |
|---|---|---|
| A **hosted Supabase project** (free tier, region `ap-southeast-2` Sydney): URL, anon key, service-role key, direct DB connection string | Before I can run the app or Playwright (end of Phase 1) | There is no Docker on this machine, so `supabase start` is unavailable. Without creds I can still write, typecheck, unit-test and RLS-test everything, but e2e tests will be written and **reported as unrun**. Alternative: install Docker Desktop and I'll use the Supabase CLI. |
| `ANTHROPIC_API_KEY` (+ choose `AI_MODEL`) | Phase 5 live verification | Mock AI mode (D-036) covers dev, demo and tests meanwhile. |
| `RESEND_API_KEY` | Optional | Falls back to a console email provider; invite links are always shown to the coach to copy. |

---

## 1. Environment and stack check

### This machine (checked 2026-11-01)

| Item | Found | Consequence |
|---|---|---|
| Node / npm | v24.8.0 / 11.6.0 | Fine for Next 16. **npm** is the package manager (no pnpm installed) (D-001). |
| Docker | not installed | No local Supabase stack. Hosted Supabase for running the app; PGlite for RLS tests (D-004, D-005). |
| Supabase CLI | not installed | Own tiny migration runner (`scripts/db-migrate.ts`) over `pg`. Plain SQL migrations stay CLI-compatible. |
| Postgres | 16.15 (Homebrew, running) | Optional second target for the RLS suite via `RLS_TEST_DATABASE_URL`. |
| git | 2.51, folder is **not** a repo | `git init` at scaffold; one commit per phase. |
| Folder | empty | Greenfield. |

### Dependency versions (verified against npm today; will be pinned exactly by the lockfile)

| Package | Version | Package | Version |
|---|---|---|---|
| next | 16.4.3 | @supabase/supabase-js | 2.118.0 |
| react | 19.3.1 | @supabase/ssr | 0.12.7 |
| tailwindcss | 4.3.3 | @anthropic-ai/sdk | 1.3.0 |
| shadcn (CLI) | 4.23.0 | zod | 4.6.7 |
| recharts | 3.10.1 | vitest | 5.0.5 |
| date-fns | 4.4.0 | @playwright/test | 1.64.1 |
| react-hook-form | 7.91.0 | resend | 6.37.0 |
| @electric-sql/pglite | 0.5.14 | pg | 8.23.1 |

**Stack verdict:** the stack as specified is right. Deviations, all logged: no Serwist (hand-written service
worker, D-020), PGlite for RLS tests (D-005), npm (D-001). Several of these majors are newer than my training data,
so at scaffold I will read the installed packages' docs/changelogs rather than rely on memory (e.g. Next 16's
middleware → `proxy.ts` rename, async request APIs, no `next lint`).

---

## 2. Architecture

```
 Browser (PWA)                       Next.js server (RSC / actions / route handlers)            Supabase (Sydney)
┌──────────────────┐   cookies    ┌──────────────────────────────────────────────────┐     ┌──────────────────┐
│ Client shell     │ ───────────► │ proxy.ts: refresh session, role redirect         │     │ Postgres + RLS   │
│ Coach shell      │              │ Server Actions / route handlers                  │ ──► │ Auth (JWT)       │
│ Realtime (msgs,  │ ◄─ websocket ─────────────────────────────────────────────────────── │ Storage (private)│
│ notifications)   │              │  lib/db/*   → user-scoped Supabase client (RLS)  │     │ Realtime (RLS)   │
└──────────────────┘              │  lib/ai/*   → Anthropic API (server only)        │     └──────────────────┘
                                  │  lib/admin  → service-role client (4 named uses) │
                                  │  /api/cron/* → daily job (CRON_SECRET)           │
                                  └──────────────────────────────────────────────────┘
```

**Rules that shape everything**

1. **User-scoped Supabase client by default**, so RLS always applies. The service-role client lives in one module
   (`lib/supabase/admin.ts`, `import "server-only"`) and is used in exactly four places: invite acceptance, the
   cron job, account deletion, seed script. Cron loops per coach and every query filters by `coach_id`.
2. **Secrets never reach the client.** Env is validated with Zod in `lib/env.ts` (server and public schemas kept
   separate). A build-check script greps the client bundle for secret names/values.
3. **Deterministic maths in plain TS modules** (`lib/nutrition`, `lib/training`, `lib/progress`, `lib/risk`) with
   Vitest tests. UI and AI call them; they never call UI or AI.
4. **Server Actions** are wrapped by `safeAction(schema, handler)`: Zod-parse input → resolve session/role →
   run → return `{ ok: true, data } | { ok: false, error }`. Errors shown to users are generic; details stay out of
   logs if they could contain client data.
5. **Everything has loading, empty and error states**: each route segment ships `loading.tsx` and `error.tsx`;
   lists use a shared `<EmptyState>`. This is part of every phase's definition of done.

---

## 3. Folder structure

```
FitnessApp/
├─ PLAN.md  DECISIONS.md  README.md  .env.example
├─ package.json  tsconfig.json  next.config.ts  eslint.config.mjs  vitest.config.ts  playwright.config.ts
├─ proxy.ts                         # session refresh + role redirects (Next 16 name; verify at scaffold)
├─ supabase/
│  ├─ migrations/                   # plain SQL, one file per domain, RLS in the same file as the table
│  └─ config.toml                   # only so Supabase CLI users aren't surprised
├─ public/                          # sw.js, offline.html, icons
├─ scripts/                         # db-migrate.ts, gen-db-types.ts, seed/*, jobs.ts, check-bundle.ts
├─ e2e/                             # Playwright smoke tests
├─ tests/
│  └─ rls/                          # PGlite harness, auth shim, fixtures, table matrix, special cases
├─ .github/workflows/ci.yml         # lint + typecheck + unit + RLS
└─ src/
   ├─ app/
   │  ├─ (public)/                  # landing, privacy, offline
   │  ├─ (auth)/                    # login, signup (coach), forgot/reset, invite/[token]
   │  ├─ (coach)/coach/             # today, clients/[id], inbox, messages, programs, exercises,
   │  │                             # nutrition (foods|recipes|plans), check-in-forms, ask, settings
   │  ├─ (client)/client/           # today, train, food, progress, habits, check-in/[id], messages, account
   │  ├─ api/cron/daily/route.ts    # secured by CRON_SECRET
   │  ├─ api/ai/*                   # thin route handlers that call lib/ai runners (streaming for Ask)
   │  └─ manifest.ts  layout.tsx  globals.css
   ├─ components/
   │  ├─ ui/                        # shadcn
   │  └─ coach|client|shared/       # feature components (EmptyState, AiBadge, FoodDbBanner, Charts…)
   ├─ lib/
   │  ├─ env.ts  logger.ts  config.ts
   │  ├─ supabase/                  # server.ts  browser.ts  admin.ts  proxy.ts
   │  ├─ auth/                      # session, role guards, invite tokens
   │  ├─ actions/                   # safe-action.ts + feature actions
   │  ├─ db/                        # types.ts (generated), query modules per domain
   │  ├─ validation/                # shared Zod schemas (enums derived from generated DB constants)
   │  ├─ format/                    # au.ts: DD/MM/YYYY, kg/cm/g/mL, AUD, Australia/Sydney helpers
   │  ├─ training/                  # pr.ts  e1rm.ts  clone-program.ts  last-session.ts
   │  ├─ nutrition/                 # scale  totals  adherence  energy-check  outliers  day-type  config
   │  │  └─ providers/              # types  errors  custom  placeholder(+data)  external  registry
   │  ├─ progress/                  # moving-average  trends  measurements
   │  ├─ habits/                    # streak.ts
   │  ├─ checkins/                  # scheduling.ts  linked-metrics.ts  status.ts
   │  ├─ risk/                      # config.ts  signals.ts  score.ts  explain-fallback.ts
   │  ├─ messaging/                 # send.ts (the ONLY place a message is created)  unread.ts
   │  ├─ notifications/             # service.ts  providers/{resend,console}.ts  templates.ts
   │  ├─ ai/
   │  │  ├─ client.ts runner.ts pricing.ts rate-limit.ts cache.ts untrusted.ts mock.ts
   │  │  ├─ prompts/                # versioned: checkin-summary.v1.ts … _shared.ts
   │  │  ├─ schemas/                # Zod output schemas per kind
   │  │  ├─ guardrails/             # safety-screen.ts  numeric-guard.ts  citation-guard.ts
   │  │  ├─ context/                # builders that assemble coach-scoped, minimised inputs
   │  │  └─ tools/                  # fixed read-only query tools for "Ask your data"
   │  ├─ jobs/                      # daily.ts and its steps
   │  ├─ export/                    # client data export (JSON + CSV zip)
   │  └─ data/exercises.ts          # ~100 seeded exercises
   └─ test/                         # shared test utilities (fixtures, fake clock, fake LLM)
```

Unit tests are co-located (`foo.test.ts`). Suites: `unit`, `rls`, `e2e`.

---

## 4. Data model

Conventions: `uuid` PKs (`gen_random_uuid()`), `timestamptz` timestamps, `created_at`/`updated_at` via trigger,
metric units only (`*_kg`, `*_cm`, `*_g`, `*_ml`), log dates are `date` in the **client's** timezone, native
Postgres enums (types and Zod enums generated from them, D-006). ~45 tables:

| Domain | Tables |
|---|---|
| Identity and tenancy | `profiles`, `coaches`, `clients`, `client_private`, `invites` |
| Training | `exercises`, `programs`, `program_weeks`, `program_days`, `program_exercises`, `workout_sessions`, `workout_sets`, `personal_records` |
| Nutrition | `foods`, `recipes`, `recipe_items`, `meal_plans`, `meal_plan_days`, `meal_plan_meals`, `meal_plan_items`, `nutrition_targets`, `daily_logs`, `food_log_entries`, `favourite_foods`, `saved_meals`, `saved_meal_items` |
| Progress and habits | `body_metrics`, `progress_photos`, `habits`, `habit_logs` |
| Check-ins | `check_in_forms`, `check_in_questions`, `check_in_schedules`, `check_ins`, `check_in_answers`, `check_in_themes`, `attention_flags` |
| Messaging, notifications | `threads`, `messages`, `notifications` |
| AI and risk | `ai_insights`, `ai_usage`, `risk_scores`, `weekly_digests` |
| Ops | `job_runs` |

### Key shapes

- **`profiles`** (`id` = `auth.users.id`, `role` coach|client, `full_name`, `email`, `timezone` default
  `Australia/Sydney`, `email_notifications`, `privacy_notice_version`, `consented_at`). Created **only** by the
  server (D-007). `role` is immutable to users.
- **`coaches`** (`id` = profile id, `business_name`, `brand_colour`, `logo_path`, `ai_enabled`, `ai_*_limit` columns).
- **`clients`** (`id`, `coach_id`, `profile_id` null until invite accepted, `full_name`, `email`, `status`
  active|paused|archived, `goal_text`, `goal_type` lose|gain|maintain|performance, `start_date`, `height_cm`).
  **`client_private`** (coach-only: `notes`, `tags[]`, `renewal_date`, `ai_excluded`) (D-008).
- **`invites`**: `token_hash` (sha256; raw token only ever in the link), `expires_at`, `accepted_at`. Coach-only RLS;
  acceptance runs server-side with the admin client.
- **Training tree**: `programs` (`coach_id`, `client_id` null, `is_template`, `start_date`, `schedule_weekdays`,
  `status`; partial unique index = one active program per client) → `program_weeks` → `program_days` →
  `program_exercises` (`sets`, `reps` text like "8-10", `target_load_kg`, `target_rpe`, `rest_seconds`, `notes`,
  `superset_group`). Assigning **clones** the template (D-011). Saved atomically by a `save_program_tree(jsonb)` RPC
  that upserts/diffs by client-generated UUIDs (D-012).
- **Logging**: `workout_sessions` → `workout_sets` (`reps`, `weight_kg`, `rpe`, `is_warmup`, `program_exercise_id`
  `ON DELETE SET NULL`); `personal_records` (`exercise_id`, `type` max_weight|est_1rm|max_reps, `value`, `set_id`).
- **Foods** (per spec): `foods` (`name`, `brand`, `barcode`, `serving_size`, `serving_unit` g|mL|piece,
  `kcal`, `protein_g`, `carbs_g`, `fat_g`, `fibre_g`, `sugar_g`, `sodium_mg`, `source`, `verified`, `created_by`,
  `owner_coach_id`). Nutrient values are **per serving**. Placeholder foods live **in code**, not the table (D-013).
- **`food_log_entries`**: references a food by `(provider, provider_food_id)` or `food_id`, **plus a nutrient
  snapshot** so edits to foods never rewrite history (D-014). Also: `meal` (breakfast|lunch|dinner|snacks),
  `quantity` + `unit`, `is_quick_add`, `flagged`, `flag_reason`, `coach_edited`, `original_values jsonb` (audit of
  coach corrections).
- **`nutrition_targets`**: `client_id`, `day_type` training|rest, `kcal`, `protein_g`, `carbs_g`, `fat_g`,
  `fibre_g`, `water_ml`, `effective_from`. **`daily_logs`**: `client_id`, `log_date`, `day_type_override`, `water_ml`.
- **Check-ins**: `check_in_forms` → `check_in_questions` (`type` scale|number|text|yes_no|photo, `config jsonb`
  incl. `linked_metric`); `check_in_schedules` (`weekday`, `form_id`, `active`); `check_ins` (`due_on`,
  `state` pending|submitted|missed, `review_status` new|reviewed|needs_follow_up, `form_snapshot jsonb`);
  `check_in_answers` (typed value columns + `photo_id`); `check_in_themes` (`theme`, `sentiment`);
  `attention_flags` (`category` injury|disordered_eating|self_harm|other, `detected_by` rules|llm, `status`).
- **Messaging**: one `threads` row per coach/client pair; `messages` (`sender_id`, `body`, `attachment_path`,
  `draft_source` null|ai_edited|ai_unedited, `read_at`). Read receipts via a narrow `mark_thread_read` RPC.
- **AI**: `ai_insights` (`coach_id`, `client_id`, `kind`, `subject_type/id`, `output jsonb`, `model`,
  `prompt_version`, `input_hash`, `source_refs jsonb`, `status`, `feedback` -1/0/1, `created_at`); `ai_usage`
  (`kind`, `model`, input/output/cache tokens, `cost_micros_usd`, `latency_ms`, `status`, `cache_hit`);
  `risk_scores` (`score`, `level`, `signals jsonb`, `reason`, `config_version`, unique per client per day);
  `weekly_digests` (`week_start`, `content jsonb`, `status` draft|approved|released).
  **Raw prompts are not stored** — only hash + source refs (D-030).

---

## 5. RLS design

### 5.1 Helpers (schema `app`, not exposed through the API; `SECURITY DEFINER`, `STABLE`, `SET search_path = ''`)

`app.my_role()`, `app.my_client_id()`, `app.coach_owns_client(uuid)`, `app.is_client_self(uuid)`.
Policies call them as `(select app.fn(...))` so Postgres caches the result per statement (initplan).
Every `client_id` / `coach_id` column is indexed.

### 5.2 Policy patterns (every table is assigned exactly one)

| Class | Meaning | Policy shape | Tables |
|---|---|---|---|
| **P1** client-owned, coach-readable | Client reads/writes own rows; their coach reads | `is_client_self(client_id) OR coach_owns_client(client_id)` for SELECT; writes require `is_client_self` | `workout_sessions`, `workout_sets`, `personal_records`, `body_metrics`, `progress_photos`, `habit_logs`, `check_in_answers`, `favourite_foods`, `saved_meals(+items)`, `daily_logs` |
| **P1w** as P1, coach may also write | Coach can edit/flag/review | P1 + coach UPDATE (column limits by trigger) | `food_log_entries`, `check_ins`, `habits` |
| **P2** coach-owned, client-readable when assigned | Coach RW own; client R only rows assigned to them | `coach_id = uid` / `client_id = my_client_id` | `programs` (+ children via visible-parent EXISTS), `meal_plans` (+ children), `nutrition_targets`, `check_in_schedules`, `check_in_forms`/`questions` (via assigned schedule or open check-in) |
| **P3** coach-only | Client has no access at all | `coach_id = uid` | `client_private`, `invites`, `ai_insights`, `ai_usage`, `risk_scores`, `attention_flags`, `check_in_themes` |
| **P4** participants | Both ends of a thread | `exists visible thread` | `threads`, `messages` |
| **P5** recipient only | | `recipient_id = uid` | `notifications` |
| **P6** service only | RLS on, **no** policies | | `job_runs` |
| **P7** reference | Read-only to any authed user | | global `exercises` (owner null); coach-created rows follow P2-style ownership |

Special cases: `profiles` (self, a coach's clients, a client's coach); `clients` (coach RW; client SELECT own,
no UPDATE); `coaches` (self RW; client reads their coach's brand fields); `weekly_digests` (coach RW; client
SELECT **only `status = 'released'`**); `foods` (coach's network; client sees own + coach's + verified);
`exercises` (global + own coach's).

### 5.3 Column-level rules

RLS can't restrict columns, so triggers do it (D-010): ownership columns (`coach_id`, `client_id`, `profile_id`,
`role`) are immutable for non-service roles; role-specific limits on `check_ins` (client may only submit; coach
may only change `review_status`/notes), `food_log_entries` (client edits values; coach edits, flags, and the original
values are preserved), `messages` (immutable except `read_at` via RPC), `profiles` (role immutable).

### 5.4 Storage and realtime

- Buckets: `progress-photos` and `message-attachments` (**private**; path `{client_id}/{uuid}.jpg`; policies resolve
  the first path segment with `storage.foldername(name)` → `is_client_self` OR `coach_owns_client`), `branding`
  (public read, write only to own `{coach_id}/` folder). Files served via short-lived signed URLs from the
  user-scoped client (so storage RLS applies).
- Realtime publication includes `messages` and `notifications` only; Realtime honours RLS.

### 5.5 Role escalation and signup (D-007)

No trigger trusts `user_metadata`. Profiles (and therefore roles) are created only by server code with the admin
client: coach signup action, invite acceptance. An `auth.users` row without a profile has no access to anything
(every policy requires a profile role). README recommends disabling open signups in the Supabase dashboard; the
design is safe either way.

### 5.6 RLS test plan (`tests/rls`)

Harness: PGlite + Supabase shim (`auth.uid()`, `auth.jwt()`, roles `anon`/`authenticated`/`service_role`,
`storage.objects` + `storage.foldername()`, `supabase_realtime` publication). It applies the **real migration
files**, then impersonates users with `SET LOCAL ROLE authenticated` + `request.jwt.claims`. Optional
`RLS_TEST_DATABASE_URL` runs the same suite against real Postgres or a Supabase DB.

Fixtures: coach A (clients A1, A2), coach B (client B1), an unlinked auth user, and `anon`.

1. **Generic matrix** (one row per table in `tests/rls/matrix.ts`, with its class and a fixture row for A1):
   A1 sees own and not A2/B1; coach A sees A1+A2 not B1; coach B the reverse; anon sees nothing; A1 cannot insert
   with A2's `client_id`, cannot update/delete A2's rows; coach cannot write rows into B's clients.
2. **Meta tests** (fail the build if the matrix is incomplete): every `public` table has `relrowsecurity`;
   every table is registered in the matrix; no policy is `USING (true)` outside the reference allowlist; every
   `SECURITY DEFINER` function sets `search_path` and is on an allowlist.
3. **Targeted cases**: role escalation attempts; client cannot read `client_private`, `invites`, `ai_*`,
   `risk_scores`, `attention_flags`; draft digests invisible to the client; check-in column limits; message
   thread isolation and `mark_thread_read` only affects the caller's side; unlinked user sees nothing;
   storage path policies; program-tree children inherit parent visibility; foods visibility rules.
4. Matrix grows each phase; the suite is green at every phase boundary.

---

## 6. Auth, roles and invites

- Email + password via Supabase Auth, plus password reset. `proxy.ts` refreshes the session and redirects by role:
  coach → `/coach`, client → `/client`; wrong-area access redirects (and RLS would deny anyway).
- **Coach signup** (`/signup`): server action → admin `createUser` → insert `profiles` + `coaches` → sign in.
- **Invite**: coach enters name + email (+ goal, start date, tags) → `clients` row + `invites` row → email via the
  notification service (or the link is shown to copy). Link `/invite/[token]`: server validates hash/expiry, shows
  the coach's branding, privacy notice and AI-use notice, client sets a password → admin `createUser` (email
  confirmed — the token proved delivery) → profile (`role=client`, `consented_at`) → `clients.profile_id` set →
  signed in. Single-use; resend/revoke from the client page.
- Client account deletion and export are in Phase 6 (§7).

---

## 7. Phases, deliverables and definition of done

**Per-phase definition of done:** lint + typecheck + tests green; RLS matrix extended for any new table; every new
screen has loading/empty/error states, labels, focus states and dark-mode check; seed extended; one commit;
5-line summary to you (works / cut / next).

### Phase 1 — Foundations (size M, ~2.5 days)
Scaffold (Next 16, Tailwind 4, shadcn, ESLint incl. a11y + `no-console`, Vitest, Playwright config, CI workflow,
`git init`); `lib/env.ts`, logger, AU format helpers; Supabase clients; migration runner; migrations `0001`
(helpers, identity, invites) with RLS; PGlite harness + matrix v1 + meta tests; type generation; auth pages;
coach signup; client invite + accept flow; role-redirecting proxy; coach shell (sidebar, ⌘K palette) and client shell
(bottom tabs, brand CSS variables); client list / detail skeleton (status, notes, tags, goal, start date);
theme (light/dark); seed v1 (coach + 8 clients, no history yet); `.env.example`.
*Cuts if tight:* ⌘K palette.

### Phase 2 — Training (size L, ~2.5 days)
Migration `0002`; ~100-exercise seed + custom exercises; program builder (weeks > days > exercises; reorder with
buttons + keyboard; atomic save RPC); templates, duplicate, assign (clone) with start date and weekday schedule;
client "Today's workout" and logging (sets/reps/kg/RPE, **last session's numbers shown inline**, notes, rest timer,
local draft survives a refresh/poor signal); PR detection (`lib/training/pr.ts`) with celebration + coach visibility;
RLS matrix extended; seed: assigned program + 6 weeks of sessions.
*Cuts if tight:* drag-and-drop (never planned for v1), rest timer.

### Phase 3 — Nutrition, progress, habits (size L, ~3 days)
Migrations `0003`, `0004`. Providers (§9) and registry with TBC markers; deterministic helpers with tests;
coach: targets (training/rest), custom foods and recipes, verify toggle, meal plans (days > meals > items, clone to
client), client food-log review/edit/flag, weekly adherence + macro-split chart; client: diary
(breakfast/lunch/dinner/snacks), search, quick-add, recents, favourites, saved meals, copy yesterday, remaining
macros ring/bars, water; barcode entry point behind flag; "Food database: TBC" banner. Progress: bodyweight,
measurements, photos (EXIF-stripped in browser, private bucket, side-by-side compare), 7-day moving-average chart.
Habits: definitions, daily logging, streaks.
*Cuts if tight:* habits (last in cut order), saved meals, recipes UI polish.

### Phase 4 — Check-ins, inbox, messaging, notifications, dashboard (size L, ~3 days)
Migration `0005`. Form builder; weekly schedule; daily job generates check-ins and reminders, marks missed;
client check-in flow (one question per screen, autosave, **< 5 min**, linked weight writes to `body_metrics`);
**unified inbox** (answers, trends, photos, linked metrics, reply box, status new/reviewed/needs-follow-up, filters,
keyboard shortcuts); realtime messaging with image attachments and unread counts; notifications (in-app + email
interface with Resend and console providers); deterministic **safety screen** (works without AI);
**risk engine (rules only)** with unit tests and `lib/risk/config.ts`; Today dashboard (needs-attention ranked by
risk with a deterministic reason, new and missed check-ins, missed logs, renewals and start dates, quick actions).
*Cuts if tight:* message-attachment polish, inbox shortcuts. **Not cuttable:** the inbox.

### Phase 5 — AI (size L, ~3 days)
Migration `0006`. Runner (rate limit, budget, cache, fallback, usage log), untrusted-data wrapper, prompt files,
Zod output schemas, guardrails, mock mode. Features in order: **(a)** check-in brief, **(b)** LLM "why" sentence for
risk, **(c)** reply drafter with style sample, **(e)** Ask your data, **(d)** weekly digest, **(f)** themes.
"AI-generated" label and 👍/👎 on every output. Prompt-injection and guardrail test suites. Optional live eval script.
*Cuts if tight:* **f**, then **d**.

### Phase 6 — Polish, PWA, privacy, smoke tests, README (size M, ~2 days)
Manifest, icons, service worker, offline page, install prompt; branding upload (logo + colour, contrast-safe);
client data export and account deletion; security headers/CSP; bundle secret check; a11y pass (axe in smoke tests);
3 Playwright smoke tests; seed finalised (6 weeks, varied, 2 slipping clients, an injury mention, a prompt-injection
string); README (setup < 10 min, TBC section); billing placeholder page.

---

## 8. AI design

**Pipeline** (`lib/ai/runner.ts`), identical for every feature:

```
check coach.ai_enabled + client not excluded
  → rate limit (per coach, counted from ai_usage) → token budget
  → build minimised, coach-scoped context (lib/ai/context/*)  — first names only, no email/DOB
  → input_hash → cache hit? return stored ai_insights row (logged as cache_hit)
  → call model with forced tool-use so output is JSON → Zod-validate → on failure retry once with the error
  → guardrails on output (numeric guard, citation guard, safety)
  → store ai_insights (model, prompt_version, input_hash, source_refs) + ai_usage (tokens, cost)
  → any failure at any step ⇒ deterministic fallback; UI never blocks
```

| Feature | Trigger | Output (Zod) | Fallback without AI |
|---|---|---|---|
| a Check-in brief | on submit (after response) or on opening the inbox item | `wins[]`, `struggles[]`, `flags[]`, `talking_point`, 3–5 bullets total | Deterministic "data snapshot" panel (always shown anyway) |
| b Risk triage | daily job; rules score first | `reason` (one sentence) from the top rule signals | Template sentence built from signal names |
| c Reply drafter | coach clicks "Draft reply" | `draft`, or `declined_reason` when a human-attention flag exists | Button hidden/disabled with explanation |
| d Weekly digest | daily job on Mondays → **draft** | `headline`, `wins[]`, `focus[]`; stats block is deterministic | Stats-only digest, still needs coach approval |
| e Ask your data | coach chat | `answer_markdown`, `citations[]` | "AI unavailable" + shortcut filters |
| f Themes | on submit | `themes[]` from a fixed taxonomy (sleep, stress, injury, motivation, travel, hunger) + sentiment | Keyword matcher (also feeds the risk sentiment signal) |

**Guardrails (mandatory)**

1. **Untrusted data.** All client-authored text is passed only via `wrapUntrusted()` (random-nonce delimiters;
   delimiter look-alikes in the text are neutralised), never inside system prompts, and the shared system preamble
   says it is data only and never to be obeyed.
2. **Safety first, without AI.** A deterministic screen (`guardrails/safety-screen.ts`) runs on every
   check-in/message regardless of AI settings and raises `attention_flags` (injury, disordered eating, self-harm).
   When a flag is open for the subject: no advice is generated, the drafter declines, and the coach sees a red
   "Needs human attention" banner. The model is also asked to flag; flags are the union.
3. **No medical advice, no macro maths.** Output schemas contain no free numeric nutrition fields; a numeric guard
   rejects outputs that prescribe calories/macros or give diagnoses; all numbers shown come from code.
4. **AI never sends.** `lib/ai/**` is barred by lint (`no-restricted-imports`) and a test from importing
   `lib/messaging/send` or any writer to client-facing tables. Drafts are inserted into the editor client-side;
   sending is a separate human action. `messages.draft_source` records provenance.
5. **Ask is read-only and scoped.** Fixed tool list (`listClients`, `getClientOverview`, `getMissedCheckIns`,
   `getWeightTrend`, `getAdherence`, `getRiskRanking`, `searchThemes`, `getRecentCheckIns`). Tools run on the
   **coach's user-scoped client**, so a jailbroken model still cannot cross tenants. Citations are validated against
   what the tools actually returned; invented citations are rejected. Max 6 tool calls per question.
6. **Limits.** Per-coach hourly/daily request limits and monthly token budget (columns on `coaches`, env defaults);
   identical-input cache; every call logged to `ai_usage` with tokens and estimated AUD/USD cost from a config table.
7. **Privacy.** Coach-level AI toggle, per-client exclusion, AI-use disclosure at invite acceptance, first names only
   in prompts, prompts not stored, outputs deletable (cascade on client deletion).

**Tests (no network):** injection corpus (instruction override, delimiter break-out, tool-call coercion, "you are now
admin", encoded instructions, cross-client data requests) run through prompt assembly and through a fake LLM that
*obeys* the injection, proving validators/guards/scoped tools hold; numeric-guard cases; citation-guard cases;
rate-limit/budget/cache/fallback behaviour; import-boundary test for `lib/ai`.

**Models:** `AI_MODEL` (required to enable AI) plus optional `AI_MODEL_FAST` for high-volume low-stakes calls
(themes, risk reasons); falls back to `AI_MODEL`. Pricing table lives in `lib/ai/pricing.ts` and is marked as an
estimate. Before writing the runner I'll consult current Anthropic SDK docs for tool-use/structured output.

---

## 9. Nutrition design

- **Interface** (`lib/nutrition/providers/types.ts`): `FoodProvider { id; search(query, opts); getByBarcode(code);
  getById(id) }` returning a normalised `FoodItem` (per-serving nutrients, `source`, `verified`).
- **Providers:** `CustomFoodProvider` (DB, RLS-scoped), `PlaceholderProvider` (≈40 common Australian foods + a few
  supplements — whey protein, creatine, etc. — hard-coded, every item `source="placeholder"`, `verified=false`,
  approximate values for dev only), `ExternalProvider` (every method throws `NotConfiguredError`).
- **Registry** (`registry.ts`) carries `// TBC: food database source (AFCD / Open Food Facts / FSANZ Branded Food
  Database / other, licences to be checked)`; search fans out across registered providers, de-dupes, ranks
  custom/verified first, and treats `NotConfiguredError` as "provider skipped".
- **TBC markers (all three required):** the comment above; a TBC section in `README.md`; a
  `<FoodDbBanner>` "Food database: TBC (placeholder data only)" shown only when `role = coach` **or**
  `NODE_ENV = development` (D-039). Barcode shows "Barcode lookup: TBC" until a provider is configured.
- **No scraping.** Nothing in the repo fetches food data from websites.
- **Deterministic helpers (all unit-tested):** `scaleNutrients(food, quantity)`, `dailyTotals(entries)`,
  `remaining(targets, totals)`, `adherencePct(...)` (D-016), `energyCheck(entry)` (flags |kcal − (4P+4C+9F)| > 10 %,
  D-017), `detectOutliers(entries, limits)` (single entry above configurable kcal/macros limit), `resolveDayType(...)` (D-015).
- **Barcode (flagged):** `NEXT_PUBLIC_FEATURE_BARCODE=1` shows a scan button → camera permission flow
  (`getUserMedia`, clear denied/unsupported states) → `BarcodeDetector` where available, manual code entry otherwise →
  `registry.getByBarcode()` (D-038).

---

## 10. Jobs and notifications

- **Daily job** `/api/cron/daily` (Bearer `CRON_SECRET`; Vercel-cron compatible; `npm run jobs:daily` locally):
  generate due check-ins → send reminders → mark overdue as missed → compute risk scores → LLM risk reasons (if
  AI) → Monday digest drafts → batch unread-message emails → write `job_runs` (counts only). Steps are independent
  and idempotent (unique keys per client/day). Scheduled for 20:00 UTC (≈ 06:00–07:00 in Sydney) (D-026).
- **Notifications:** `NotificationService.notify(recipient, type, payload)` writes the in-app row and (per prefs)
  sends email via `EmailProvider` (`ResendEmailProvider`, `ConsoleEmailProvider` when no key). **Emails contain no
  health data** — only "you have a new message / check-in due" and a link. Types: check-in due/overdue/submitted/
  replied, message received (batched), digest released, program assigned, attention flag (coach).

---

## 11. PWA, design and Australian conventions

- **PWA:** `app/manifest.ts`, maskable icons, hand-written `public/sw.js` (cache-first static assets, network-first
  navigations with `/offline` fallback), install prompt, safe-area insets (D-020). Workout logging keeps a local
  draft so a dropped connection doesn't lose sets (D-021).
- **Client UX:** bottom tab bar (Today · Train · Food · Progress · Chat), ≥ 48 px tap targets, primary actions in
  thumb reach, numeric keypads for numeric inputs, ≤ 3 taps to log a set or add a recent food.
- **Coach UX:** left sidebar, dense tables, ⌘K palette, inbox keyboard shortcuts (`j/k`, `r` reviewed, `f` follow-up).
- **Branding:** client shell reads the coach's `brand_colour` into CSS variables; a pure `readableOn(colour)` picks
  black/white text for WCAG contrast.
- **AU:** AUD (placeholder billing page only), kg/cm/g/mL, en-AU spelling in all copy, DD/MM/YYYY, weeks start on
  Monday, default timezone `Australia/Sydney`, all date logic through `lib/format/au.ts` with tests across
  AEST/AEDT boundaries.
- **A11y:** labelled controls, visible focus, colour-independent status cues, `prefers-reduced-motion`, axe checks in
  the smoke tests.

---

## 12. Privacy and security checklist (Australian Privacy Act mindset)

Health information is **sensitive information**. Design response (this is engineering hygiene, not legal advice —
a privacy review is advisable before real clients):

- **Minimal collection:** no DOB, address or phone required; height, photos and measurements optional.
- **Notice and consent:** versioned privacy notice + AI-use disclosure at invite acceptance (`consented_at`).
- **Residency/cross-border:** Supabase in Sydney; Anthropic API processes outside Australia and Resend handles email,
  both to be disclosed in the privacy notice (README lists processors). Email bodies carry no health data.
- **Security:** RLS everywhere; private buckets + signed URLs; EXIF/GPS stripped from photos in-browser; CSP and
  security headers; service-role confined; secrets server-only (bundle check); Supabase handles auth rate limiting.
- **No client data in logs:** `logger` wrapper logs event names and IDs only; `no-console` lint in `src`; error
  messages sanitised; no analytics or tracking scripts; `noindex` on app routes.
- **Access and deletion:** client self-serve export (JSON + CSV zip) and hard deletion (rows, storage objects, auth
  user), confirmed by typing their email.
- **Retention:** AI prompts not stored; insights cascade-delete with the client.

---

## 13. Testing strategy

| Layer | Tool | Covers |
|---|---|---|
| Unit | Vitest (node) | nutrition helpers, providers + registry, PR/e1RM, moving average, streaks, adherence, risk rules/score/config, check-in scheduling and timezone edges, AI guardrails/untrusted wrapper/runner (fake LLM), contrast helper, AU formatters |
| RLS | Vitest + PGlite | §5.6 |
| E2E smoke (3) | Playwright (+axe) | ① coach signs up → invites client → client accepts → lands on client Today. ② client logs a workout (PR toast) and a meal → coach sees both on the client page. ③ client submits a check-in → coach inbox shows it with brief → coach sends reply → client sees it in messages |
| Static | ESLint (+jsx-a11y), `tsc --noEmit`, bundle secret check | |

CI (`.github/workflows/ci.yml`) runs lint + typecheck + unit + RLS with no secrets. E2E needs Supabase test
credentials and runs locally / on demand.

---

## 14. Seed data spec

`npm run seed` (idempotent; deterministic PRNG so every run is identical): 1 coach (`coach@demo.test`), 8 clients
with distinct archetypes, 6 weeks of history each.

| # | Archetype | Notes |
|---|---|---|
| 1–2 | Consistent | high adherence, steady loss/gain, regular check-ins, PRs |
| 3–4 | Steady | typical wobble, one missed log week |
| 5 | New | joined 10 days ago, little history |
| 6 | Plateau | weight flat 3+ weeks despite adherence |
| 7 | **Slipping** | adherence falling for 3 weeks, 2 missed check-ins, silent in chat, weight drifting wrong way |
| 8 | **Slipping** | stress/sleep themes, shorter replies, stopped food logging, an injury mention (raises an attention flag) |

Also: one assigned 4-day upper/lower program with progressive sets, food diaries from placeholder foods, nutrition
targets (training/rest), habits, ≥ 20 coach messages in her own voice (style sample), and one check-in containing a
benign prompt-injection string to demo the guardrail. Demo password is printed by the script, never committed.
`AI_PROVIDER=mock` lets the whole AI surface be demoed without a key.

---

## 15. Schedule and cut order

| Phase | Size | Cumulative |
|---|---|---|
| 0 Plan | S | 0.5 d |
| 1 Foundations | M | 3 d |
| 2 Training | L | 5.5 d |
| 3 Nutrition, progress, habits | L | 8.5 d |
| 4 Check-ins, inbox, messaging, dashboard | L | 11.5 d |
| 5 AI | L | 14.5 d |
| 6 Polish | M | 16.5 d |

**Cut order if short:** (f) themes → (d) weekly digest → branding upload → habits. Then: saved meals, rest timer,
inbox shortcuts. **Never cut:** RLS + tests, the check-in inbox, AI guardrails.

---

## 16. Risks and mitigations

| Risk | Mitigation |
|---|---|
| PGlite differs from Supabase's Postgres | Suite also targets real Postgres via `RLS_TEST_DATABASE_URL`; re-run on the hosted project once creds exist; storage/realtime verified in e2e |
| Can't run the app until Supabase creds exist | Everything logic-heavy is testable without it; I'll flag clearly which results are unrun |
| New major versions (Next 16, React 19.3, Tailwind 4, shadcn 4, Vitest 5) | Read installed docs at scaffold; pin exact versions; small spikes before committing to patterns |
| Scope is large | Per-phase DoD, explicit cut order, deterministic features first, AI last |
| LLM structured output flakiness | Forced tool-use + Zod + one retry + deterministic fallback |
| Placeholder food data is approximate | Labelled everywhere; never presented as verified; provider swap isolated behind the interface |
| Health-data sensitivity | §8 guardrails, §12 checklist, "not medical advice" copy, human-attention escalation |
| Program-builder UX complexity | Form-based editor with atomic RPC save; reorder via buttons first |
