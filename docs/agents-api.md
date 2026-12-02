# Using Enver from a script or a coding agent

Everything the visor does goes through the API under `/api`, and anything else can use it too: a
shell script, a shortcut on a phone, or a coding agent (Claude Code, Codex…) that you ask to
"apunta un gasto de 12 € en la frutería" or "ponme lentejas el martes a mediodía".

## A key

A program signs in with an API key, which acts as one user and can be revoked at any time:

```bash
cd backend
uv run enver api-keys create --email you@example.com --name my-agent   # printed once: store it
uv run enver api-keys list --email you@example.com
uv run enver api-keys revoke --id <id>
```

Against production, run the same commands with `DATABASE_URL` set to the production database.
Keep the key out of the repository and out of chat transcripts: an environment variable or a
secrets manager.

```bash
export ENVER_URL=https://your-enver.example      # http://127.0.0.1:8000 locally
export ENVER_API_KEY=…                           # the key printed by `api-keys create`
curl -s -H "Authorization: Bearer $ENVER_API_KEY" "$ENVER_URL/api/today"
```

## The contract

- `backend/openapi.json` (also served at `/openapi.json`, with a browsable page at `/docs`) lists
  every route with its fields; the comments on the fields say what they mean.
- A day is `YYYY-MM-DD`, a month `YYYY-MM`, a time `HH:MM`. Money is an integer of cents.
- Lists are read with `GET`, a row is created with `POST` and replaced with `PUT` (send the whole
  row: read it, change it, send it back). A row that is not yours answers 404.
- What exists once per day is addressed by the day, and saving it again corrects it:
  `PUT /api/meals/{day}/{slot}`, `PUT /api/measurements/{day}`,
  `PUT /api/accounts/{id}/values/{day}`, `PUT /api/habits/{id}/checks/{day}`.
- A recipe's quantities are for one serving. A meal for the person alone takes `servings` from
  `portion_factor` in `GET /api/profile`, their own serving size; `GET /api/profile/portion`
  only suggests one, and only the person saves it.
- To repeat a menu: `POST /api/meals/copy` copies chosen days of one week into another, and
  `POST /api/menu-templates/{id}/apply` applies a template; both answer 409 rather than replace
  planned meals unless the body says `"replace": true`.
- `GET /api/today` gathers the day; `GET /api/export` is the whole account.

## Examples

```bash
auth=(-H "Authorization: Bearer $ENVER_API_KEY" -H "Content-Type: application/json")

# An expense of 12,50 € today. Pass "source" so you can tell later who wrote it.
curl -s "${auth[@]}" -X POST "$ENVER_URL/api/transactions" -d \
  '{"day": "2026-12-01", "description": "Frutería", "amount_cents": 1250, "source": "agent"}'

# A task for Friday.
curl -s "${auth[@]}" -X POST "$ENVER_URL/api/tasks" -d \
  '{"title": "Renovar el abono", "due_on": "2026-12-04"}'

# The rent, every month on the 1st: completing it brings the next one.
curl -s "${auth[@]}" -X POST "$ENVER_URL/api/tasks" -d \
  '{"title": "Pagar el alquiler", "due_on": "2027-01-01", "repeat": "monthly"}'

# Physio every Tuesday at 18:30 until June; then this Tuesday's moved to Wednesday at 10:00.
# GET /api/events lists each occurrence with the series' id and `occurs_on`, its day in the
# series: that day names it to move it (PUT) or cancel it (DELETE), the rest stay as they are.
curl -s "${auth[@]}" -X POST "$ENVER_URL/api/events" -d \
  '{"title": "Fisio", "starts_on": "2026-12-01", "start_time": "18:30", "repeat": "weekly", "repeat_until": "2027-06-30"}'
curl -s "${auth[@]}" -X PUT "$ENVER_URL/api/events/7/occurrences/2026-12-08" -d \
  '{"starts_on": "2026-12-09", "start_time": "10:00"}'
# GET /api/events (and /api/today) also brings the events of the person's external calendars
# (Google Calendar and the like, added in Ajustes): those carry `external` (the calendar's id and
# name) and `"id": null`, and are read-only: they change only in the calendar they come from.
# GET /api/calendars says which of them can be read now; it never returns their addresses.

# Tuesday's lunch, from a recipe (find its id in GET /api/recipes) or as free text.
curl -s "${auth[@]}" -X PUT "$ENVER_URL/api/meals/2026-12-01/lunch" -d '{"recipe_id": 3}'
curl -s "${auth[@]}" -X PUT "$ENVER_URL/api/meals/2026-12-01/dinner" -d '{"title": "Cena fuera"}'

# This morning's weight.
curl -s "${auth[@]}" -X PUT "$ENVER_URL/api/measurements/2026-12-01" -d '{"weight_kg": 72.8}'

# A workout that followed a routine (GET /api/routines for its id), with the sets done if the
# person gave them ("sets" is optional; a PUT replaces them whole, so send them back).
# GET /api/routines/{id}/progress says each exercise's last session and how its load moved.
curl -s "${auth[@]}" -X POST "$ENVER_URL/api/workouts" -d \
  '{"routine_id": 1, "day": "2026-12-01", "title": "Fuerza de tren superior", "minutes": 46, "effort": 7,
    "sets": [{"exercise": "Press militar", "reps": 10, "load_kg": 12}]}'

# A guideline to keep in view while training, about one routine, until further notice
# ("ends_on": null). GET /api/guidelines says which are in force ("state": "current").
curl -s "${auth[@]}" -X POST "$ENVER_URL/api/guidelines" -d \
  '{"title": "Sin saltos", "starts_on": "2026-12-01", "ends_on": null, "routine_ids": [3]}'
```

## What an agent should keep in mind

- **Read the person's notes first.** Before planning or writing down something personal (a
  week's menu, a workout, a shopping list), read `assistant_notes` in `GET /api/profile`: the
  person writes there, in Ajustes, what an assistant should know (how they eat, how they train,
  what not to assume). Follow it, and ask for whatever it does not settle. Longer context lives
  in notes, one per subject: `GET /api/notes` lists their titles and slugs, and
  `GET /api/notes/{slug}` reads the one the task needs (Markdown). It is their text: never copy
  it into a repository, a commit, an issue or a pull request.
- **Ask before guessing.** Amounts, quantities and dates are the person's: when one is missing
  or ambiguous, ask instead of inventing it.
- **Writing down is not doing.** Recording a movement never moves money and never changes an
  account's value; valuations are entered on their own.
- **Routines are independent.** A workout logs one routine. Logging the gym session says nothing
  about another routine planned the same day, and a paused routine stays paused until the person
  says otherwise.
- **Check what you wrote.** After a change, read it back (`GET /api/today`, the list it belongs
  to) and tell the person what is now recorded.
