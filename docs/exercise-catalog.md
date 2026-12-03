# The exercise catalog

Enver has a catalog of 873 exercises, each with two pictures (where it starts and where it ends),
the muscles it works, its equipment, its level and its category. It is the same for everyone and
holds nothing of anyone: a routine's exercise can link to one (`catalog_id`), and keeps its own
name.

## Where it comes from

- **Source:** [free-exercise-db](https://github.com/yuhonas/free-exercise-db) by yuhonas: the
  exercises as JSON and their photographs.
- **Commit:** `f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5` (27 September 2026).
- **Licence:** the repository is published under the
  [Unlicense](https://github.com/yuhonas/free-exercise-db/blob/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/LICENSE.md),
  a dedication to the public domain.

Enver keeps the source's ids and English names and adds the Spanish names and the Spanish values
for muscles, equipment, level and category. The source has 876 exercises; the three without
pictures are left out.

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
| `frontend/scripts/exercises-es.json` | The Spanish name of each exercise, by id, as a gym in Spain says it. Written by hand: the only input that is not the source. |
| `backend/src/enver/exercises.json` | The catalog, generated: one exercise per line. `GET /api/exercises` serves it and the MCP tool `search_exercises` searches it (`src/enver/exercises.py`). |
| `frontend/public/exercises/<id>/<n>.webp` | The pictures, generated: WebP, at most 680 pixels on their longest side, served by the visor at `/exercises/<id>/<n>.webp`. About 23 MB in all; a test keeps them under 25 MB. |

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

`GET /api/exercises` is the same for everyone and changes only with a deploy: the browser keeps
it for a day, privately (`private`: no shared cache stores it, and it still needs a session).

The generated files are never edited by hand: change the script or the Spanish names and run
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
