# Enver

A private personal hub for your agenda, training, meals and money, in one web app.

Enver is the app one person opens several times a day, mostly on a phone: what today holds, what
to train, what to cook and buy, where the money goes. The interface is in Spanish.

| Area | What it keeps |
| --- | --- |
| **Hoy** | The day as a line: appointments and meals in order, what to train, what is pending, the daily habits, and a glance at weight and the month's spending. |
| **Agenda** | The week with its plans, tasks with due dates, habits. |
| **Deporte** | Routines with their exercises, each planned and logged on its own (pausing one never touches the others), the workouts done, weight and waist over time. |
| **Comida** | Recipes, the week's menu, the pantry, and a shopping list computed from the menu minus the pantry. |
| **Dinero** | Accounts with their value over time (net worth), movements, categories and monthly budgets, fixed expenses, subscriptions and planned income in their months, the year planned against real, and savings goals. |

A button that is always there, **Añadir**, writes down a task, an appointment, an expense, a
workout or a weight in a few seconds.

<p align="center">
  <img src="docs/screenshots/hoy-movil.png" width="24%" alt="Hoy: the day as a line, what to train and what is pending" />
  <img src="docs/screenshots/compra-movil.png" width="24%" alt="Comida: the shopping list computed from the week's menu" />
  <img src="docs/screenshots/cuerpo-movil.png" width="24%" alt="Deporte: weight over time against a target" />
  <img src="docs/screenshots/hoy-movil-oscuro.png" width="24%" alt="Hoy, in the dark theme" />
</p>

Every screenshot here shows the demo account, which is made-up data (`make demo`). There are
more, screen by screen, in [docs/tour.md](docs/tour.md).

It installs on a phone like an app: on an iPhone, open your installation in Safari, then Share
and "Add to Home Screen"; on Android, Chrome's menu and "Install app". It then opens full
screen from its own icon, and without a connection too: it shows what it last showed, and what
you tick there (a task, a habit, the shopping list in the supermarket) is sent when the
connection is back.

## One person, one private installation

Enver is meant to be deployed by the person who uses it: your own copy, your own database, your
own address, with nobody else in it. There is no public instance to sign up to.

