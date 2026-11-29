# Exercise data: where it comes from, and what we did with it

The full exercise library (PLAN-v3 Part 3) comes from the open dataset **free-exercise-db** by yuhonas
(<https://github.com/yuhonas/free-exercise-db>). This page records what we checked before using it.

## Licence

* The repository's licence file (`LICENSE.md`) is **the Unlicense**: "free and unencumbered software released into the public
  domain ... for any purpose, commercial or non-commercial". GitHub's licence detector agrees (SPDX `Unlicense`).
* The dataset is a restructured copy of **wrkout/exercises.json** by Ollie Jennings, which calls itself an "Open Public Domain
  Exercise Dataset" and is also under the Unlicense. Its README points commercial users who want more to wrkout.xyz.
* We read the README's contribution notes ("Contributions are always welcome! Please read the contribution guidelines first");
  the guidelines file is not in the repository, so there are no further terms to follow.
* Dataset used: `dist/exercises.json` at commit `f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5` (27 September 2026), 876 exercises,
  SHA-256 `5bb747e3fc658f095a60dcbf6d53c96627acdcc6ffb6fffde86f7e26995d40bf`. The import reads that exact commit.

## Pictures: imported, with the rights question still open

The Unlicense covers what the repository's authors could dedicate. **Neither repository says who took or drew the exercise
pictures, or whether the person who did agreed to a public-domain dedication.** The README only says a "small number of duplicate
images" exist and credits one favicon (Flaticon). A blanket dedication by someone who may not hold the rights to every picture does
not make each picture public domain, so **the rights to the pictures are unclear**. We have no way to settle that from here.

The owner of this app decided (fixes round 1, item 9) to show them anyway. What was done, so the decision can be reversed:

* `npm run import:exercises -- --images` copies each exercise's pictures into **our own storage** (the public `exercise-images`
  bucket; nothing is hotlinked from GitHub) and records the paths in `exercises.images`. The first picture is the start position and
  the second the end position. It only fills exercises that have none, so an interrupted run carries on when run again.
* The exercise sheet shows them as "Start position" and "End position" with this line under them: *Pictures: free-exercise-db,
  released into the public domain (Unlicense). Who took them is not documented there.*
* **To take them down:** `update public.exercises set images = '{}' where source = 'free-exercise-db' or source = 'builtin';` and empty
  the `exercise-images` bucket. Nothing else depends on them.
* The safest route is still to ask the maintainers where the pictures came from, or to replace them with your own photography.
  Videos are not bundled at all: coaches add their own YouTube or Vimeo links per exercise.

## Switching the pictures on and off: `EXERCISE_IMAGES_ENABLED`

Unset, pictures are **shown in development and hidden in production** (`next start` and any deployment, previews included). `1` shows
them, `0` hides them. Hidden, the exercise sheet is words only: steps, muscles, your cues and video link, and history. The server
sends no picture addresses at all.

The switch hides them in the app. It does **not** remove files: the `exercise-images` bucket is public, so anything imported there
can still be opened by its address.

### Before you set `EXERCISE_IMAGES_ENABLED=1` on a live site

Do one of these first, because as things stand nobody has confirmed you may publish these pictures:

1. **Your own photographs** (or video stills) of each exercise you care about, with written consent from whoever appears in them.
2. **A licensed pack** of exercise pictures or animations whose licence covers commercial use in an app. Keep the licence and the
   receipt, and credit it as it asks.
3. **Diagrams** drawn for you, with the rights assigned to you in writing.

Then replace what is stored:

* Take the dataset's pictures down in the live project: `update public.exercises set images = '{}' where source in ('free-exercise-db', 'builtin');`
  and empty the `exercise-images` bucket.
* Upload yours to that bucket and record their paths in `exercises.images`, start position first and end position second.
* Change the credit line under the pictures (`src/components/training/exercise-sheet.tsx`), which currently names free-exercise-db.
* Do not run `npm run import:exercises -- --images` against the live project again.

A written answer from the maintainers about where the pictures came from and who released them would also settle it. Keep it.

## What the import does

* **876 dataset exercises become 915 in the library.** 66 of them are one of our 105 built-ins under another name (36 by exact name,
  30 by a hand-checked list in `src/lib/exercises/import.ts`): the built-in keeps its id (so programs, sessions, personal records
  and history are untouched) and gains the dataset's steps, level, mechanic and muscles, plus the dataset's name as an alternative
  name. The other 810 are added. None are skipped.
* **Our model.** Muscles map to our twelve groups (lats, middle and lower back to Back, abdominals to Core, traps and neck to
  Shoulders, adductors and abductors to Glutes) and to a finer list for filters and the coming heat map. Their eleven kinds of
  equipment map to our eight (the original wording is kept in `equipment_detail`). Each exercise gets one of seven **types**
  (`weight_reps`, `bodyweight_reps`, `weighted_bodyweight`, `assisted_bodyweight`, `duration`, `distance_duration`,
  `weight_duration`) guessed from its name, equipment and category; a coach can see it and a custom exercise must choose one.
  Of the new ones: 579 weight and reps, 128 time (stretches and holds), 72 bodyweight reps, 20 distance and time, 10 weight and
  time, 1 assisted.
* **Source and licence on every row.** `source` is `builtin`, `free-exercise-db` or `coach`; `license` and `external_id` are stored for
  imported ones. The database refuses a coach claiming the platform's source, licence or external id.
* **Idempotent.** Imported exercises get ids derived from the dataset's own id, every write is an upsert or fills only what is
  empty, and rows that are already right are not written at all. Running it twice changes nothing (tested against the real schema,
  with a fingerprint of the whole library before and after).
* **AU-friendly names.** About 90 built-ins carry everyday names (RDL, bench, OHP, lat pull down, skull crusher, hip thrust...) in
  `src/lib/exercises/aliases.ts`. Search uses them, and the import writes them into the database too.

## Running it

```bash
npm run db:migrate                          # the new tables and columns first
npm run import:exercises -- --dry-run       # what it would do, nothing written
npm run import:exercises                    # text, muscles, names
npm run import:exercises -- --images        # also copy the pictures into your own storage
```

Needs `DATABASE_URL` (the same one `db:migrate` uses). Offline: download `dist/exercises.json` yourself and add `--file path`.

## Names, muscles and common lifts (fixes round 1, item 8)

* **Muscles.** The dataset's own primary muscle is used first, then `src/lib/exercises/curation.ts`: about 185 common lifts whose group
  was checked by hand (six bench press variations were filed under triceps), plus a rule that any bench press that is not a close-grip
  or triceps variation is a chest exercise. A correction moves the primary muscle and keeps the old one as a helper muscle.
* **Names.** Title Case, "DB" and "BB" spelled out, and the implement first when the dataset says which one it is and the name does
  not ("Barbell Bench Press - Powerlifting", "Cable Pallof Press"). Built-in names are never changed.
* **Popular.** Every built-in and every lift in the curated list is flagged `popular` and ranks ahead of look-alikes in search. Only the
  service role can set the flag (a coach cannot promote their own custom exercise).
* To apply this to an existing library: run `npm run db:migrate`, then `npm run import:exercises` (it refreshes the imported rows).
