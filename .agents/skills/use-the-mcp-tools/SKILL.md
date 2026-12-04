---
name: use-the-mcp-tools
description: >-
  Read or write a person's Enver account through Enver's MCP tools (get_day, add_expense, plan_meal, log_weight…), or connect them to Claude Code, Claude Desktop or Codex. Use it when those tools are available or when asked to connect Enver to an agent; without them, use-the-api does the same over HTTP.
---

# Use Enver's MCP tools

Enver serves its areas as MCP tools at `/api/mcp` of its address, for the owner of the API key
that the client sends. `docs/agents-api.md` ("Through MCP") lists the tools and how to connect
each client; read the rules at its end once. This is the procedure.

## Connecting

1. **Address and key.** The installation's address with `/api/mcp` (locally,
   `http://127.0.0.1:8000/api/mcp` with `make dev`) and an API key of the person in an
   environment variable (`ENVER_API_KEY`; locally, one for the demo account from
   `uv run enver api-keys create --email demo@example.com --name mcp`). If either is missing,
   ask the person; never look for credentials elsewhere, never print the key, never put it in an
   address or a file that is committed.
2. **Add the server** as `docs/agents-api.md` says for the client: Claude Code with
   `claude mcp add --transport http … --header 'Authorization: Bearer ${ENVER_API_KEY}'`,
   Claude Desktop through `mcp-remote`, Codex with `--bearer-token-env-var ENVER_API_KEY`.
3. **Check it.** `claude mcp list` says `Connected` (`codex mcp list` shows it enabled). If it
   does not connect (Claude Code may say it needs authentication), the key is missing, wrong or
   revoked: without a valid one the server answers 401. Say so and stop.

A server added during a session only reaches the next one. **In a cloud session**, use
`use-the-api` instead: the proxy already signs the requests to `ENVER_URL`.

## Using them

1. **Read their notes.** Before planning or writing down something personal (a menu, a workout,
   a shopping list), call `get_assistant_notes` and follow it; `read_note` reads a longer note
   by its slug when the task needs it. Ask for what they do not settle. What you read stays in
   the conversation, never in a repository, an issue or a commit.
2. **Look before writing.** `get_day` for a day, `get_menu` for a week, `search_recipes` for a
   recipe's id, `list_routines` for a routine's id. Use the ids the tools gave you.
3. **Write.** `add_expense`, `add_task`, `add_event`, `plan_meal`, `log_workout`, `log_weight`.
   A day left out is today in the person's time zone; money is an integer of cents; a category
   goes by its name. `plan_meal` takes the person's own serving size unless you pass `servings`
   (multiply it for more people or days); never change `portion_factor`.
   A routine: find each exercise's `catalog_id` with `search_exercises` (so it has its
   pictures), then `create_routine`. To change one, read it with `list_routines` and send
   `update_routine` only the fields that change; `exercises` replaces the whole list, so send
   every exercise to keep with all its fields as `list_routines` gave them. No tool deletes a
   routine: for that, the person uses the app.
4. **Read the answer.** Each tool answers with what it saved: tell the person, briefly, what is
   now recorded and for which day. A result with `isError` saved nothing and says why (a field,
   a row that does not exist, a category they do not have): correct it or ask.

Rules that never bend:

- **Ask instead of inventing** an amount, a quantity, a date or a time that the person did not
  give and the data does not settle.
- **Writing down is not doing.** An expense never moves money or changes an account's value.
- **Routines are independent.** A workout logs one routine; never mark another as done, never
  unpause a routine, never call a plan medically safe.
- **Update, do not duplicate.** `plan_meal` and `log_weight` correct what the day holds, but
  `plan_meal` replaces a planned meal: not without the person's say. The other tools only add:
  if the task, appointment, expense or workout already exists, do not add it again, and for
  changing or deleting one send the person to the app (or use `use-the-api`).
- **Their data is theirs.** Nothing you read goes into the repository, an issue, a commit or
  another service.
