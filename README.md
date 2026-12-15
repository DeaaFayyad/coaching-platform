# FitnessApp
**Live Demo:** https://coaching-platform-ashen.vercel.app/


[![CI](https://github.com/DeaaFayyad/coaching-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/DeaaFayyad/coaching-platform/actions/workflows/ci.yml)

A coaching platform for online fitness coaches and personal trainers. A coach's week is usually spread across
spreadsheets, chat apps and a separate video tool, so no client's story is in one place and the ones drifting away are easy
to miss. FitnessApp puts programs, nutrition, check-ins, messages and video reviews together, tells the coach who needs
attention and why, and gives clients a phone-first app. It is Australian-first (AUD, metric, en-AU) and built around one
rule: a lapse is information, never a failing.

**Status:** an MVP, still being built. It has not been deployed for real clients.

<!-- demo-links: add the video and live demo addresses here -->
**Demo video:** _to be added_ &nbsp;·&nbsp; **Live demo:** _to be added_

<!-- screenshots -->
## Screenshots

Made-up people and numbers, captured by `npm run screenshots`. AI text comes from a stand-in and is labelled on screen; the
video is a drawn sample clip.

<img src="docs/screenshots/coach-today.png" alt="Coach Today screen: milestones, counts, and clients ranked by risk with the reasons" width="100%">

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/coach-inbox-brief.png" alt="Coach inbox: a check-in with a brief above the client's answers"></td>
    <td width="50%"><img src="docs/screenshots/coach-client-progress.png" alt="One client's page: this week, then and now, requests and videos"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/coach-training-calendar.png" alt="Training calendar with sets for each muscle group"></td>
    <td width="50%"><img src="docs/screenshots/coach-requests.png" alt="Requests: ready to review, waiting and reviewed"></td>
  </tr>
</table>

<table>
  <tr>
    <td width="20%" valign="top"><img src="docs/screenshots/client-today.png" alt="Client Today screen: today's workout and a video review from the coach"></td>
    <td width="20%" valign="top"><img src="docs/screenshots/client-workout.png" alt="Workout screen with last time's numbers"></td>
    <td width="20%" valign="top"><img src="docs/screenshots/client-progress.png" alt="Progress: milestones, the goal, then and now"></td>
    <td width="20%" valign="top"><img src="docs/screenshots/client-video-review.png" alt="Video review with a chart, captions and an approved summary"></td>
    <td width="20%" valign="top"><img src="docs/screenshots/client-journal.png" alt="Notes for the coach, with the choice to keep one just for yourself"></td>
  </tr>
</table>

## What works, and how far it has been checked

### Working today

Built, covered by automated tests, and used in a browser against a hosted Supabase project with made-up data. The browser
tests cover the main flows, not every screen.

* **Coach:** a Today dashboard with rule-based "who needs attention" scores and safety flags; client pages with a progress
  hub and private notes; program builder, exercise library and training calendar; nutrition targets, meal plans and recipes;
  check-in forms, an inbox with trends and replies, and messaging; requests for a form video, photo, note or number.
* **Client:** today's plan, a workout logger with rest timer and personal records, a food diary, habits and weigh-ins,
  check-ins, quick daily logs with shared or "Just for me" notes, progress and milestones, data download and account deletion.

Food search runs on a small set of **placeholder values**, not a real food database.

### Built, but only tested with a stand-in

| Feature | Tested with | Not yet done |
| --- | --- | --- |
| AI assistant: check-in briefs, reply drafts, risk explanations, weekly summaries, "Ask" | a mock provider | never run against a real Claude model (`npm run ai:smoke` is ready; it needs a key) |
| Video check-ins: record, upload, captions, player, video and voice replies | a mock video provider | with real Mux, upload, processing, signed playback and deletion pass `npm run video:smoke` (14/12/2026); the in-app flow on real Mux, its webhooks and phone browsers are unchecked |
| Voice note transcripts | a mock | the transcription service (AssemblyAI) has never been called |
| Invite and summary emails | printed to the console | never sent through Resend |
| Daily and hourly jobs | run by hand | never run by a host's scheduler |
| Install to a phone's home screen (PWA) | desktop browser | not checked on real phones |
| Public demo mode (`DEMO_MODE=1`) | run on a developer machine; storage and limits against stand-ins | never deployed; recording a video in the demo has not run against real storage |

### Planned, not built

Live video calls, a real food database with barcode lookup, billing, push notifications, native apps.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    C[Coach web app]
    P[Client app, installable]
  end
  subgraph Server[Next.js 16 server]
    A[Server components and actions]
    J[Job endpoints]
    AI[AI provider interface]
    V[Video provider interface]
  end
  subgraph Supabase
    DB[(Postgres with row-level security)]
    S[(Private file storage)]
    AU[Auth]
  end
  C --> A
  P --> A
  A -->|as the signed-in user| DB
  A --> AU
  A --> S
  P -->|signed uploads| S
  Cron((Scheduler)) -->|secret header| J
  J -->|service role| DB
  A --> AI -->|drafts only| L[Claude, or a mock]
  A --> V --> M[Mux, or a mock]
  Browser -->|direct upload, signed playback| M
```

A request from a coach or client reaches a server component or action, which talks to Postgres **as that user**, so the
database itself decides which rows come back. The service-role key, which bypasses that, can only be imported by a short
list of server files (enforced by lint). AI features read data as the signed-in coach, hand client text to the model as
quoted data, check what comes back and save it as a draft for a person to send. Video goes from the browser straight to the
provider; playback needs a link that the server signs after checking who is asking. A scheduled job creates check-ins and
reminders, scores risk and drafts weekly summaries.

## Design decisions worth asking about

1. **Row-level security is the boundary, and it is tested.** Every table has it, a test fails the build if a new table
   lacks it or has no coverage, and coach-private text lives in separate tables because security hides rows, not columns.
   _Cost:_ more policies and tables than checking permissions in application code. ([tests/rls](tests/rls))
2. **Churn risk is rules; the model only explains.** Eight weighted signals (counts, dates and a small word list), so every
   score can be traced and tested; the reason shown is built only from counts and dates, never a client's words. _Cost:_ the weights are chosen by hand and have
   not been validated against real cancellations. ([src/lib/risk](src/lib/risk), D-078, D-142)
3. **"Just for me" means it.** A private note is unreadable by the coach at the database level, so AI, which reads as the
   coach, cannot see it either. Shared notes stay sealed until their check-in is sent or due. Safety words in a private
   note only show the client support numbers. _Cost:_ a coach may miss something they would want to know. (D-126 to D-129)
4. **Forgiving streaks and no-shame copy.** Weekly consistency with a week of grace and no "broken streak" state at all.
   AI-written recaps, week stories and video summaries that shame, pressure or suggest making up for food are rejected in
   code. ([src/lib/ai/tone.ts](src/lib/ai/tone.ts), D-121, D-135)
5. **Every outside service sits behind an interface with a stand-in** (food, video, email, AI), so the whole app runs with
   no third-party keys. _Cost:_ a stand-in can hide integration bugs, hence the second table above.
6. **AI cannot send anything.** Nothing under `src/lib/ai` may import messaging or notifications (lint plus a test that walks
   the import graph), client text is treated as untrusted data, each client can be opted out, and a person approves
   everything. ([src/lib/ai/boundary.test.ts](src/lib/ai/boundary.test.ts), D-095)
7. **Videos are never public.** Playback links are signed for one hour after an access check, provider ids sit in tables no
   signed-in user can read, and a recording stays on the device until the upload is confirmed. ([docs/video-privacy.md](docs/video-privacy.md))

All decisions, with the alternatives considered, are in [DECISIONS.md](DECISIONS.md).

## Testing

<!-- facts:start (written by `npm run facts`; do not edit) -->

| What | Count |
| --- | --- |
| Automated tests that pass | **3,670** in 131 files (3 skipped) |
| of which unit tests | 1,483 |
| of which row-level security tests (in-process Postgres) | 2,017 |
| of which other database-backed tests (seed data, video pipeline) | 170 |
| End-to-end browser tests (need a database; not in CI) | 41 |
| Database migrations | 34 |
| Tables with row-level security | **77 of 77** (203 policies, storage included) |
| Pages / API route handlers | 53 / 7 |
| Exercises created by the migrations | 105 (`npm run import:exercises` adds an open dataset) |
| Lines of code, non-blank, tracked files | 47,748 app, 17,243 tests, 3,748 SQL, 4,048 scripts |

Counted on 14/12/2026. Regenerate with `npm run facts`.

<!-- facts:end -->

**In CI** (no secrets or services needed): lint, type check, unit tests, the row-level security and other database-backed
tests, a check that the generated database types match the migrations, and a production build with planted fake secrets that
fails if one reaches the browser.

**Not in CI:** the end-to-end browser tests, which need a hosted Supabase project and demo data (`npm run test:e2e`).
The security tests run against Postgres in-process (PGlite) with a small stand-in for Supabase's sign-in and storage, not
against Supabase itself.

## Run it locally (about 10 minutes)

You need Node 24 (20.9 or newer should work) and a free [Supabase](https://supabase.com) project.

1. `npm ci`
2. Create a Supabase project (Sydney region). Copy the project URL, `anon` key, `service_role` key and database connection
   string. Under Authentication > URL Configuration add `http://localhost:3000/auth/callback`.
3. `cp .env.example .env.local`, then set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` and a `SEED_PASSWORD` of your choosing (10 or more characters).
4. `npm run db:migrate`
5. `npm run seed`
6. `npm run dev` and open <http://localhost:3000>

**Demo logins:** `coach.demo@example.com` or `mia.demo@example.com`, with the `SEED_PASSWORD` you set. No password is stored
in this repository, and `example.com` addresses can never receive mail.

AI, video, email and the scheduled jobs are optional; [docs/setup.md](docs/setup.md) covers each, and troubleshooting.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run check` | lint, type check and all tests that need no services |
| `npm run test:e2e` | browser tests (needs Supabase and demo data) |
| `npm run db:migrate` / `db:types` | apply migrations / regenerate database types |
| `npm run seed` / `seed:refresh` / `seed:reset` | demo data: create, move to today, start again |
| `npm run demo:reset` | wipe and re-seed the public demo's own project ([docs/deploy-demo.md](docs/deploy-demo.md)) |
| `npm run import:exercises` | add the open exercise library |
| `npm run screenshots` / `record` | retake the pictures above / run the app with sample data for a screen recording ([docs/demo-script.md](docs/demo-script.md)) |
| `npm run ai:smoke` / `video:smoke` | one real request to the model / to Mux; skips without keys and prints no secrets |
| `npm run facts` | recount the numbers above |
| `npm run licences` | regenerate [THIRD_PARTY.md](THIRD_PARTY.md) |
| `npm run check:bundle` | prove no server secret reaches the browser |
| `npm run job:daily` | run the daily job against a running app |

## Deployment notes

Built for Vercel with Supabase: set the variables named in [.env.example](.env.example), choose a Sydney function region,
and set `CRON_SECRET` (`vercel.json` already schedules the daily job). Without it, the job endpoints stay switched off.
Before real clients, read "Before you launch" in [docs/setup.md](docs/setup.md): privacy advice, processors, backups.

**Public demo:** `DEMO_MODE=1` on a separate Supabase project gives visitors "Try as coach" and "Try as client" buttons,
stand-ins for every outside service, blocked account actions, rate limits and a daily reset. Steps and limits:
[docs/deploy-demo.md](docs/deploy-demo.md).

## Food database: TBC

No food database has been chosen yet (licences have to be checked first). Food search uses about 46 approximate,
unverified placeholder foods plus whatever coaches and clients add, and the barcode scanner finds only those. The provider
interface is ready for a real source. Details in [docs/setup.md](docs/setup.md).

## Known limitations and next steps

* Not deployed, no real users, no load testing. Page timings were measured from Australia against a database in Europe.
* The "only tested with a stand-in" table above is the first list of work: one real AI run, one real email, the video flow
  on real Mux and phones.
* No general rate limiting outside demo mode, and anyone can sign up as a coach on a normal deployment.
* Food values are placeholders until a database with a suitable licence is chosen.
* Accessibility is checked automatically (axe) on tested screens; no manual screen reader testing has been done.
* The privacy notice and consent wording have not had legal review.
* Next: deploy the demo, verify the real providers, choose a food database, then live video calls.

## How this was built

Spec-driven development with [Claude Code](https://claude.com/claude-code). I wrote the product briefs and made the product
calls; Claude Code did the implementation, tests and browser checks from them, recording its choices in
[DECISIONS.md](DECISIONS.md) and the plans ([PLAN.md](PLAN.md) onwards). Commits carry a co-author trailer.
<!-- Edit this to match your experience: what you reviewed, tested or changed by hand. -->

## Licence

All rights reserved. The source is available for portfolio review only; see [LICENSE](LICENSE). Third-party work keeps its
own licences: [THIRD_PARTY.md](THIRD_PARTY.md), [NOTICE](NOTICE).
