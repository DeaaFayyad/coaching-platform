# Moving the database to Sydney

Why: the hosted project is in Stockholm (`eu-north-1`). From Australia every database call costs about 400 ms, however small it
is, and a page makes between two and seven of them one after another. The speed round (DECISIONS.md D-206 to D-209) cut how many
there are; this removes what each one costs. The README's setup already says to choose Sydney, so this is putting the project where
it was meant to be.

You do this part yourself: it creates a project in your Supabase account and changes your keys. Nothing below has been run against
a Sydney project, so the timings in step 8 are what to expect, not what was measured.

## What moves, and what does not

A Supabase project cannot change region in place. You create a second project in Sydney and fill it from the repo:

* **Moves by itself:** the whole database structure and every security rule (`npm run db:migrate`), the six storage buckets, the
  live-update setup, the demo people and their history (`npm run seed`), and the exercise library with its pictures
  (`npm run import:exercises -- --images`).
* **Does not move:** anything entered by hand in the old project that is not in `supabase/migrations` or the seed: people who signed
  up, real clients, uploaded photos and videos, the `[e2e]` test rows. Today the old project holds only the demo, so nothing is lost.
  **If real people's data ever goes in before you move, stop and ask me first.** Moving it means copying the auth users (with their
  passwords) as well as the tables and files, which is a different job, and Supabase's own backup-restore options depend on your plan.
* **Everyone signs in again.** Sign-in cookies are named after the project, so the old ones stop working. Invite links minted by the
  old project do not work either; the seed makes a fresh one for Sam Rivera.

## Steps

### 1. Create the Sydney project

At <https://supabase.com/dashboard>: **New project**, any name (say "FitnessApp Sydney"), a database password you store somewhere safe,
and **Region: Oceania, Sydney (ap-southeast-2)**. The region cannot be changed afterwards, so look at it before pressing Create.

### 2. Collect the four values

* **Project Settings → API:** the Project URL, the `anon` key and the `service_role` key.
* **Project Settings → Database → Connection string → URI:** use the *Session pooler* (or *Direct*) string and put your database
  password in it. The pooler's host now contains `ap-southeast-2`; that is how to tell you have the right project.

### 3. Point `.env.local` at it

Keep a copy of the old file first (`cp .env.local .env.local.stockholm`; it is ignored by git). In `.env.local` replace only
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `DATABASE_URL`. Leave `SEED_PASSWORD`,
`CRON_SECRET`, the AI and email values as they are.

### 4. Copy the sign-in settings

In the new project's **Authentication → URL Configuration**, add `http://localhost:3000/auth/callback` to *Redirect URLs* and, when
you have a live address, `<that address>/auth/callback`. Look at the old project's **Authentication → Sign In / Providers → Email**
and **SMTP Settings** and set the new ones the same (*Confirm email*, and your own SMTP provider if you added one). Leave *Allow new
users to sign up* on: coaches register that way, and a direct sign-up gets no profile and so no access.

### 5. Build the database

```bash
npm run db:migrate
```

You should see one "Applying …" line per migration, 29 of them, ending in "Applied 29 migration(s)." This also creates the buckets
`progress-photos`, `message-attachments`, `branding`, `session-media`, `exercise-images` and `request-media`.

### 6. Fill it

```bash
npm run seed
npm run import:exercises -- --images
```

The seed prints a table of counts (no zeros), the demo logins and Sam Rivera's invite link. The import adds the exercise library and
copies each exercise's pictures into the new project's own `exercise-images` bucket. Read `docs/exercise-data.md` if you have
not: the pictures' rights are still unclear, and leaving out `--images` is the other choice.

### 7. Check it works

```bash
npm run dev
```

Sign in as `coach.demo@example.com` and `mia.demo@example.com` (your `SEED_PASSWORD`). Open the coach's Today, Olivia's page, the
inbox, and as Mia the Today page and a workout. Add a photo to a workout and open an exercise sheet to confirm uploads and the
exercise pictures work in the new project. The browser specs (`npm run test:e2e`) also run against whichever project `.env.local`
names, and leave `[e2e]` rows behind; skip them unless you want the check, and run `npm run e2e:cleanup` after.

### 8. Measure it

```bash
npm run build
PERF_LOG=1 npm start -- -p 3101 > server.log
LOAD_BASE_URL=http://localhost:3101 npm run load:times
```

Compare with D-208 (coach Today 0.8 s to first byte and 1.8 s to largest content; client Today 0.45 s and 2.0 s; workout screen
0.44 s and 2.1 s). Each database call should drop from about 400 ms to a few tens of milliseconds from your laptop, and less from a
host in Sydney. `scripts/profile-page.ts` and the `PERF_LOG` log (`src/lib/supabase/perf.ts`) show the per-call times.

### 9. The host

Only once the new project works locally:

1. In Vercel (or wherever the app runs), replace the same four values under Environment Variables. `NEXT_PUBLIC_…` values are
   baked in when the app is built, so **redeploy** after changing them; restarting is not enough.
2. Put the app next to the database. In `vercel.json` add the region (do not do this while the database is still in Stockholm; it
   would make pages slower, not faster):

   ```json
   {
     "regions": ["syd1"],
     "crons": [{ "path": "/api/cron/daily", "schedule": "0 19 * * *" }]
   }
   ```

3. Add `<your live address>/auth/callback` to the new project's Redirect URLs (step 4). The GitHub secrets `APP_URL` and
   `CRON_SECRET` for the daily and hourly jobs do not change unless your live address does.

### 10. Retire the old project

Leave it alone for a few days, then **pause** it (Project Settings → General) rather than delete it. Deleting is permanent and takes
the `[e2e]` rows, the test files and every demo photo with it, which is fine only once you are sure.

## If something goes wrong

* **"Login says it can't reach the service":** one of the four values still points at the old project, or has a stray space or quote.
* **Migrations stop part-way:** each runs in a transaction, so a failed one leaves nothing half-done. Fix the cause and run
  `npm run db:migrate` again; it applies only what is missing.
* **Pictures or uploads fail:** check the bucket exists in **Storage** (step 5 creates it) and that `SUPABASE_SERVICE_ROLE_KEY` is the
  new project's key.
* **Back to the old one:** copy `.env.local.stockholm` over `.env.local`. Nothing in the old project was touched.
