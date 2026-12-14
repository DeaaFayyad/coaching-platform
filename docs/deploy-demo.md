# Deploying the public demo

A hosted copy that anyone can try, holding only made-up data. Nothing here has been deployed yet: these are the steps for
you to run.

**The one rule:** the demo gets its **own Supabase project**. Never point demo mode at a project that holds a real person's
data. `npm run demo:reset` deletes everything in the project it is pointed at.

## What demo mode changes (`DEMO_MODE=1`)

| Area | In the demo |
| --- | --- |
| Signing in | Two buttons, "Try as coach" and "Try as client". No email, no password. Password login, sign-up, password reset and invite pages are closed. |
| Who can hold a session | Only the seeded `*.demo@example.com` people. |
| Banner | "Demo with fictional data. Nothing here is real." on every page. |
| AI, video, transcripts | Stand-ins with made-up output. Real keys are ignored even if set. |
| Email | None is sent. (The app has no push notifications.) |
| Blocked | Adding or inviting clients, changing or resetting a password, deleting an account, uploading a logo. |
| Uploads | Photos 3 MB, workout and request videos 10 MB, review recordings 25 MB and 2 minutes. |
| Rate limits | Per visitor and overall, on sign-in, AI, video, uploads, export and saving (`src/lib/demo/policy.ts`). |
| Exercise pictures | Off. |

The list of blocked actions and limits lives in one file, [src/lib/demo/policy.ts](../src/lib/demo/policy.ts).

## What it does not protect against

Say these out loud before you share the link.

* **Visitors share two accounts.** What one types or records, the next can see, until the daily reset.
* **A visitor's browser holds a real session** for a demo person, so someone technical can call Supabase directly and skip
  the app's blocks and rate limits. They are held by row-level security (they reach only what that demo person can), the
  bucket size limits, sign-ups being off, and the daily reset. They cannot reach anyone real, because there is nobody real
  in the project.
* **Someone could leave something unpleasant** in a note or a video. Run the reset by hand (Actions > Demo reset > Run
  workflow) to clear it.

## 1. Create the demo Supabase project

1. At supabase.com, create a **new** project in **Sydney (ap-southeast-2)**. Name it so it cannot be mistaken, e.g.
   `fitnessapp-demo`.
2. **Authentication > Sign In / Providers:** turn **off** "Allow new users to sign up". Leave the **Email** provider on (the
   demo buttons use a one-time token) and leave "Confirm email" on.
3. **Storage > Settings:** set the global upload file size limit to 30 MB.

## 2. Set up its database and data, from your machine

Create `.env.demo` in the project folder (it is git-ignored, like every `.env*` file) with the **demo** project's values:

```
DEMO_MODE
DEMO_PROJECT_HOST            # the host part of NEXT_PUBLIC_SUPABASE_URL, e.g. abcd.supabase.co
NEXT_PUBLIC_SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
DATABASE_URL                 # only for the migration step
```

(Names only above: write each as `NAME=value`.) Then:

```bash
npx tsx --env-file=.env.demo scripts/db-migrate.ts
```

```bash
npm run demo:reset
```

The second command limits the upload buckets, seeds the fictional coach and clients, and adds a sample video review. It
refuses to run unless `DEMO_MODE=1`, `DEMO_PROJECT_HOST` matches the address, and every account in the project is an
`@example.com` one.

Do **not** run `npm run exercises:import` against the demo: the pictures' photographers are not documented
([exercise-data.md](exercise-data.md)). The migrations already create a usable exercise library.

## 3. Deploy to Vercel

1. Import the GitHub repository as a new project (framework: Next.js; Node 24).
2. **Settings > Functions:** region **Sydney (syd1)**.
3. **Settings > Environment Variables** (Production), from the demo project:

| Name | Value |
| --- | --- |
| `DEMO_MODE` | `1` |
| `NEXT_PUBLIC_SUPABASE_URL` | demo project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | demo project anon or publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | demo project service role or secret key |
| `NEXT_PUBLIC_APP_URL` | the deployed address |
| `NEXT_PUBLIC_APP_NAME` | the name to show |
| `CRON_SECRET` | a new value: `openssl rand -hex 32` |

Leave **unset**: `ANTHROPIC_API_KEY`, every `MUX_*`, `ASSEMBLYAI_API_KEY`, `RESEND_API_KEY`, `DATABASE_URL`,
`SEED_PASSWORD`, `EXERCISE_IMAGES_ENABLED`.

4. Deploy, then add `<address>/auth/callback` under Supabase > Authentication > URL Configuration > Redirect URLs, and set
   the Site URL to the address.

## 4. Scheduled jobs

* **The daily job** (check-ins, risk scores, summaries) is scheduled by `vercel.json` and runs once `CRON_SECRET` is set.
* **The daily reset** is [.github/workflows/demo-reset.yml](../.github/workflows/demo-reset.yml). In the GitHub repository,
  under Settings > Secrets and variables > Actions, add:
  * variables: `DEMO_RESET_ENABLED` = `true`, `DEMO_PROJECT_HOST`
  * secrets: `DEMO_SUPABASE_URL`, `DEMO_SUPABASE_SERVICE_ROLE_KEY`

  Then run it once by hand (Actions > Demo reset > Run workflow) and check it succeeds.

A free Supabase project pauses after about a week without traffic; the daily reset normally keeps it awake.

## Pre-deploy checklist

- [ ] The Supabase project is new, demo only, in Sydney.
- [ ] Sign-ups are off in that project.
- [ ] `npm run demo:reset` has run against it successfully.
- [ ] `npm run check` and `npm run check:bundle` pass.
- [ ] No AI, Mux, transcription or email keys are set on the host.
- [ ] The reset workflow's variables and secrets point at the demo project, not your development one.

## Check the live demo

- [ ] The banner shows on every page.
- [ ] "Try as coach" and "Try as client" both work, in a private window.
- [ ] `/signup` and `/forgot-password` send you back to the sign-in page.
- [ ] "Add client" is refused with a plain message.
- [ ] The sample review plays for the client (Mia), with captions and chapters.
- [ ] Recording a short review as the coach uploads and plays back. This is the one path that could not be tried before
      deploying, because it needs the demo project's storage.

Then put the address in the README, at the `demo-links` line.
