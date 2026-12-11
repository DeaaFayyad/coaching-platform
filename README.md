# FitnessApp

A coaching platform for online fitness coaches and personal trainers. Coaches manage clients, programs, nutrition and check-ins in one place; clients get a mobile-first app (installable PWA). AI works on the coach's own client data and never sends anything by itself.

Built with Next.js 16 (App Router), TypeScript, Tailwind 4, shadcn/ui and Supabase (Postgres, Auth, Storage, Realtime) with Row Level Security on every table.

> **Status:** all six phases are built (foundations, training, nutrition/progress/habits, check-ins, inbox, messaging, notifications, the Today dashboard, the optional AI assistant, then the installable app, security hardening, data export/delete and smoke tests), followed by a review round (Part 1) and two new areas (Part 2): the **Client Progress Hub** and **Honest check-ins** (see [PLAN-v2.md](PLAN-v2.md)). It has been tested thoroughly in isolation but **not yet run against a real Supabase project**: your first run is the real acceptance test, so read ["Before you launch"](#before-you-launch). See [PLAN.md](PLAN.md) for the roadmap and [DECISIONS.md](DECISIONS.md) for why things are the way they are.

## First-run checklist

Do these in order. Each step says what you should see, so you know it worked. The longer sections below explain the details.

1. **Environment.** `cp .env.example .env.local`, then fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `NEXT_PUBLIC_APP_URL` (`http://localhost:3000` locally) and a `SEED_PASSWORD` of 10+ characters. *You should see:* no "Finish setup" screen when you open the app.
2. **Database.** `npm run db:migrate`. *You should see:* a line per migration applied, ending without errors. (Run it again after pulling new code; it only applies what is new.)
3. **Demo data.** `npm run seed` (or `npm run seed:reset` to wipe the demo people and start clean). *You should see:* a step-by-step log, then a table of counts (programs, workouts, food logs, weigh-ins, photos, check-ins, messages and so on) and **no zeros**, then the logins and a one-time invite link for Sam Rivera. If a step fails, it says which one and why; fix that and run it again (it is safe to repeat). Every date is relative to today, so the demo looks like this week on the day you run it. **A few days later, run `npm run seed:refresh`:** it moves the demo's history forward to today (otherwise everyone seems to have stopped logging).
4. **Daily job secret.** `openssl rand -hex 32` and put the result in `.env.local` as `CRON_SECRET`, then restart `npm run dev`. *You should see:* `npm run job:daily` (step 6) succeed instead of saying the job is switched off.
5. **Email (optional now, needed before real clients).** Without it, invite links are shown on screen for you to copy and no email is sent. To send email, see ["Email"](#email-invites-and-summaries) below.
6. **Run the daily job once.** With the app running, `npm run job:daily`. *You should see:* counts for check-ins created, reminders, risk scores, weekly drafts (only made on Mondays and Tuesdays, so 0 is normal on other days), **milestones found** and **recap drafts** (Mia, Jack and Ben are due one). It is safe to run again. It is also what finds each client's milestones, so run it before looking at *Milestones to celebrate*.
7. **Log in as each demo user** (password is your `SEED_PASSWORD`):
   * **Coach:** `coach.demo@example.com`. *Today* lists Noah and Olivia first (the two slipping clients), and a note says who isn't listed and why. *Inbox* has check-ins to read; Olivia's latest appears under "Needs your personal attention".
   * **Client:** `mia.demo@example.com` (steady progress). *Today* has the workout, food and weight. Try *Food → Add food* (search "whey", pick *scoop*, log 2), *Progress*, and *Account* (download your data; the delete form needs your email typed back).
   * **New client:** `chloe.demo@example.com` (week 1) has a check-in waiting on her *Today* page.
   * **Slipping:** `olivia.demo@example.com` and `noah.demo@example.com`.
   * **Honest check-ins and the hub (new):** as Mia, open *Progress* (the hub: then vs now, wins, strength, weekly consistency, journey), *Today → Log today* (ten seconds; try "Off day" and "Just for me"), and *Today → Notes for my coach*. As the coach, open Olivia's page: *Notes from Olivia* shows what she shared and nothing she kept to herself; *Inbox → any check-in* shows *{Name}'s week* (patterns the rules found, and "worth a conversation"); *Today* has *Milestones to celebrate* and *Recaps due* (open one, release it, then see it as the client); *Engagement* is the coach-only usage page.
   * **The workout screen (new):** as Mia, *Train → Start workout*. Tick a set to start the rest timer, tap the grey *previous* number to copy it, tap the set number for warm-up/drop/failure, try *Plates* and *Finish workout*, add a photo or video (needs the `session-media` storage bucket from the newest migration), then open the finished workout and try *Repeat this workout*, *Edit*, and *Train → Calendar* and *Records*. As the coach, open that workout from Mia's page to see her photos and leave a comment.
   * **Coach Requests (new):** as the coach, open *Requests* (or *Request* on a client's page, a workout, or an inbox item), pick a type, set a reminder (try "when they reach this exercise" with a lift from Mia's program) and send it to one or several clients. As Mia, it appears on *Today*; start a workout and it shows on that exercise and on the finish screen. Answer it (video, photo, words or a number) and the coach sees it under *Requests* to mark *Looks good* or *Please redo*. Needs the `request-media` storage bucket from the newest migration. Without a database: `/dev/requests?view=coach|form|client|workout`.
   * **Part 6 extras (new):** as Mia, finish a workout, then as the coach open it from Mia's page to react and comment, and see the *Ready for a little more?* card on her *Training* tab after two good sessions at the same weight. At the start of a workout Mia sees three optional taps (*How are you arriving today?*). In her *Account*, *Nudge me shortly before my usual training time* is off until she turns it on (it runs from the hourly job, `CRON_SECRET`; see section 6). The coach can pin notes to moments of a form-check video on the request review screen.
   * **Not joined yet:** open the invite link the seed printed in a private window to try the invite flow as Sam Rivera.
8. **Optional:** the full exercise library (105 built-ins become about 915): `npm run import:exercises -- --dry-run`, then `npm run import:exercises` (text only; read `docs/exercise-data.md` first). And a look at the new screens with made-up data and no database: set `ENABLE_DEV_PREVIEWS=1` in `.env.local`, then open `/dev/hub` (try `?story=quiet&viewer=coach`), `/dev/honest`, `/dev/dashboard` (the coach's Today), `/dev/design` (every design-system part, light and dark; `?brand=%232563eb` tries another coach's colour) `/dev/exercises` (the exercise picker and set rows) `/dev/requests` (Coach Requests, four views), `/dev/today` (the client's Today inside the new shell, `?state=start|resume|log|empty`), `/dev/client-page` (the coach's client page with its rail), `/dev/calendar` (the training calendar) and `/dev/clients` (the Clients table) and `/dev/workout` (the live workout screen, a finished workout, records and the calendar; `?view=logger|summary|records|calendar`) (all 404 in production builds). `AI_PROVIDER=mock` for the offline AI demo (section 6), `PERF_LOG=1` to see each database request in the server log, `npx playwright install chromium && npm run test:e2e` for the smoke tests (section 8).

## Quick start (about 10 minutes)

You need Node 20+ (developed on Node 24) and npm.

### 1. Install

```bash
npm install
```

### 2. Create a Supabase project

1. Go to <https://supabase.com>, create a free project, and choose the **Sydney (ap-southeast-2)** region so client data stays in Australia. (Already made one somewhere else? A project cannot change region; see [docs/move-to-sydney.md](docs/move-to-sydney.md).)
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
npm run seed          # demo coach + 8 clients + an invited client (`npm run seed:reset` starts over)
npm run seed:refresh  # later on: moves the demo's dates forward so it looks current again
npm run dev           # http://localhost:3000
```

Log in as `coach.demo@example.com` with your `SEED_PASSWORD`. Demo clients are `mia.demo@example.com`, `liam.demo@example.com`, … (same password). Those addresses are never deliverable, so no real inbox is ever emailed.

Without email configured, **invite links are shown in the UI** for you to copy. To send real emails, set `RESEND_API_KEY` and `EMAIL_FROM`.

### 5. Turn on the daily job (check-ins, reminders, risk scores)

A once-a-day job creates the check-ins that are due, sends reminders, marks overdue ones missed, refreshes every client's risk score, drafts the Monday weekly summaries (for you to approve), re-checks recent client text for anything needing a personal follow-up, and sends one summary email per person. It is **off until you set a secret**; without one, `/api/cron/daily` answers `cron_not_configured`.

```bash
openssl rand -hex 32   # put the result in .env.local as CRON_SECRET, then restart the app
npm run job:daily      # runs it now and prints what it did
```

**Safe to run twice.** Check-ins, scores and weekly drafts are created once per day or week (a second run finds them already there; the database enforces that), reminders and emails go out once, and a missed check-in is marked once. You can run it by hand as often as you like.

**By hand without the script:**

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/daily
```

**Scheduling in production:**

* **Vercel:** `vercel.json` already schedules it at 19:00 UTC (5 or 6 am in Sydney). Set `CRON_SECRET` in the Vercel project; Vercel sends the header itself.
* **Anywhere else:** `.github/workflows/daily-job.yml` calls it on the same schedule from GitHub. Add two repository secrets, `APP_URL` (your deployed address) and `CRON_SECRET`. Or have any scheduler `POST` to `/api/cron/daily` with the same header.

The Today dashboard calculates any missing risk scores itself (in a few requests, not one set per client), so the demo works before the first run.

**The evening reminder needs an hourly job (optional).** The daily job above is enough for everything except the evening "How did today go?" nudge, which has to run every hour so it can arrive at each client's own chosen time. Vercel's free plan only schedules daily jobs, so the repo includes `.github/workflows/nudges.yml` (hourly, same two secrets as above) that calls `/api/cron/nudges` with the same `CRON_SECRET`. Without it nothing breaks; clients just don't get the reminder. To try it by hand: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/nudges` (it only sends during the hour from each client's chosen time, so `sent: 0` outside the evening is normal).

### 6. AI assistant (optional)

The app works fully without AI. To try it:

* **Offline demo, no key needed:** put `AI_PROVIDER=mock` in `.env.local`, run `npm run seed` (it switches AI on for the demo coach), then sign in as the coach. Answers are canned but follow the same rules and checks as real ones.
* **Real AI:** set `ANTHROPIC_API_KEY` (and optionally `AI_MODEL`, default `claude-opus-5-5`; `AI_MODEL_FAST` for the cheaper calls) and keep `AI_PROVIDER=anthropic`. Then **Settings → AI assistant**: tick *Use AI to help me* and the acknowledgement. Limits and this month's usage and estimated cost are on the same card.

What it does, always as drafts for you: a **brief** of each check-in (with themes), **Draft with AI** in the reply box (in your voice, never when something is flagged), a one-sentence **explanation** of each risk score, **weekly summaries** to approve before a client sees them, and **Ask** for questions about your own clients with sources. On a check-in it can also write **a client's week story** and **suggest questions to ask** (rules find the patterns in the quick logs and notes you can read; the model only puts them into words), and on a milestone it can **draft a congratulations in your voice**. A gentle **tone hint** appears under your reply boxes if the words might land as pressure. It only ever sees notes and logs a client has shared and you can already read: anything marked "Just for me" is out of reach. AI never messages anyone, never gives medical or nutrition advice, and every number it writes must come from your data. Each client can be switched off individually (their *Overview* tab).

### Video check-ins (optional)

A coach records a review (camera, or screen and camera on a laptop) from a client's page or check-in; the client watches it in the app with captions, transcript, chapters and comments, and can reply by video or voice. It needs the video migrations (`npm run db:migrate`).

* **No accounts, no keys:** `VIDEO_PROVIDER=mock` (the default in development when no Mux keys are set). Recordings stay in `.video-mock/`; processing and captions are pretend.
* **Real video:** add the `MUX_*` keys (steps in [PLAN-v4.md](PLAN-v4.md), section 14), and `ASSEMBLYAI_API_KEY` if you want voice notes transcribed. Put keys in `.env.local` and your host yourself.
* **Drafted summaries** use the AI assistant above. Your client sees one only after you approve it.

Limits are in `src/lib/config.ts`; testing in [docs/video-testing.md](docs/video-testing.md); privacy in [docs/video-privacy.md](docs/video-privacy.md). Live video calls are not built yet.

### 7. Install it like an app (clients, optional)

The client side is an installable app (PWA). On **Android Chrome** an *Install* card appears on the client's home screen; on **iPhone** it shows how to use *Share → Add to Home Screen*. Installing needs HTTPS, so try it on your deployed site (or `localhost`). The app keeps only its own icons and styles for speed and shows an "offline" page when there is no connection. It never stores pages or health data on the phone (the one exception: a video or voice reply is held on the device until it has uploaded), and logging food or workouts needs a connection.

### 8. Run the smoke tests (optional)

```bash
npx playwright install chromium   # one-off browser download
npm run seed                       # the tests sign in as the demo accounts
npm run test:e2e                   # starts the dev server itself; reads SEED_PASSWORD from .env.local
```

Five files: the coach's screens, the client's phone screens (including downloading their data), the security basics, and two new ones for the progress hub and honest check-ins (logging a day, sealed and private notes, "I need help now", recaps, Engagement, and that a coach never sees a "Just for me" note). Each screen is also scanned for accessibility problems with axe. Point them at a deployed site with `E2E_BASE_URL=https://your-site`.

### What the demo contains

After `npm run seed`, sign in as the coach and look at **Today**: Olivia and Noah are slipping, and Olivia's latest answers appear under "Needs your personal attention". Open **Inbox** for check-ins with answers, trends and a reply box (`j`/`k` to move, `r` reviewed, `f` follow-up, `m` reply). **Messages** has a conversation per client. With AI on, open an Inbox item for the brief, press *Draft with AI*, try **Ask** ("Who is most likely to slip away this week?") and **Summaries → Prepare week**. Sign in as `chloe.demo@example.com` (same password) on a phone-sized window to fill in the check-in that is waiting for her.

**Part 2 demo stories** (also see the top of `scripts/seed/honest.ts`): Mia steady and proud, with released recaps she has shared; Liam steady; Priya a shift worker whose off days follow poor sleep; Jack with a sore knee; Chloe brand new (no goal set yet, so she sees the setup); Ben on a plateau whose off days cluster at weekends; Olivia stressed, with a run of off days, a note shared and one kept private, and logs that say "on plan" on days no session was recorded; Noah gone quiet. Each has quick logs, and some have notes marked "Just for me" that no coach screen shows.

### Email (invites and summaries)

Two different things send email, and they are set up separately:

* **This app's emails** (client invites, the daily summary): through [Resend](https://resend.com). Create an account, verify the domain you will send from (so email from `no-reply@yourdomain.com.au` is accepted), create an API key, then set `RESEND_API_KEY` and `EMAIL_FROM="Your Business <no-reply@yourdomain.com.au>"` in `.env.local` and restart. Without these, **no email is sent**: the invite screen says so and shows the link to copy, and the client page remembers how the last invite was delivered. A failed send says why (an unverified sender, a refused key, a rate limit) and what to check.
* **Sign-in emails** (confirm your email, reset your password): sent by Supabase. Its built-in sender is for testing only and allows just a handful of emails per hour for the whole project, so sign-ups and password resets stop working when you hit it. For real use, add your own SMTP provider in **Supabase → Authentication → SMTP settings** (Resend offers SMTP too), or for local testing turn *Confirm email* off in **Authentication → Sign In / Providers → Email**.

Each person can turn the daily summary email off under **Account** (coaches: **Settings**). Emails only ever contain counts, never what a message or check-in says.

### Clients' data: download and delete

Every client can, from **Account**, **download their data** (a ZIP with everything they logged, their messages and their photos, as a spreadsheet-friendly set of files plus one JSON file) and **permanently delete their account** by typing their email back. Deleting removes their rows, every photo and attachment, and their sign-in, and tells the coach by first name. What the download leaves out, and why: your private notes and records about a client (see "Before you launch").

## Deploying

Vercel is the simplest host. Import the repo, set the environment variables from `.env.example` (at least the four Supabase values, `NEXT_PUBLIC_APP_URL` set to your real address, and `CRON_SECRET`), and choose a **Sydney** function region so the app sits next to the database. `vercel.json` already schedules the daily job. Add `<your address>/auth/callback` to Supabase's Redirect URLs. Run `npm run check:bundle` locally or in CI to prove no server secret ends up in the browser bundle.

## Before you launch

Things the code can't do for you:

1. **Run it against a real Supabase project first** (sections 2 to 4). Sign-up, invites, file uploads, live chat updates and the daily job have been built and tested against an in-process database, not the hosted service.
2. **Get privacy advice.** The app is built to collect little and keep it in Sydney, and it records each client's consent to a notice. The notice's wording, whether you are bound by the Privacy Act (health information is sensitive, and coaching can count as a health service), your privacy policy, and how you'll answer a formal request for "everything you hold about me" (which includes your private notes, not just the download) are legal questions for a professional.
3. **List your processors in your privacy policy.** Supabase (database, files and sign-in, Sydney); your host (e.g. Vercel); Resend if you set it up (email); Anthropic if you turn AI on (processes outside Australia, and the app says so to clients).
4. **Decide the food database** (see below). Until then food values are placeholders and must not be presented as accurate.
5. **Check Supabase backups** and how long they are kept: deleted data persists in backups until they rotate.
6. **Set a strong `CRON_SECRET`, keep `SUPABASE_SERVICE_ROLE_KEY` server-side**, and turn *Confirm email* back on for production.
7. **Billing is a placeholder page.** Nothing takes payments yet.
8. **Video, before you turn on real Mux** (details in [docs/video-privacy.md](docs/video-privacy.md)). Ask your adviser:
   * Is storing client video and voice in the United States acceptable, and what must your notice and consent say? Mux offers no Australian storage that we found.
   * Add Mux, AssemblyAI (if used) and Anthropic's receipt of video transcripts to your list of processors.
   * Clients who joined before this agreed to a notice that did not mention video. Tell them, and consider asking again, before you send one.
   * Is 12 months' keeping right for you, and does anything oblige you to keep videos longer or delete them sooner?
   * What do you say to clients about others being able to record their own screen?

## Food database: TBC

**The food database source is still to be decided** (AFCD, Open Food Facts, the FSANZ Branded Food Database, or something else; licences must be checked first). Nothing in this repo scrapes any website for food data.

What exists today:

* A `FoodProvider` interface (`search`, `getByBarcode`, `getById`) and a `FoodProviderRegistry` (`src/lib/nutrition/providers`).
* `CustomFoodProvider`: foods created by coaches and clients, stored in our database (Row Level Security applies).
* `PlaceholderProvider`: about 46 common Australian foods and a few supplement examples for development and demos. Every item has `source = "placeholder"` and `verified = false`. **The values are approximate and must not be treated as accurate.**
* `ExternalProvider`: a stub whose methods all throw a typed `NotConfiguredError`. This is where the real database plugs in. Diary entries store a nutrient snapshot and a `(provider, id)` reference, so adopting a real source needs no data migration.

Where you'll see it:

* A banner, "Food database: TBC (placeholder data only)", is shown to coaches. Clients never see it unless you set `NEXT_PUBLIC_SHOW_FOOD_DB_BANNER_TO_CLIENTS=1` (for a demo).
* **Scan barcode** is in Add food (on by default; `NEXT_PUBLIC_FEATURE_BARCODE=0` hides it). It asks for the camera only when tapped, lets you type the number instead, looks up barcodes saved on your own custom foods, and otherwise says "Barcode lookup: TBC" until a real provider is configured.
* Foods have a gram or mL basis plus optional **named portions** ("scoop" = 30 g, "medium banana" = 118 g), so a client logs "2 scoops" and the diary stores 60 g. Coaches edit portions on any custom food, and **Nutrition → Foods** can copy a built-in food into your own.
* The TBC marker comment lives at the top of `src/lib/nutrition/providers/registry.ts`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run check` | lint + typecheck + all tests |
| `npm test` | unit tests **and** the RLS security suite (no database or network needed) |
| `npm run test:rls` | only the RLS suite |
| `npm run test:e2e` | Playwright smoke tests (needs a Supabase project and the demo data) |
| `npm run check:bundle` | production build with planted fake secrets; fails if any reaches the browser bundle |
| `npm run db:migrate` | apply new migrations to `DATABASE_URL` |
| `npm run db:types` | regenerate `src/lib/db/types.ts` from the migrations (CI checks it is in sync) |
| `npm run seed` | demo data (idempotent; checks that every area has data; refreshes older dates first) |
| `npm run seed:refresh` | move the demo accounts' history forward to today (needs `DATABASE_URL`; never touches other accounts; `-- --dry` to look first) |
| `npm run demo:cleanup` | remove requests and workouts made while trying the demo (add `-- --dry` to look first; demo accounts only) |
| `npm run seed:reset` | remove the demo people and everything under them, then seed from scratch |
| `npm run import:exercises` | add the open exercise library (876 exercises, text only by default; `-- --dry-run` first; see `docs/exercise-data.md`) |
| `npm run ui:shots` | screenshots at phone and desktop width, plus an accessibility check, into `docs/ui/<set>/` (`-- --set before`, `-- --auth` for the signed-in screens) |
| `npm run job:daily` | run the daily job on a running app and print what it did (needs `CRON_SECRET`; `jobs:daily` also works) |

## How security works

* **Row Level Security is the boundary.** Every table has RLS on. The app talks to Postgres as the signed-in user, so a client can only ever read their own rows and a coach only their own clients' rows. The service-role key (which bypasses RLS) is used in a handful of named server-side places only.
* **The RLS suite runs on every `npm test`.** It applies the real migration files to an in-process Postgres (PGlite) with a small Supabase auth shim, then impersonates coaches, clients, strangers and anonymous visitors and tries to cross the lines. A meta-test fails the build if a table exists without RLS or without coverage.
* **Roles are server-granted.** A profile (and therefore a role) is only ever created by server code, never from sign-up metadata.
* **AI is optional, off by default, and can't send anything.** Client text reaches the model only as quoted data, replies are checked in code, and `lib/ai` is barred (by lint and by a test) from importing anything that messages or notifies.
* **Anything a person must look at personally is flagged by plain rules, not AI.** Self-harm, disordered-eating, injury and medical language in a check-in or message raises a flag the coach sees first, with no advice generated. Notifications and emails never say why.
* **Coach-private text never sits on a row a client can read.** Row Level Security hides rows, not columns, so private notes live in their own coach-only tables (`client_private`, `check_in_notes`), and a test walks every client-readable table looking for anything that looks coach-private.
* **Browser hardening.** A Content-Security-Policy with a fresh nonce on every request (no inline or `eval` scripts in production), HSTS, no-sniff, a strict referrer policy, and a camera permission for the app only. `npm run check:bundle` guards against server secrets reaching the browser.
* **Clients own their data.** Self-serve download and permanent deletion (files, rows and sign-in), in the order that can't orphan anything.
* **No client data in logs, no analytics, no tracking scripts.**

## Project layout

```
src/app            routes: (auth), (coach)/coach, (client)/client, api
src/lib            env, supabase clients, auth guards, actions, validation, AU formatting, check-ins, risk, safety, notifications, jobs, ai, account (export/delete), security (CSP), pwa ...
src/components     ui (shadcn), coach, client, shared
supabase/migrations  plain SQL, RLS next to each table
tests/rls          the RLS security suite
e2e                Playwright smoke tests
public/sw.js       the service worker (static files and the offline page only)
scripts            migrate, type generation, seed, bundle secret check
```

## Troubleshooting

* **"Cannot find native binding" from Vitest/rolldown:** npm occasionally drops platform packages when you run `npm install` on an existing `node_modules` (it can also strip them from `package-lock.json`: restore that file with `git checkout package-lock.json`). Quick fix without reinstalling everything: `npm install --no-save --ignore-scripts @rolldown/binding-darwin-arm64@$(node -p "require('rolldown/package.json').version")` (use `-darwin-x64`, `-linux-x64-gnu` or `-win32-x64-msvc` on other machines). Full reset: stop the dev server, then `rm -rf node_modules && npm ci`.
* **Chat or notifications don't update live:** Realtime is optional. The app falls back to polling every 20 seconds. On hosted Supabase the `supabase_realtime` publication already exists and the migration adds the two tables to it; if you self-host, create the publication first.
* **The daily job returns 503:** `CRON_SECRET` isn't set (the endpoint is deliberately off without it). 401 means the bearer token doesn't match.
* **Login says it can't reach the service:** check `NEXT_PUBLIC_SUPABASE_URL` and that the project isn't paused (free projects pause after inactivity).
* **A change doesn't show on an installed app:** the service worker only keeps static files, and `/sw.js` is never cached, so a reload picks up new versions. If styles look stale, close and reopen the app, or clear the site's data.
* **Something is blocked in the browser console ("Refused to …"):** that's the Content-Security-Policy (`src/lib/security/csp.ts`). If you add a service the browser talks to directly (a CDN, analytics, a map), add its address there on purpose.
* **Download my data returns an error:** the client's session may have expired (log in again), or the export hit a database error; the server log has an `account.export_failed` line with a code, never the data.
* **"Your data has been deleted, but we couldn't close your login":** the client's data is gone but removing the Supabase sign-in failed. Delete that user in Supabase → Authentication → Users. The server log has `account.delete_login_not_closed`.
* **`npx playwright test` says no browsers:** run `npx playwright install chromium`.
* **The demo looks stale (zeros on Today, "not logging food"):** run `npm run seed:refresh`. Food, check-ins, messages and logs move by the days since the seed; training moves by whole weeks so it stays on its weekdays, and the odd days left over repeat last week's workout; whatever you added yourself since the last run stays where it is. Stories tied to the calendar (Ben's off days at weekends) move with it; `npm run seed:reset` restores them.
* **The demo looks empty (no food logs, check-ins or messages):** run `npm run seed` and read its output. It stops at the failing step and names it, and it ends with a table of counts that must have no zeros. An older version of the seed stopped silently half way; if your data predates this fix, run `npm run seed:reset`.
* **The Scan barcode button is missing:** it is on by default; check `NEXT_PUBLIC_FEATURE_BARCODE` isn't `0` in `.env.local`, and restart (it is read at build and start).
* **A page seems slow:** `npm run dev` compiles each page the first time you open it (several seconds); `npm run build && npm start` doesn't. To see what the database is doing, set `PERF_LOG=1`, reload the page, and look at the server log: one line per request (endpoint, status, milliseconds, never data). The same table repeated many times is a problem worth reporting.
* **Redirect/confirmation links fail:** make sure `<APP_URL>/auth/callback` is in Supabase's allowed Redirect URLs and `NEXT_PUBLIC_APP_URL` matches.
