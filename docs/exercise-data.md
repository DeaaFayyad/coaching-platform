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

## Pictures: provenance is NOT documented, so we import text only

The Unlicense covers what the repository's authors could dedicate. **Neither repository says who took or drew the exercise
pictures, or whether the person who did agreed to a public-domain dedication.** The README only says a "small number of duplicate
images" exist and credits one favicon (Flaticon). A blanket dedication by someone who may not hold the rights to every picture does
not make each picture public domain.

So, as the brief asked when image rights look unclear:

* `npm run import:exercises` imports **text only**: names, muscles, equipment, level, force, mechanic, category and the written steps.
* The `exercises.images` column, the public `exercise-images` bucket and the picture strip in the exercise sheet are all built and
  tested, and sit empty. Nothing is hotlinked.
* **To turn pictures on** (your call, once you are comfortable with their provenance): `npm run import:exercises -- --images`. It
  copies each picture into your own storage, never links to GitHub, and only fills exercises that have none.
* If you would rather be sure, ask the maintainers where the pictures came from, or replace them with your own photography.
  Videos are not bundled at all: coaches add their own YouTube or Vimeo links per exercise.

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
npm run import:exercises                    # text only
```

Needs `DATABASE_URL` (the same one `db:migrate` uses). Offline: download `dist/exercises.json` yourself and add `--file path`.