- **Private by construction.** Every screen and every API route is behind sign-in, there is no
  sign-up page (accounts are created from the server's command line), and the pages ask search
  engines not to index them.
- **Free to run for one person.** The deploy target is Vercel for the app and Neon for the
  database, both with free plans that fit a personal installation. [Deploy](#deploy) lists the
  one-time steps.
- **Try it first on your computer** with `make setup && make demo && make dev`: a complete app
  with made-up data, nothing in the cloud.

## The code is public, the data is not

Nothing personal lives in this repository: no names, no balances, no schedules, no recipes. Every
row in the database belongs to a user, and the code only knows how to store and show it.

- **Your data is in your database.** Locally a PostgreSQL container; in production a private
  database (Neon) whose connection string is a secret of the deployment.
- **Several people, one installation, nothing shared.** Each person has an account and sees only
  their own rows; `backend/tests/test_isolation.py` checks it for every resource. Or each person
  deploys their own copy: both work.
- **Your data leaves when you want.** *Ajustes → Descargar una copia* (or `enver data export`)
  writes the whole account as one JSON document, and *Cargar una copia* (or `enver data import`)
  loads it into another account or installation. The format is the `Backup` model in
  `backend/src/enver/api/backup.py`.
- **Programs act as you, with a key you can revoke.** A script or a coding agent (Claude Code,
  Codex…) reads and writes through the same API as the visor, with an API key, or through its
  MCP server as named tools: see [docs/agents-api.md](docs/agents-api.md).

[docs/design.md](docs/design.md) explains the decisions behind the app.

Enver was generated from [full-stack-blueprint](https://github.com/ebotiab/full-stack-blueprint),
a Copier template for FastAPI + React projects built to be developed with coding agents, and it
keeps taking the template's improvements ([Template updates](#template-updates)).

- **API**: FastAPI on Python 3.14, PostgreSQL through asyncpg with plain SQL migrations, traces in Logfire.
- **Visor**: Vite + React + TypeScript + Tailwind CSS 4, calling the API through a client typed from its OpenAPI schema.
- **Deploy**: visor and API together on Vercel, the database on Neon.

Claude Code and Codex share the project instructions, skills and Makefile commands.
See [AGENTS.md](AGENTS.md) for the conventions and [Working with Codex](docs/codex.md) for
the desktop app, CLI and Codex Cloud.

## Start from scratch

You need [uv](https://docs.astral.sh/uv/), [Node 26](https://nodejs.org) and [Docker](https://docs.docker.com/get-docker/). Then:

```bash
make doctor   # checks the tools and says how to fix what is missing
make setup    # installs everything, starts PostgreSQL on :5434, migrates
make dev      # API on http://127.0.0.1:8000/api, visor on http://localhost:5173
```

To look around with something on every screen, `make demo` creates a local account filled with
made-up data and prints how to sign in (local database only: its password is public).

The API documentation is at http://127.0.0.1:8000/docs while `make dev` runs. Nothing needs
credentials locally: Logfire sends nothing without a token, and the database is the local container. The
assistant (`POST /api/assistant`) answers 503 until you put a model key in `backend/.env`
(`PYDANTIC_AI_GATEWAY_API_KEY` for the default model, `ENVER_AI_MODEL` to change it).
Optional local settings: `backend/.env.example` and `frontend/.env.example`.
Several git worktrees of the project can run `make setup` and `make check` at the same time: they
share one local PostgreSQL. Run `bash scripts/db-name.sh` to see this checkout's development
database. Its disposable database has the same name followed by `-test`. Pytest checks the name
and the database comment before it empties the public schema. For a separately managed test
database ending in `-test` or `_test`, set its PostgreSQL database comment to
`ENVER_TEST_DATABASE_URL` only after confirming it is disposable.

When updating a project with existing worktrees, `make db-up` moves its own generated URL in
`backend/.env` to the new database name and reports the previous name. Existing databases keep
their data. To carry development data forward, dump the previous database and restore it into
the new development database before running `make setup`. Custom connection URLs are preserved.

### Python in VS Code

Open the repository root in VS Code and install the recommended Python, ty and Ruff extensions.
`make setup` installs the locked development tools in `backend/.venv`. The workspace uses
Astral's ty for go to definition, completion and type diagnostics. Ruff formats and lints on
save. If VS Code remembers a different interpreter for this checkout, use **Python: Select
Interpreter** to select `backend/.venv`, then run **ty: Restart server**. The **ty** Output
channel shows the executable and version the editor started.

From the repository root, these commands show the locked version and run both checkers.

```bash
uv run --locked --directory backend ty --version
uv run --locked --directory backend ty check
uv run --locked --directory backend pyright
```

Both checkers cover `backend/src` and `backend/tests`. Pyright's standard checks remain part of
the required **Backend** job. The separate **ty (advisory)** job reports its diagnostics on the PR.
In migration checks, Pyright flagged direct access to an optional `TypedDict` key, and ty
flagged an assignment to a frozen Pydantic field.
At adoption on 10 December 2026, ty 1.1.0 was the newest stable release eligible under the
project's seven-day dependency rule. To upgrade, update the exact development dependency in
`backend/pyproject.toml`, regenerate `backend/uv.lock` with uv and run both checks.

## Everyday commands

| Command | What it does |
| --- | --- |
| `make demo` | Creates (or refills) a local demo account with made-up data. |
| `make check` | Formatting, lint, types, API contract, tests, build and Playwright: what the CI runs (it splits the visor half into `make check-frontend-static` and four parallel `make check-frontend-e2e` shards). |
| `make test` | pytest and Vitest; `make e2e` runs Playwright. |
| `make coverage` | The backend lines that no test runs (a report, no threshold). |
| `make fmt` | Formats and auto-fixes the code. |
| `make types` | Regenerates the OpenAPI schema and the visor's API types after an API change. |
| `make migrate` | Applies new migrations (`backend/src/enver/db/migrations/`). |
| `make help` | Lists every target. |

## Accounts

Accounts live in the project's PostgreSQL. There is no sign-up page: create them with the CLI,
which reads the password from standard input so that it stays out of the shell's history:

```bash
cd backend
printf '%s\n' "$PASSWORD" | uv run enver users create --email you@example.com --admin
uv run enver api-keys create --email you@example.com --name my-script   # printed once
```

The visor shows a sign-in form until someone is signed in, and every route of the app answers
only signed-in users, with their own data. A new account starts empty, with a few spending
categories; `uv run enver data demo --email you@example.com` fills it with made-up data to try it. A browser signs in with `POST /api/auth/login` and then holds an
HttpOnly session cookie (7 days without use or 30 in total end it). Scripts send an API key as
`Authorization: Bearer <key>`.
`users set-password`, `users deactivate`, `api-keys list` and `api-keys revoke` do the rest; `--help`
explains each one. Ten wrong passwords in a row pause an account's sign-in for a minute per attempt.

## Background jobs

Work that may fail or take long runs outside the request, from the `jobs` table in PostgreSQL:
add a task to `backend/src/enver/jobs/tasks.py`, queue it from a route with `queue.enqueue` (in the same
transaction as the change that needs it), and periodic tasks go in its `SCHEDULE`. A failed job is
retried five times with growing delays; `uv run enver jobs failed` lists the ones that gave up and
`jobs retry --id N` queues one again. Vercel functions do not run between requests: jobs start right
after the request that queued them, and `.github/workflows/jobs-tick.yml` runs periodic tasks and retries every 10
minutes (on Vercel Pro, a Cron Job on `/api/jobs/tick` can do it every minute).
Locally, `make dev` runs them in the API process.

## Deploy

Pushing to `main` deploys; the CI must pass first. These one-time steps connect the services.
None of them is needed to develop locally.

**Database (Neon).** Create a project at https://console.neon.tech in an EU region (Frankfurt,
`aws-eu-central-1`). Copy two connection strings from "Connect": the **direct** one, and the
**pooled** one (host with `-pooler`).

**Background jobs.** Generate a secret (`python3 -c "import secrets; print(secrets.token_urlsafe(32))"`) and set it as
`ENVER_CRON_SECRET` on the API's platform (or `CRON_SECRET`, the name Vercel Cron reads) and as the repository secret `CRON_SECRET` in GitHub; add the repository
variable `API_URL` with the address that serves `/api`. `jobs-tick.yml` then runs every 10 minutes.

**Automatic backups.** Off until configured: a nightly encrypted copy of each account in a private
bucket of your choice (any S3-compatible storage), kept for the last 14 nights. It needs the
background jobs above, a key (`cd backend && uv run enver backups new-key`) and the bucket's
variables in Vercel: [docs/backups.md](docs/backups.md) lists them, and explains how to restore an
account and how to recover the whole database with Neon.

**Logfire.** Its main purpose here is to let a coding agent see what production is doing: the
API traces every request and the visor reports the browser's errors, and the agent reads them
through the Logfire MCP server with the `look-at-production` skill. Both clients default to
the EU. Claude Code takes `LOGFIRE_MCP_URL` and [Codex uses its project configuration](docs/codex.md#optional-service-access).
Create a project at https://logfire.pydantic.dev
in the region you want your traces kept in (it cannot be moved later). Create a **write token** (Settings →
Write tokens) for the API's `LOGFIRE_TOKEN`, and a **read token** (Settings → Read tokens) for
`enver obs status`: save it in `~/.config/enver/logfire-read-token` or export it as `LOGFIRE_READ_TOKEN`. For browser errors,
create a frontend application in the project (Frontend → Applications) and set the two values it generates in Vercel:
its restricted token as `VITE_LOGFIRE_TOKEN` and the URL of the project's region as `VITE_LOGFIRE_BASE_URL`.

**Visor and API (Vercel).** Import the repository at https://vercel.com/new (root directory: the
repository root; Vercel reads the services from `vercel.json`, region `fra1`). Add the
environment variables `DATABASE_URL` (Neon, **pooled**) and `LOGFIRE_TOKEN` for Production and Preview.
Production deploys come from `.github/workflows/deploy.yml` (migrate, then deploy), not from the
Git integration: run `vercel link` locally and add the repository secrets `DATABASE_URL` (Neon,
**direct**), `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` (the last two are in `.vercel/project.json`).

**Agent.** The default model goes through the [Pydantic AI Gateway](https://pydantic.dev/ai-gateway):
activate it in your Logfire organization, create a key with a spending limit, leave "Include
messages" off in the Gateway's telemetry, and set `PYDANTIC_AI_GATEWAY_API_KEY` and
`PYDANTIC_AI_GATEWAY_BASE_URL` (the Gateway's root address for your region, from its Connect page)
on the API's platform (or the variable of the provider in `ENVER_AI_MODEL`). A key alone does not
pay for a model: choose in the Gateway's settings between its own inference and your provider's key. Until then `/api/assistant` answers
503. What a person tells the assistant goes to that provider, and so does what its tools read to
write it down (their day, the week's menu, their recipes and routines). A sentence can also be said: the recording goes to
the model `ENVER_ASSISTANT_VOICE_MODEL` names (one that reads audio, with the same key; empty turns
the microphone off) and is kept nowhere. Logfire traces keep only the metadata
(model, tokens, tools, duration), never the text or the recording.

**GitHub.** Protect `main`: require pull requests and the checks `Backend` and `Frontend`, and
allow auto-merge (Settings → General → "Allow auto-merge").

**First administrator.** Once the API is deployed, create it against the production database:
`printf '%s\n' "$PASSWORD" | DATABASE_URL="<Neon direct URL>" uv run enver users create --email … --admin` from `backend/`.

**After a deploy.** `cd backend && uv run enver obs status --commit <sha> --wait 15` says when the commit is live
and lists any error since.

## Cloud sessions

Choose the [Codex Cloud environment](docs/codex.md#codex-cloud) or start a
[Claude Code cloud session](docs/cloud-sessions.md). Both use the same project checks and
pull request workflow.

## Skills for coding agents

`.agents/skills/` (also `.claude/skills/`) gives agents the project's own procedures and links to
the skills that FastAPI, Typer, Pydantic AI and Logfire ship in their packages, so the guidance matches the
installed versions. More skills that fit this project live in other repositories; add the ones you
want with [`npx skills`](https://github.com/vercel-labs/skills) (it needs Node), which records the
commit of each in `skills-lock.json` (commit it). `--min-release-age=7` runs a release of the tool
that is at least 7 days old, as the rest of the project installs:

```bash
npx --min-release-age=7 skills add pydantic/skills --skill pydantic                # Pydantic models and validation
npx --min-release-age=7 skills add pydantic/skills --skill logfire-query           # query this project's traces
npx --min-release-age=7 skills add pydantic/skills --skill logfire-frontend        # browser errors and Web Vitals
npx --min-release-age=7 skills add microsoft/playwright-cli --skill playwright-cli # drive a browser from the agent
npx --min-release-age=7 skills add neondatabase/agent-skills --skill neon-postgres # the production database
```

They are read as instructions: look at what a skill says before adding it.

## Commit style

This project uses `commit_style=gitmoji` for commit subjects, PR titles and final squash
subjects. Use one Unicode emoji followed by a space and an English imperative summary,
for example `🐛 Reject expired sessions`. The small category list is in `AGENTS.md`. Keep the summary descriptive by itself.
The `ship-a-change` skill carries the final PR title into the squash commit on `main`.
This convention does not automate versions or changelogs.

To use messages without emojis, run `copier update --defaults --data commit_style=plain` from a
clean worktree; to opt into emojis, use `--data commit_style=gitmoji`. Commit the saved answer in
`.copier-answers.yml` together with the generated instructions. Later updates keep that choice.
Older projects without the answer take `gitmoji`; pass `--data commit_style=plain` on their first
update to preserve plain messages. Existing commits are never rewritten.

## Template updates

This project was generated with [Copier](https://copier.readthedocs.io) from `full-stack-blueprint`.
To take later improvements: commit or stash your work, run `copier update --defaults`, resolve
conflicts, then `make setup && make check`. The template's release notes say what each version
changes (its repository is `_src_path` in `.copier-answers.yml`).

Switching between `sessions` and database-backed `oidc` requires a data migration after either
sign-in schema has been applied. Before running setup or deploying, restore previously applied
migration files from Git and remove the newly generated, unapplied sign-in bootstrap. Write a
new forward migration that preserves account IDs and references. Rehearse account mapping,
credential enrollment or revocation, and rollback on a restored copy of the database. See
[Switching sign-in modes with existing accounts](https://github.com/ebotiab/full-stack-blueprint/blob/main/docs/choosing-your-options.md#switching-sign-in-modes-with-existing-accounts).
