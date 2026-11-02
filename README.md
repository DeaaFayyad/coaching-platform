# FitnessApp

A coaching platform for online fitness coaches and personal trainers. Coaches manage clients, programs, nutrition and check-ins in one place; clients get a mobile-first app (installable PWA). AI works on the coach's own client data and never sends anything by itself.

Built with Next.js 16 (App Router), TypeScript, Tailwind 4, shadcn/ui and Supabase (Postgres, Auth, Storage, Realtime) with Row Level Security on every table.

> **Status:** Phase 5 of 6 done (foundations, training, nutrition/progress/habits, check-ins, inbox, messaging, notifications, the Today dashboard, then the optional AI assistant). Polish, PWA, data export/delete and end-to-end smoke tests come next. See [PLAN.md](PLAN.md) for the roadmap and [DECISIONS.md](DECISIONS.md) for why things are the way they are.

## Quick start (about 10 minutes)

You need Node 20+ (developed on Node 24) and npm.

### 1. Install

```bash
npm install
```

### 2. Create a Supabase project

1. Go to <https://supabase.com>, create a free project, and choose the **Sydney (ap-southeast-2)** region so client data stays in Australia.
2. In **Project Settings → API**, copy the Project URL, the `anon` key and the `service_role` key.
3. In **Project Settings → Database → Connection string**, copy the URI (use the *Session pooler* or *Direct* string) and put your database password in it.
4. In **Authentication → URL Configuration**, add `http://localhost:3000/auth/callback` to *Redirect URLs* (and your production URL's `/auth/callback` later).
5. Leave *Allow new users to sign up* **on**: it's how coaches register. That's safe: someone who signs up directly against the Supabase API gets no profile, so no role and no access. For quick local testing you can turn *Confirm email* off (Authentication → Sign In / Providers → Email); Supabase's built-in email is rate-limited to a few messages an hour.

### 3. Configure

```bash
cp .env.example .env.local
```

Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, and a `SEED_PASSWORD` (10+ characters) of your choice. Everything else is optional.

### 4. Create the database and demo data

```bash
npm run db:migrate    # applies supabase/migrations/*.sql
npm run seed          # demo coach + 8 clients (add `-- --reset` to start over)
npm run dev           # http://localhost:3000
```

Log in as `coach.demo@example.com` with your `SEED_PASSWORD`. Demo clients are `mia.demo@example.com`, `liam.demo@example.com`, … (same password). Those addresses are never deliverable, so no real inbox is ever emailed.

Without email configured, **invite links are shown in the UI** for you to copy. To send real emails, set `RESEND_API_KEY` and `EMAIL_FROM`.

### 5. Turn on the daily job (check-ins, reminders, risk scores)

A once-a-day job creates the check-ins that are due, sends reminders, marks overdue ones missed, refreshes every client's risk score, re-checks recent client text for anything needing a personal follow-up, and sends one summary email per person. It is **off until you set a secret**:

```bash
openssl rand -hex 32   # put the result in .env.local as CRON_SECRET
npm run dev            # in one terminal
npm run jobs:daily     # in another: calls POST /api/cron/daily with your secret
```

In production, `vercel.json` already schedules it at 19:00 UTC (5 or 6 am in Sydney); Vercel Cron sends `Authorization: Bearer $CRON_SECRET` automatically once `CRON_SECRET` is set in the project. On another host, have any scheduler call `GET` or `POST /api/cron/daily` with the same header. It only ever returns counts. The Today dashboard calculates any missing risk scores itself, so the demo works before the first run.

### 6. AI assistant (optional)

The app works fully without AI. To try it:

* **Offline demo, no key needed:** put `AI_PROVIDER=mock` in `.env.local`, run `npm run seed` (it switches AI on for the demo coach), then sign in as the coach. Answers are canned but follow the same rules and checks as real ones.
* **Real AI:** set `ANTHROPIC_API_KEY` (and optionally `AI_MODEL`, default `claude-opus-5-5`; `AI_MODEL_FAST` for the cheaper calls) and keep `AI_PROVIDER=anthropic`. Then **Settings → AI assistant**: tick *Use AI to help me* and the acknowledgement. Limits and this month's usage and estimated cost are on the same card.

What it does, always as drafts for you: a **brief** of each check-in (with themes), **Draft with AI** in the reply box (in your voice, never when something is flagged), a one-sentence **explanation** of each risk score, **weekly summaries** to approve before a client sees them, and **Ask** for questions about your own clients with sources. AI never messages anyone, never gives medical or nutrition advice, and every number it writes must come from your data. Each client can be switched off individually (their *Overview* tab).

### What the demo contains

After `npm run seed`, sign in as the coach and look at **Today**: Olivia and Noah are slipping, and Olivia's latest answers appear under "Needs your personal attention". Open **Inbox** for check-ins with answers, trends and a reply box (`j`/`k` to move, `r` reviewed, `f` follow-up, `m` reply). **Messages** has a conversation per client. With AI on, open an Inbox item for the brief, press *Draft with AI*, try **Ask** ("Who is most likely to slip away this week?") and **Summaries → Prepare week**. Sign in as `chloe.demo@example.com` (same password) on a phone-sized window to fill in the check-in that is waiting for her.

## Food database: TBC

**The food database source is still to be decided** (AFCD, Open Food Facts, the FSANZ Branded Food Database, or something else; licences must be checked first). Nothing in this repo scrapes any website for food data.

What exists today:

* A `FoodProvider` interface (`search`, `getByBarcode`, `getById`) and a `FoodProviderRegistry` (`src/lib/nutrition/providers`).
* `CustomFoodProvider`: foods created by coaches and clients, stored in our database (Row Level Security applies).
* `PlaceholderProvider`: about 46 common Australian foods and a few supplement examples for development and demos. Every item has `source = "placeholder"` and `verified = false`. **The values are approximate and must not be treated as accurate.**
* `ExternalProvider`: a stub whose methods all throw a typed `NotConfiguredError`. This is where the real database plugs in. Diary entries store a nutrient snapshot and a `(provider, id)` reference, so adopting a real source needs no data migration.

Where you'll see it:

* A banner, "Food database: TBC (placeholder data only)", is shown to coaches, and to everyone in development mode (never to clients in production).
* Barcode scanning is behind `NEXT_PUBLIC_FEATURE_BARCODE=1`. It looks up barcodes saved on your own custom foods and otherwise says "Barcode lookup: TBC" until a real provider is configured.
* The TBC marker comment lives at the top of `src/lib/nutrition/providers/registry.ts`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run check` | lint + typecheck + all tests |
| `npm test` | unit tests **and** the RLS security suite (no database or network needed) |
| `npm run test:rls` | only the RLS suite |
| `npm run test:e2e` | Playwright smoke tests (needs a Supabase project, see `.env.example`) |
| `npm run db:migrate` | apply new migrations to `DATABASE_URL` |
| `npm run db:types` | regenerate `src/lib/db/types.ts` from the migrations (CI checks it is in sync) |
| `npm run seed` | demo data (idempotent) |
| `npm run jobs:daily` | trigger the daily job on a running app (needs `CRON_SECRET`) |

## How security works

* **Row Level Security is the boundary.** Every table has RLS on. The app talks to Postgres as the signed-in user, so a client can only ever read their own rows and a coach only their own clients' rows. The service-role key (which bypasses RLS) is used in a handful of named server-side places only.
* **The RLS suite runs on every `npm test`.** It applies the real migration files to an in-process Postgres (PGlite) with a small Supabase auth shim, then impersonates coaches, clients, strangers and anonymous visitors and tries to cross the lines. A meta-test fails the build if a table exists without RLS or without coverage.
* **Roles are server-granted.** A profile (and therefore a role) is only ever created by server code, never from sign-up metadata.
* **AI is optional, off by default, and can't send anything.** Client text reaches the model only as quoted data, replies are checked in code, and `lib/ai` is barred (by lint and by a test) from importing anything that messages or notifies.
* **Anything a person must look at personally is flagged by plain rules, not AI.** Self-harm, disordered-eating, injury and medical language in a check-in or message raises a flag the coach sees first, with no advice generated. Notifications and emails never say why.
* **No client data in logs, no analytics, no tracking scripts.**

## Project layout

```
src/app            routes: (auth), (coach)/coach, (client)/client, api
src/lib            env, supabase clients, auth guards, actions, validation, AU formatting, check-ins, risk, safety, notifications, jobs ...
src/components     ui (shadcn), coach, client, shared
supabase/migrations  plain SQL, RLS next to each table
tests/rls          the RLS security suite
scripts            migrate, type generation, seed
```

## Troubleshooting

* **"Cannot find native binding" from Vitest/rolldown:** npm occasionally drops platform packages when you add a dependency. Fix with `rm -rf node_modules package-lock.json && npm install`.
* **Chat or notifications don't update live:** Realtime is optional. The app falls back to polling every 20 seconds. On hosted Supabase the `supabase_realtime` publication already exists and the migration adds the two tables to it; if you self-host, create the publication first.
* **The daily job returns 503:** `CRON_SECRET` isn't set (the endpoint is deliberately off without it). 401 means the bearer token doesn't match.
* **Login says it can't reach the service:** check `NEXT_PUBLIC_SUPABASE_URL` and that the project isn't paused (free projects pause after inactivity).
* **Redirect/confirmation links fail:** make sure `<APP_URL>/auth/callback` is in Supabase's allowed Redirect URLs and `NEXT_PUBLIC_APP_URL` matches.
