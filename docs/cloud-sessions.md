# Working on Enver from a Claude Code cloud session

For Codex Cloud, follow [Working with Codex](codex.md#codex-cloud).

Claude Code can work on this repository from a session that runs in the cloud
([claude.ai/code](https://claude.ai/code), the Claude apps, or `claude --cloud` in a terminal)
instead of on your computer: you can start a task from a phone and come back to a pull request.
The repository prepares such a session by itself.

## What happens when a session starts

`.claude/settings.json` has a `SessionStart` hook that runs `scripts/cloud-setup.sh`. Outside a
cloud session the script exits at once; inside one it gets the checkout to the point where
`make check` runs:

| On a laptop | In a cloud session |
| --- | --- |
| PostgreSQL 18 in Docker (`docker-compose.yml`) | The image's PostgreSQL, started on the same port (5434) with the same user. It is an older major version (16 when this was written): fine for the tests, and production still runs 18. |
| Playwright downloads its Chromium | The Chrome the image ships (`ENVER_CHROME_PATH`), because Playwright's download hosts are outside the default network allowlist |
| Your npm | npm is updated to 11.x, which `frontend/.npmrc` needs |
| `make setup` by hand | `make setup` run by the script: dependencies, databases, migrations, API types |

The session does not wait for all of that. The hook takes under a second: it sets the variables
the session needs, prints one line saying what this environment gives access to (your account
through `ENVER_URL`, production through Logfire) and leaves PostgreSQL and `make setup` running
in the background, about half a minute. The agent can read the task, the code or your account
meanwhile; before its first `make` or test it runs `bash scripts/cloud-setup.sh --wait`, which
waits for that part and prints its result. If the result says "NOT fully ready", it lists what
failed and keeps the full log in `/tmp/enver-cloud-setup.log`: fixing that comes before the task.

The rest of the time "Initialize session" takes (starting the container, cloning the
repository) is the platform's and does not depend on this repository.

## What a cloud session does not have

- **Your private notes and the database.** `CLAUDE.local.md`, the production connection strings
  and anything else that is not in the repository stay on your computer. A cloud session never
  connects to the production database: it works with the demo data (`make demo`), and it reaches
  your real account only through the app's API, and only if you give it a key (below).
- **The `gh pr` and `gh issue` commands.** They use an API the session's GitHub access does
  not allow. Use the REST API through `gh api` (the `ship-a-change` skill shows how).
- **Docker and a way to run several long services.** `make dev` works; commands that take longer
  than a couple of minutes should run in the background.

## One-time set-up (the owner)

1. Open [claude.ai/code](https://claude.ai/code) and connect GitHub with access to this
   repository (the Claude GitHub App, or `/web-setup` from a terminal).
2. The default environment is enough: network access "Limited" with package managers allowed.
   Optional: add `cdn.playwright.dev` and `playwright.download.prss.microsoft.com` to the
   environment's allowed domains if you prefer Playwright's own browser.
3. Never put the database connection string or a deploy token in the environment: a cloud
   session does not need them. The one thing it may get is an API key for your account, as a
   network secret (next section).

## Letting cloud sessions use your account

So that you can ask a cloud session for things in your own Enver ("prepárame el menú de esta
semana", "apunta 12 € en la frutería"), give its environment your installation's address and an
API key. The key goes in as a **network secret**: the cloud's proxy adds it to the requests for
your host after they leave the session, so the key itself is never inside the session, where a
command could read it.

1. Create a key for your account, against your production database (it is printed once):
   `uv run enver api-keys create --email you@example.com --name cloud-sessions` in `backend/`,
   with `DATABASE_URL` set to the production database.
2. In claude.ai/code, open the environment's settings (the environment selector under the
   message box, then the settings icon of the environment). Use an environment only for this
   repository: every session that runs in it gets this access.
3. **Network secrets → Add secret**: type *Bearer*, allowed website your installation's host
   (`your-enver.vercel.app`), header `Authorization` with prefix `Bearer`, and the key as the
   value. Listing the host here also lets sessions reach it.
4. **Environment variables**: `ENVER_URL=https://your-enver.vercel.app`. The address is not a
   secret; it tells the session where your installation is and that it may use it.

What this gives a session is exactly what the app gives you: your data through `/api`, with the
same validation, and nothing else. It is not a database connection, and it should never be
one: a connection string in the environment could be read by any command and bypasses every
rule the API keeps. To take the access away, revoke the key (`enver api-keys list` and
`enver api-keys revoke --id …`) or remove the network secret.

The session knows nothing about you that is not in your account: write what an assistant should
know (how many people you cook for, which days, what you like) in Ajustes, "Notas para
asistentes", and it reads it from `GET /api/profile`; or say it in the task.

Longer personal context (your work and its schedule, a contract, a plan, the decisions you have
taken) goes in **context notes**: Ajustes, "Notas de contexto", one note per subject with a short
stable identifier (its slug). A script can keep one up to date from a file of yours with
`PUT /api/notes/{slug}`. They are data of your account like any other: they stay in your
database, enter your copies, and never the repository.

### What a session does with the notes

When a task depends on the owner's personal data or preferences (planning their week, their
meals or training, anything about their work or money), a session:

1. lists the notes, `GET /api/notes` (titles, slugs and dates only, no text);
2. reads the one that matters, `GET /api/notes/{slug}`, and the profile's `assistant_notes`;
3. asks for what they do not settle instead of assuming.

What it reads stays in the conversation. It never copies a note's content, or a paraphrase of
it, into the repository, an issue, a commit, a pull request, a test or the demo data.

## Letting cloud sessions see production

Logfire is what lets an agent see what production is doing (README, "Deploy"). On your computer
the Logfire MCP server signs in through the browser the first time (`/mcp` in Claude Code). A
cloud session cannot do that, so it uses a Logfire **API key**, again as a network secret:

1. In Logfire, the project's Settings → API Keys → New API Key, with the scopes `project:read`
   (queries) and `project:read_alert` (issues). Read-only: a session never needs more.
2. In the environment's **Network secrets → Add secret**: type *Bearer*, allowed website your
   region's Logfire host (`logfire-eu.pydantic.dev` or `logfire-us.pydantic.dev`), header
   `Authorization` with prefix `Bearer`, and the key as the value.
3. If your project is in the US region, also add the environment variable
   `LOGFIRE_MCP_URL=https://logfire-us.pydantic.dev/mcp` (`.mcp.json` defaults to the EU one).

With that, a session can answer "is the new commit live and without errors?" and "what failed
at 21:40?" by looking, and so can a session on your computer.

The same key also serves `enver obs status`, which `ship-a-change` runs after a merge: nothing
more to add. The command needs a read token to start, but the proxy replaces the
`Authorization` of every request to Logfire with the key above, so `scripts/cloud-setup.sh` sets
`LOGFIRE_READ_TOKEN` to a placeholder (`pylf_v1_eu_placeholder`, or `_us_` in the US region)
once it has checked that Logfire answers with it. Do not save a real read token in a cloud
environment: the proxy would replace it anyway.

## From a Claude Project

A [Claude Project](https://code.claude.com/docs/en/claude-projects) is one conversation that
turns what you write into threads: each thread is a cloud session with its own branch and pull
request. Its threads read `AGENTS.md` and the skills like any cloud session, with three
differences that this repository already takes care of:

| In a cloud session you start | In a project's thread |
| --- | --- |
| The `SessionStart` hook runs `scripts/cloud-setup.sh` | No hook of the repository runs. `bash scripts/cloud-setup.sh --wait`, which the agent runs before its first `make` anyway, does the whole set-up there, and again when the machine was paused and PostgreSQL is gone |
| The hook gives the session's variables to every command | The script keeps them in `/tmp/enver-cloud-env.sh` and says so. `make` reads the file by itself; another command that needs them starts with `. /tmp/enver-cloud-env.sh &&` |
| Logfire comes from `.mcp.json` | `.mcp.json` is not loaded: Logfire comes from the Logfire connector of your claude.ai account. `enver obs status` still uses the environment's network secret |

The environment (network access, variables, network secrets) is chosen per project, in
**Project settings → Environment**, and every thread of the project gets it. That makes it the
one real boundary you have, so use two projects, not one:

- **One to develop Enver.** This repository, and an environment *without* the key of your
  account: its threads run the code and its dependencies, and work with `make demo`. Logfire is
  enough to see production.
- **One to use your account** ("prepárame el menú de la semana"). An environment with the key
  as a network secret and `ENVER_URL` ("Letting cloud sessions use your account", above). Add
  this repository so that its threads have the `use-the-api` skill and the contract, and tell
  them never to commit, push or open an issue: what they read is yours and the repository is
  public.

Each project also has its own memory, which Claude writes as it works: with two projects, what
it learns about you never sits next to the threads that write code.

**Project instructions** (Project settings → General) reach every thread and the conversation.
Keep them short and do not repeat `AGENTS.md`, which the threads read anyway. What belongs
there is what only you can decide:

- For the development project: where the work comes from (the issues you name; an idea becomes
  an issue first), how many threads at once (`AGENTS.md` says two, and only one with a
  migration), which model for which level of issue, what waits for your yes before merging (a
  change you want to see first), which connectors a thread may use, and that the project's
  memory never holds personal data.
- For the account project: that it never changes the repository, what it may write without
  asking (what only adds) and what it shows you first (what replaces something, or many rows at
  once), which connectors it may read, and how to end (what is now recorded, and for which day).

A question that one request answers ("¿qué hay para cenar?") is quicker in the app, or from an
agent on your computer with the MCP server: a thread takes about a minute to start.

## Starting a session

- **From the browser or the phone**: claude.ai/code, choose this repository and the `main`
  branch, pick the model and effort the issue recommends (`AGENTS.md`, "Issues"), and write the
  task.
- **From a terminal**, inside the repository, with everything pushed:
  `claude --cloud "Resuelve la issue 14 siguiendo AGENTS.md"`.
- **To continue on your computer**: `claude --teleport` (or `/teleport` in a session) brings a
  cloud session's branch and conversation down.

A good task for a cloud session names one issue and nothing else: the issue has the what and
the rules, `AGENTS.md` has the how.

## How a cloud session ends

It pushes its branch, opens a pull request, waits for the CI and merges it when the checks
pass; the deploy workflow then migrates and deploys, and the session confirms that production
serves the new commit. One thing waits for you: a migration that deletes or rewrites existing
data. The session says so on the pull request and stops, because merging runs it on your real
data.

This is fast and it is only as safe as the checks: protect `main` so that GitHub itself refuses
a merge while `Backend` or `Frontend` is failing (README, "Deploy"), and keep the tests honest.
