---
name: use-the-api
description: >-
  Read or write a person's Enver account on their behalf through the API — write down an expense, a task, an appointment, a meal, a workout or a weight, or look up their day, menu, shopping list or spending. Use it when asked to "apunta", "anota", "registra" or "mira" something in Enver, not when changing Enver's code.
---

# Use Enver's API for someone

`docs/agents-api.md` has the contract and examples; read it once. This is the procedure.
If Enver's MCP tools are connected (`get_day`, `add_expense`…), `use-the-mcp-tools` uses them
instead.

1. **Where and as whom.** You need the installation's address and an API key of the person
   (`ENVER_URL` and `ENVER_API_KEY` in the environment; locally, `http://127.0.0.1:8000` and a key
   from `uv run enver api-keys create` for the demo account). If either is missing, ask the
   person; never look for credentials elsewhere, and never print the key.
   **In a Claude Code cloud session**, the configured network secret adds the Bearer header to
   requests to the installation. Use `curl -s "$ENVER_URL/api/today"` in that environment
   ([Claude Code cloud sessions](../../../docs/cloud-sessions.md#letting-cloud-sessions-use-your-account)).
   **In Codex Cloud**, send the configured `ENVER_API_KEY` placeholder in the Bearer header.
   The proxy substitutes the secret for the allowed HTTPS host.
   See [Working with Codex](../../../docs/codex.md#optional-service-access).
   If the account request returns 401, report the failed authentication and stop.
   Never ask for, look for or use a database connection instead.
2. **Read their notes.** Before planning or writing down something personal (a menu, a workout,
   a shopping list), read `assistant_notes` in `GET /api/profile` and follow it. For longer
   context (their work, a contract, a plan), list the notes (`GET /api/notes`: titles and slugs)
   and read the one that matters (`GET /api/notes/{slug}`). Ask for what they do not settle.
   What you read stays in the conversation, never in the repository, an issue or a commit.
3. **Look before writing.** `GET /api/today` for the day; the list a row belongs to before
   changing it (`/api/tasks`, `/api/recipes`, `/api/categories` (spending; `?kind=income` for an income's), `/api/routines`, `/api/meals`…).
   Use the ids you read, not guessed ones.
4. **Write.** `POST` creates, `PUT` replaces the whole row (read it, change it, send it back).
   What exists once per day is addressed by its day and saving again corrects it
   (`PUT /api/meals/{day}/{slot}`, `PUT /api/measurements/{day}`). Set `"source": "agent"` on
   movements. Field names, types and limits are in `backend/openapi.json`. A meal planned for
   the person alone takes `servings` from `portion_factor` in `GET /api/profile` (their serving
   size, which only they change); multiply it for more people or days. Never set
   `portion_factor` yourself, not even from `GET /api/profile/portion`: that is a suggestion for
   them to accept in Ajustes.
5. **Read back and report.** Read what you wrote and tell the person, briefly, what is now
   recorded and for which day.

Rules that never bend:

- **Ask instead of inventing** an amount, a quantity, a date or a time that the person did not
  give and the data does not settle.
- **Writing down is not doing.** A movement never moves money or changes an account's value.
- **Routines are independent.** A workout logs one routine; never mark another as done because
  of it, and never unpause a routine or call a plan medically safe.
- **Update, do not duplicate.** If the appointment, task or meal already exists, change it.
  A `PUT` replaces the whole thing: send back every field you read and change only yours
  (a task's `repeat` left out stops it repeating). To mark a task done, do not replace it:
  `PUT /api/tasks/{id}/done` with `{"done": true}` changes only that.
- **Their data is theirs.** Nothing you read goes into the repository, an issue, a commit or
  another service.
