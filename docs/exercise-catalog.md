# The exercise catalog

Enver has a catalog of 873 exercises, each with two pictures (where it starts and where it ends),
the muscles it works, its equipment, its level and its category. It is the same for everyone and
holds nothing of anyone: a routine's exercise can link to one (`catalog_id`), and keeps its own
name.

## Where it comes from

- **Source:** [free-exercise-db](https://github.com/yuhonas/free-exercise-db) by yuhonas: the
  exercises as JSON and their photographs.
- **Commit:** `f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5` (27 September 2026).
- **Licence:** [Unlicense](https://github.com/yuhonas/free-exercise-db/blob/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/LICENSE.md):
  dedicated to the public domain, both the data and the pictures. Enver keeps the source's ids
  and English names and adds Spanish names and Spanish values for muscles, equipment, level and
  category.

The source has 876 exercises; the three without pictures are left out.

## What is in the repository

| File | What it is |
| --- | --- |
| `frontend/scripts/exercises.mjs` | The script (`make exercises`): downloads the source at the commit above and writes the two below. The commit, the size of the pictures and the Spanish tables for muscles, equipment, level and category are at its top. |
| `frontend/scripts/exercises-es.json` | The Spanish name of each exercise, by id, as a gym in Spain says it. Written by hand: the only input that is not the source. |
| `backend/src/enver/exercises.json` | The catalog, generated: one exercise per line. `GET /api/exercises` serves it and the MCP tool `search_exercises` searches it (`src/enver/exercises.py`). |
| `frontend/public/exercises/<id>/<n>.webp` | The pictures, generated: WebP, at most 680 pixels on their longest side, served by the visor at `/exercises/<id>/<n>.webp`. About 23 MB in all; a test keeps them under 25 MB. |

The generated files are never edited by hand: change the script or the Spanish names and run
`make exercises` again (it needs the network to reach `raw.githubusercontent.com`, and the Chrome
of Playwright; with `FREE_EXERCISE_DB=<a checkout of the source>` it reads from disk instead).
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
