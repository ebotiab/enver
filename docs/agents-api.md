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
- A task is marked done, or open again, with `PUT /api/tasks/{id}/done` and `{"done": true}`:
  only that changes, so nothing edited since you read the task is undone.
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

# A routine whose exercises are linked to the exercise catalog (GET /api/exercises: the same for
# everyone, with each exercise's id, Spanish name, muscles, equipment and pictures). "catalog_id"
# is optional and an id the catalog lacks is refused (422); the name stays the routine's own.
curl -s "${auth[@]}" -X POST "$ENVER_URL/api/routines" -d \
  '{"name": "Fuerza A", "weekdays": [1, 4], "exercises": [
     {"name": "Press de banca", "catalog_id": "Barbell_Bench_Press_-_Medium_Grip", "sets": 4, "reps": "8"},
     {"name": "Sentadilla con barra", "catalog_id": "Barbell_Squat", "sets": 4, "reps": "8"}]}'

# A guideline to keep in view while training, about one routine, until further notice
# ("ends_on": null). GET /api/guidelines says which are in force ("state": "current").
curl -s "${auth[@]}" -X POST "$ENVER_URL/api/guidelines" -d \
  '{"title": "Sin saltos", "starts_on": "2026-12-01", "ends_on": null, "routine_ids": [3]}'
```

## Through MCP: Claude, Codex and other agents

The API also serves its areas as MCP tools (the Model Context Protocol, which Claude Code, Claude
Desktop, Codex and other agents speak), at `/api/mcp` of the same address. An agent then has
named tools, with their arguments described, instead of writing `curl` commands. It signs in
with the same API key, sent in the `Authorization: Bearer` header (never in the address), and
each tool goes through the same route and rules as the API: it acts as the key's owner only.

| Tool | What it does |
| --- | --- |
| `get_day` | What a day holds: events, tasks, habits, meals, routines, weight, the month's spending (`GET /api/today`). |
| `get_menu` | The menu of a week, Monday to Sunday. |
| `get_shopping_list` | The shopping list of a week (`GET /api/shopping/{week}`). |
| `search_recipes` | Recipes whose name or an ingredient contains a text, ignoring case and accents; at most 20. |
| `list_routines` | The training routines, with their ids and each exercise's `catalog_id`. |
| `search_exercises` | The exercise catalog (the same for everyone) by words of the name in Spanish or English, a muscle or the equipment; at most 20. With `steps`, also how each one is done (2 to 4 short Spanish steps). Its ids are what `create_routine` and `update_routine` take as `catalog_id`. |
| `get_assistant_notes` | The person's notes for assistants, their serving size (`portion_factor`) and the list of their context notes. |
| `read_note` | One context note, by its slug. |
| `add_expense` | An expense, with `source: "agent"`; a category by its name. |
| `add_task` | A task, with an optional date and repetition. |
| `add_event` | An appointment, once or repeating. |
| `plan_meal` | The meal of a day and slot; the same day and slot again replaces it. Servings default to `portion_factor`. |
| `log_workout` | A workout of one routine (or none), with optional sets and start and end times. |
| `log_weight` | The weight of a day; the same day again corrects it, keeping the day's waist. |
| `create_routine` | A training routine with its exercises, each linked to the catalog by an optional `catalog_id`; an id the catalog lacks is refused. |
| `update_routine` | A routine by its id (`PUT /api/routines/{id}`): the fields left out keep their value, and `exercises`, when sent, replaces the whole list, each exercise with all its fields as `list_routines` gives them. |

The tools read and add, and `update_routine` changes a routine. None deletes (not a routine
either), and none touches backups, API keys or the profile: to change or delete a task, an
appointment, a movement or a workout, the person uses the app. A day
left out means today in the person's time zone. The server also gives the agent the rules below
when it connects.

To connect a client, export the key where the client runs (`export ENVER_API_KEY=…`) and use
the address of the installation (`http://127.0.0.1:8000/api/mcp` locally, with `make dev`):

- **Claude Code.** The single quotes keep `${ENVER_API_KEY}` as it is: Claude Code reads the
  variable each time it connects, and the key never lands in its configuration.

  ```bash
  claude mcp add --transport http enver https://your-enver.example/api/mcp --header 'Authorization: Bearer ${ENVER_API_KEY}'
  ```

  `claude mcp list` then says `Connected`; add `--scope user` to have it in every project.
