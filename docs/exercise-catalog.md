# The exercise catalog

Enver has a catalog of 883 exercises, each with two pictures (where it starts and where it ends),
the muscles it works, its equipment, its level, its category and how it is done in a few short
Spanish steps. It is the same for everyone and
holds nothing of anyone: a routine's exercise can link to one (`catalog_id`), and keeps its own
name.

## Where it comes from

- **Source:** [free-exercise-db](https://github.com/yuhonas/free-exercise-db) by yuhonas: the
  exercises as JSON and their photographs.
- **Commit:** `f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5` (27 September 2026).
- **Licence:** the repository is published under the
  [Unlicense](https://github.com/yuhonas/free-exercise-db/blob/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/LICENSE.md),
  a dedication to the public domain.

Enver keeps the source's ids and English names and adds the Spanish names, the Spanish values
for muscles, equipment, level and category, and its own Spanish steps. The source has 876 exercises; the three without
pictures are left out. Ten more, which the source lacks, are Enver's own ("Exercises added to
the source", below).

### What is known about the pictures

- free-exercise-db is itself a reorganisation of
  [wrkout/exercises.json](https://github.com/wrkout/exercises.json), as its README says.
- A dedication like the Unlicense can only cover what its authors had the right to give.
- Neither repository documents where the photographs come from, and that has been asked in
  their own issues: in [free-exercise-db#2](https://github.com/yuhonas/free-exercise-db/issues/2)
  the author answers that he does not know where the images come from or whether they are
  royalty free, and that using them is at one's own risk;
  [free-exercise-db#12](https://github.com/yuhonas/free-exercise-db/issues/12) and
  [free-exercise-db#13](https://github.com/yuhonas/free-exercise-db/issues/13) (open) ask the
  same, and in #13 the author talks about replacing them with placeholders;
  [wrkout/exercises.json#305](https://github.com/wrkout/exercises.json/issues/305) (open) quotes
  that project's contributing guide as saying the images were collected from the internet, and
  a contributor there says he made them himself with 3D software.

The data (names, muscles, equipment, levels) is facts about exercises plus Enver's own Spanish.
The photographs are the part whose origin is not settled: replacing them would only mean new
files under `frontend/public/exercises/` with the same paths.

## What is in the repository

| File | What it is |
| --- | --- |
| `frontend/scripts/exercises.mjs` | The script (`make exercises`): downloads the source at the commit above and writes the two below. The commit, the size of the pictures and the Spanish tables for muscles, equipment, level and category are at its top. |
| `frontend/scripts/exercises-es.json` | The Spanish name of each exercise, by id, as a gym in Spain says it. Written by hand. |
| `frontend/scripts/exercises-steps-es.json` | How each exercise is done, by id: 2 to 4 Spanish steps (below). Written by hand. |
| `frontend/scripts/exercises-common.json` | The exercises anyone does in a gym, by id, the most common first ("Common exercises", below). Written by hand. |
| `frontend/scripts/exercises-added.json` and `frontend/scripts/exercises-added/<id>/` | The exercises the source lacks, in its shape, and their original pictures ("Exercises added to the source", below). Written by hand. These five are the only inputs that are not the source. |
| `backend/src/enver/exercises.json` | The catalog, generated: one exercise per line. `GET /api/exercises` serves it and the MCP tool `search_exercises` searches it (`src/enver/exercises.py`). |
| `frontend/public/exercises/<id>/<n>.webp` | The pictures, generated: WebP, at most 680 pixels on their longest side, served by the visor at `/exercises/<id>/<n>.webp`. About 23 MB in all; a test keeps them under 25 MB. |

## Common exercises

The source orders nothing by how often an exercise is done: a search for "press" would show the
JM press before the bench press. `exercises-common.json` lists, by hand, the 60 to 90 exercises
anyone does in a gym, the most common first; the script gives each its place (`common_rank`, 1
the first; null for the rest). A search puts them first within the same match of the text
(`exercises.search` in the backend, `catalog.ts` in the visor, in the same order), and the visor
shows them, with their pictures, before anything is typed. `backend/tests/exercise_search.json`
holds what a search must show first, checked by pytest and by Vitest; add a case there when the
list changes. Change the list, then `make exercises`.

Singular and plural find the same ("abdominal" and "abdominales", "talón" and "talones"): a plural
is cut down to its singular for a stem of four letters at least, and only where Spanish forms one
(a vowel before the "s", a consonant before "es"), so "press", "tríceps" and "pies" stay as they
are. A word that is a muscle the exercise mainly works or its equipment ("gemelos", "mancuerna")
also matches, and puts the common exercises of that group first.

## Exercises added to the source

free-exercise-db is a gym's catalog, with equipment: it lacks very usual exercises done without
weights, or has them only with a bar or dumbbells. These are written by hand, in the source's own
shape, in `frontend/scripts/exercises-added.json`, with their original pictures in
`frontend/scripts/exercises-added/<id>/`:

- `Enver_Wall_Sit`: Sentadilla isométrica en pared.
- `Enver_Wall_Sit_With_Ball`: Sentadilla isométrica en pared con fitball.
- `Enver_Half_Squat`: Media sentadilla sin peso.
- `Enver_Reverse_Lunge`: Zancada atrás sin peso.
- `Enver_Step_Up`: Subida al escalón sin peso.
- `Enver_Calf_Raise`: Elevación de talones de pie sin peso.
- `Enver_Side_Lunge`: Zancada lateral sin peso.
- `Enver_Plank_Leg_Raise`: Plancha con elevación de pierna.
- `Enver_Single_Leg_Squat_To_Bench`: Sentadilla a una pierna hasta un banco.
- `Enver_Walking`: Caminar.

- **Ids.** They start with `Enver_`, which the source never uses: `make exercises` stops if the
  source ever brings one, so a newer commit can never take an id a routine links to.
- **Names and steps** are in `exercises-es.json` and `exercises-steps-es.json`, like every other
  exercise's, under the same rules.
- **Pictures.** Each is a drawing made for Enver, all in one style: one neutral figure (no face,
  no clothes, no equipment unless the name says so) in flat strokes, the side nearest to the eye
  light (`#EDEBE6`) and the far side grey (`#9EA6B2`), on a dark slate background (`#2F3542`),
  with the floor and anything the exercise uses (a wall, a step, a bench, a fitball) in a lighter
  slate. Dark, because the catalog's photographs mostly are: the same file sits next to them in
  light and in dark mode, and a pale one was the brightest thing on a dark screen. The figure
  stands out from the background by 10:1 (its far side by 5:1), and a picture's mean luminance is
  about 0.1.
  - The figure and everything it uses fit whole inside 680×510, the 4:3 of every frame of the
    visor, at the same place and size in both pictures, so that nothing jumps when they
    alternate. The lists show the last picture as small as 57×43: it is the one that says the
    exercise (heels up with the hands on a wall, a leg on its way up a step…).
  - Every supporting foot touches its floor, step or bench (and the glutes the bench, the
    forearms the floor), and no limb goes into a prop.
  - The guided workout's "Cómo se hace" button no longer covers the picture (it sits beside the
    name or the figures), so a drawing may use the whole frame. The drawings were made when it
    covered the bottom right corner (from x 353 and y 343 of 680×510 at the smallest phone), and
    `draw.py` still keeps the feet and what the exercise uses left of that corner where the pose
    allows it; two poses are too long for that and are drawn as large as they read well, as far
    left as they fit (the plank, and the single-leg squat to a bench).
  - `frontend/scripts/exercises-added/draw.py` draws them all (`python3
    frontend/scripts/exercises-added/draw.py frontend/scripts/exercises-added`): the figure's
    sizes and colours, each pose, and the checks above, which stop it. A test runs it and
    compares what it draws with the SVGs in the repository. To change a drawing, change its pose
    there, run it and then `make exercises`.
  - The script reads JPEG and PNG too, for a photograph whose licence allows it; a picture of
    unclear origin is never added.

Where each added picture comes from, its author and its licence (a test checks that every one has
its row):

| Picture | Origin | Author | Licence |
| --- | --- | --- | --- |
| `Enver_Wall_Sit/0.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Wall_Sit/0.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Wall_Sit/1.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Wall_Sit/1.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Wall_Sit_With_Ball/0.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Wall_Sit_With_Ball/0.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Wall_Sit_With_Ball/1.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Wall_Sit_With_Ball/1.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Half_Squat/0.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Half_Squat/0.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Half_Squat/1.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Half_Squat/1.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Reverse_Lunge/0.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Reverse_Lunge/0.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Reverse_Lunge/1.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Reverse_Lunge/1.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Step_Up/0.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Step_Up/0.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Step_Up/1.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Step_Up/1.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Calf_Raise/0.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Calf_Raise/0.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Calf_Raise/1.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Calf_Raise/1.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Side_Lunge/0.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Side_Lunge/0.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Side_Lunge/1.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Side_Lunge/1.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Plank_Leg_Raise/0.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Plank_Leg_Raise/0.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Plank_Leg_Raise/1.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Plank_Leg_Raise/1.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Single_Leg_Squat_To_Bench/0.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Single_Leg_Squat_To_Bench/0.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Single_Leg_Squat_To_Bench/1.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Single_Leg_Squat_To_Bench/1.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Walking/0.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Walking/0.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `Enver_Walking/1.svg` | [Drawn for Enver](../frontend/scripts/exercises-added/Enver_Walking/1.svg) | Enver's contributors | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

## How it is done

Each exercise has 2 to 4 steps, read on a phone in the gym when the two pictures are not
enough. They summarise the source's English instructions and say what the pictures show; where
the two disagree, the pictures win. The rules, which `make exercises` and
`backend/tests/test_exercise_steps.py` check where they can:

- Each step is one sentence of at most 110 characters, ending in a full stop, in the imperative
  of «tú» and the Spanish of Spain («Túmbate en el banco con los pies en el suelo.»).
- The first is where it starts (the first picture); then the movement (the second) and the way
  back; at most one key that avoids the usual mistake (espalda recta, codos pegados).
- No filler (repetitions, breathing, what the exercise is good for), no variants, never the
  exercise's name, and no adjective that gives the person a gender («Siéntate…», not
  «Sentado…»).
- One vocabulary, the catalog names': barra, barra Z, mancuernas, kettlebell, polea (with its
  agarre, cuerda or barra), multipower, bandas elásticas, fitball, balón medicinal, rodillo,
  banco plano / inclinado / declinado / Scott, rack, disco, cajón, paralelas; agarre prono /
  supino / neutro; túmbate boca arriba / boca abajo, a cuatro patas, posición de plancha.

Some pictures of the source are odd, and the steps follow what they show: in `Plank` the first
picture is the kneeling position before the plank; in `High_Cable_Curls` both show a curl lying
on a bench under a high pulley; in six exercises (`Brachialis-SMR`, `One_Arm_Against_Wall`,
`Reverse_Grip_Bent-Over_Rows`, `Seated_Floor_Hamstring_Stretch`,
`Standing_Hamstring_and_Calf_Stretch`, `The_Straddle`) both pictures are the same.
In about 2–3 % of the exercises the first picture is the end of the movement, not its start
(seen: `Dips_-_Triceps_Version`, `Cable_One_Arm_Tricep_Extension`, `Suspended_Push-Up`,
`Tricep_Dumbbell_Kickback`, `Lying_Supine_Dumbbell_Curl`, `Standing_Dumbbell_Upright_Row`,
`Dumbbell_One-Arm_Upright_Row`): the
steps start from the real starting position, so a screen that pairs the first step with the first
picture shows them out of step there.

`GET /api/exercises` carries the steps (about 0.2 MB more, a small part of that compressed): the
visor keeps the catalog on the device, so the steps are there without coverage too. The MCP tool
`search_exercises` adds them only when asked (`steps`), so that choosing exercises stays short.

## Running it

`make exercises` keeps the pictures that are already there and only writes the catalog again,
in a second: changing a Spanish name re-encodes nothing. It encodes the pictures that are
missing, and `make exercises ARGS=--pictures` encodes them all again (after changing the size or
the quality at the top of the script). It builds the new pictures in a folder of its own and
writes the catalog last, so a run that stops halfway leaves the repository as it was (the
leftover folder, ignored by git, is removed by the next run).

## Caching

Phones keep the pictures for 30 days without asking again (`Cache-Control` in `vercel.json`,
the `frontend` service), which matters in a gym with poor coverage. A picture that changes
keeps its address, so a phone that has the old one shows it until it expires. That is harmless
when the same photograph is only re-encoded. When a picture must change at once, give the
pictures new addresses (for example a folder `exercises/v2/` in the script and in the catalog's
`images`), and the old ones stop being asked for.

The pictures of the exercises added to the source do that by themselves: each is named after its
original (`<n>-<the first 8 hex of the SVG's SHA-256>.webp`), so a drawing that changes gets a
new address and the old file leaves the repository. A phone that still has yesterday's catalog
asks for the old addresses: it shows the old drawing if it kept it, or the neutral icon if not,
until it asks for the catalog again, which the visor does at most once a day (`useCatalog.ts`).

`GET /api/exercises` is the same for everyone and changes only with a deploy: the browser keeps
it for a day, privately (`private`: no shared cache stores it, and it still needs a session).

The generated files are never edited by hand: change the script, the Spanish names or the steps and run
`make exercises` again (it needs the network to reach `raw.githubusercontent.com`, and, to encode
pictures, the Chrome of Playwright; with `FREE_EXERCISE_DB=<a checkout of the source>` it reads
from disk instead).
What it downloads is only data: the exercises' JSON and JPEG photographs, which Chrome decodes
and encodes again as WebP.

## Moving to a newer commit

Change `COMMIT` in the script and run it. It stops if the source brings a muscle, an equipment, a
level or a category its tables do not have, or an exercise without a Spanish name: add them
(`src/enver/exercises.py` lists the same values as types). It also stops if an exercise of the
current catalog would go away: routines may link to it, and saving one would then be refused.
Decide what to do with those links before going further.

Chrome's WebP encoder changes between versions: running the script again with another Chrome
gives the same catalog, but pictures that are not byte for byte the same (and a large diff).