- **Claude Desktop.** Its own connectors (Settings → Connectors) sign in with OAuth, which Enver
  does not offer, so it reaches Enver through `mcp-remote`, a small bridge that runs with Node.js.
  In Settings → Developer → Edit Config, add to `claude_desktop_config.json` (the header goes
  without a space after the colon, as `mcp-remote` asks) and restart Claude Desktop:

  ```json
  {
    "mcpServers": {
      "enver": {
        "command": "npx",
        "args": ["-y", "mcp-remote", "https://your-enver.example/api/mcp", "--header", "Authorization:${ENVER_AUTH}"],
        "env": { "ENVER_AUTH": "Bearer your-key" }
      }
    }
  }
  ```

  The key stays in that file, on your computer: keep it out of anything you share.
- **Codex.** Codex reads the key from the variable named in its configuration
  (`~/.codex/config.toml`); `codex mcp list` shows the server.

  ```bash
  codex mcp add enver --url https://your-enver.example/api/mcp --bearer-token-env-var ENVER_API_KEY
  ```

If a client does not connect (Claude Code may say that it needs authentication), the key is
missing, mistyped or revoked: without a valid one the server answers 401. To try it locally: `make demo`, `make dev`, and
a key for the demo account (`uv run enver api-keys create --email demo@example.com --name mcp`
in `backend/`). `backend/src/enver/api/mcp.py` and `mcp_tools.py` are the server and its tools.

## One sentence: the assistant

A script that has a sentence rather than a field for each thing can hand it to Enver's own
assistant, which writes it down with the same tools (an expense, a task, an appointment, a meal,
a workout, a weight) and answers what it saved:

```bash
curl -sS -X POST https://your-enver.example/api/assistant \
  -H "Authorization: Bearer $ENVER_API_KEY" -H "Content-Type: application/json" \
  -d '{"text": "12 euros en la frutería"}'
```

```json
{
  "reply": "Apuntado: 12 € en la frutería, hoy.",
  "changes": [{"kind": "expense", "title": "Frutería", "day": "2026-12-02", "amount_cents": 1200}],
  "conversation": null
}
```

- `changes` is what was saved, as the API saved it; `reply` is the assistant's own words. Show
  both, and trust `changes`: it is empty when nothing was written.
- When the sentence lacks something (an amount, a day), nothing is written: `reply` is a
  question and `conversation` an id. Send the person's answer with it
  (`{"text": "12 euros", "conversation": "…"}`) within a few minutes; an id that is no longer
  waiting answers 409, and the sentence is said again whole.
- The sentence can be said instead: send `{"audio": {"data": "<base64>", "media_type":
  "audio/mp4"}}` in place of `text`. The types are `audio/mp4` (also named `audio/m4a`),
  `audio/webm`, `audio/wav`, `audio/mpeg` (`audio/mp3`), `audio/ogg` and `audio/aac`; the
  recording is up to 1.5 MB, about half a minute, in standard base64 on one line
  (`base64 -w0 nota.m4a`). The answer adds `heard`, what was understood; an empty `heard` means
  there were no words, and nothing ran. The recording is transcribed by the model's provider
  and kept nowhere by Enver. `GET /api/assistant` says whether it listens (`"voice": true`).
- It only adds: to change or delete something, use the routes above.
- The sentence goes to the model the installation uses, so it needs one configured (README,
  "Deploy"): `GET /api/assistant` says whether it is (`{"enabled": true}`), and without it the
  route answers 503. A person has a number of sentences an hour (429 beyond it).

### From an iPhone, with a Shortcut

The Shortcuts app can send a dictated sentence without opening Enver. Create a key for it alone
("A key", above; name it `atajo`), so that it can be revoked on its own, and a shortcut with
these actions:

1. **Dictate Text** (language: Spanish). It is the phone's own dictation: no recording reaches
   Enver or the model's provider, only the text.
2. **Get Contents of URL**: `https://your-enver.example/api/assistant`, method POST, header
   `Authorization` = `Bearer <the key>`, request body JSON with `text` = *Dictated Text*.
3. **Get Dictionary Value** `reply` from the result, and **Show Result** (or **Speak Text**).
   When there is no `reply`, something was refused: show `detail` instead (a key that is not
   valid, too many sentences in an hour, an assistant without a model).

To let it answer a question, add after step 2: **If** the dictionary's `conversation` has any
value, **Ask for Input** with `reply` as the prompt, and repeat step 2 with `text` = the
answer and `conversation` = that value. To see what was saved and not only what the assistant
says, show `changes` too. The shortcut works from the lock screen, the Action button or
"Oye Siri", with the name you give it.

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
