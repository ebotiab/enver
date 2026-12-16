# Enver

A private personal hub for your agenda, training, meals and money, in one web app.

This file is the instructions for coding agents (Claude Code reads it through `CLAUDE.md`; Codex,
Cursor and others read it directly). People start with the [README](README.md). The project was
generated from the Copier template `full-stack-blueprint`; `.copier-answers.yml` records the
answers and is only changed by `copier update` (see "Template updates").
For the Codex app, CLI and cloud environment, see [Working with Codex](docs/codex.md).

Read [docs/design.md](docs/design.md) before changing behaviour: it has the goals and the rules
the code keeps. The two that matter most: **nothing personal ever enters the repository** (no
real names, balances, schedules, recipes or health details in code, tests, fixtures, docs,
commits or issues: tests and the demo use made-up data), and **every row belongs to a user**
(a new table carries `user_id` or hangs from one that does, every query filters by it, and
`tests/test_isolation.py` gets a case for it).

## Working on this project

- **The owner speaks Spanish.** Talk to them in Spanish. Code, comments, docs, commits and pull
  requests are in English; the visor's text and the GitHub issues are in Spanish.
- **State.** The owner's private installation is deployed (Vercel for the app, Neon for the
  database) and holds their real data, moved in from their previous app. Its address, the names
  of the cloud projects and where the connection strings are kept are in the owner's private
  notes on their own machine (`CLAUDE.local.md`, not in the repository). Changing cloud
  services, touching production data, and anything that needs a password or a token of the
  owner's need their explicit go-ahead: you never handle those.
- **Deploying.** Merging to `main` is deploying: the CI runs and then
  `.github/workflows/deploy.yml` migrates the production database and deploys. Nothing is
  deployed by hand. A migration therefore runs against real data: make it safe to apply once,
  never destructive without the owner's say, and covered by a test.
- **What to work on.** The repository's issues are the roadmap (`gh issue list`): each says what
  to build, the rules to keep, when it is done and the level of agent it needs ("Issues",
  below). The owner approves what gets built and in which order; you take an approved issue
  from start to verified production without asking ("How the work flows", below). One issue (or
  one part of it), one branch, one pull request (`ship-a-change`).
- **Looking at it.** `make demo` gives a local account with made-up data and prints how to sign
  in; `make dev` serves it. After changing a screen, look at it on a phone-sized and a wide
  viewport, in light and dark. `make screenshots` retakes the pictures in `docs/` (with
  `make dev` running): run it when a change is visible in them.
- **Seeing production.** Logfire is here mainly for you: the API traces every request and the
  visor reports the browser's errors, so that you can see what production is doing instead of
  guessing. Claude Code reads the Logfire MCP settings from `.mcp.json` and Codex reads
  `.codex/config.toml`. The `look-at-production` skill
  says what to ask it and the rules. Use it when the owner reports a problem, after a merge,
  and before changing something production depends on.
- **Real data stays out.** The owner's data lives only in their database. Never copy it into the
  repository, a test, an issue or a commit message, and use the demo account to try things. To
  read or write the owner's account on their behalf, use the API with a key they give you
  (`.agents/skills/use-the-api`), not the database.

## Cloud sessions

### Codex Cloud

Use the published environment for this repository. Its **Install script** prepares the checkout
and its **Start skill** brings the local development services back up in each new chat.
Run `make check` before shipping. For the demo, choose a free API port such as 8100 because
the cloud browser reserves 8000. The development workflow uses synthetic data. Access to an
owner's account requires their explicit authorization and goes through the Enver API.
See [Working with Codex](docs/codex.md) for setup and verification.

### Claude Code

A session started from claude.ai/code (or `claude --cloud`) runs in a container, not on the
owner's computer. `scripts/cloud-setup.sh` prepares it at start (the `SessionStart` hook in
`.claude/settings.json`) and prints one line: what it found and what this environment gives
you access to (the owner's account through `ENVER_URL`, production through Logfire). The slow
part (PostgreSQL, `make setup`) keeps running in the background so that the session starts at
once; `docs/cloud-sessions.md` explains what it does. What changes for you there:

- Before the first `make`, test or `uv run`, run `bash scripts/cloud-setup.sh --wait`: it waits
  for the background part (about half a minute from the start) and prints its result. Using the
  owner's account through the API does not need it.
- **In a thread of a Claude Project** no hook of the repository runs and `.mcp.json` is not
  loaded, so nothing has prepared the machine. The same `--wait` then does the whole set-up
  (run it again when PostgreSQL is gone after a pause) and says where it kept the session's
  variables: `make` reads that file by itself, and any other command that needs them (a single
  Playwright test, `enver obs status`) starts with `. /tmp/enver-cloud-env.sh &&`. Logfire
  comes from the owner's connector there (`docs/cloud-sessions.md`, "From a Claude Project").
- If the set-up line or `--wait` says "NOT fully ready", fix that first (the log is
  `/tmp/enver-cloud-setup.log`), and include the fix to `scripts/cloud-setup.sh` in your pull
  request: the next session should not hit it again.
- There is no Docker: PostgreSQL already runs on port 5434 and `make` uses it. The browser tests
  use the image's Chrome. Everything else is the same: `make check` must pass.
- `gh pr …` and `gh issue …` do not work there. Read an issue with
  `gh api repos/{owner}/{repo}/issues/<n>` and open the pull request with the REST API
  (`ship-a-change`, "In a cloud session").
- **Merge on green, like any other session.** Once the pull request is complete and the checks
  `Backend` and `Frontend` have passed, merge it (`ship-a-change`, "In a cloud session"), then
  confirm that production serves the merge commit. One exception, because merging deploys to
  the owner's real data: a migration that deletes or rewrites existing data (dropping a table
  or a column, changing a type, an `UPDATE` or `DELETE` over existing rows) waits for the
  owner's explicit yes on the pull request; say so and stop. Adding tables, columns and indexes
  needs no one's permission.
- **The owner's account, through the API only.** If the owner has given this environment
  access (the variable `ENVER_URL` is set; `docs/cloud-sessions.md` says how), you can read and
  write their account as they ask ("prepárame el menú de la semana"): follow the `use-the-api`
  skill. You never get, ask for or use a connection to the production database: the API is the
  only way in, for you and for everyone. Without `ENVER_URL`, work with `make demo` and say that
  the task needs the owner's access.
- **Production, through Logfire.** If the owner has given this environment access, the Logfire
  MCP tools work here too (`look-at-production`). After merging, use them to confirm that the
  new commit is live and clean; without them, `$ENVER_URL/api/healthz` says which commit is up.
- **Every request to `$ENVER_URL` is the owner's.** The session's network adds their
  credentials to anything sent to that host, whether or not you add a key: a `curl` there acts
  on their real account. Look with `GET` only (`/api/healthz`, a static file); never send a
  request that changes state to see whether a route exists or works. That is what the tests
  and the demo account are for.
- What you read from the owner's account stays in the conversation: never in the repository, a
  commit, a pull request or an issue. You have no private notes of the owner; before planning
  something personal (meals, training), read their preferences (`assistant_notes` in
  `GET /api/profile`) if it has them, and ask for what is missing instead of assuming.
- **Context notes.** The owner keeps longer personal context in their account as notes (their
  work, a contract, a plan), one per subject, found by a slug. When a task depends on personal
  data or preferences, list them (`GET /api/notes`: titles and slugs only), read the one that
  matters (`GET /api/notes/{slug}`) and follow it. Never copy a note's content, or a summary of
  it, into the repository, an issue, a commit, a pull request, a test or the demo data
  (`docs/cloud-sessions.md`, "What a session does with the notes").
- The skills are plain files in `.agents/skills/<name>/SKILL.md`: read them from there if they
  are not offered as skills.

## Issues: what to build, and with how much model

The issues are in Spanish and are written to be picked up by a coding agent without asking the
owner again: the reason, what to do, the rules to keep and when it is done. Never put personal
data in one.

**Every issue says which level of agent it needs**, as its first line and as a label, so that
the owner does not spend their most capable (and most limited) model on work a lighter one does
well. Choose the level when creating the issue, and say why in a few words:

| Level (label) | Use it when | Claude Code | Codex |
| --- | --- | --- | --- |
| `nivel: ligero` | A small, well-specified change that follows an existing pattern in one area: a field, a tab, wording, a list. Nothing to design. | Sonnet, medium effort | The standard coding model, medium reasoning |
| `nivel: estándar` | A feature across the API and a screen (a migration, routes, tests, a form) that the skills cover, or logic with real edge cases (dates, recurrences, parsing). | Opus, medium effort (high when the issue says so) | The most capable coding model, medium or high reasoning |
| `nivel: exigente` | Decisions that are expensive to get wrong: security and privacy, the data model of something new, work that cuts across every area, anything that acts for the person (an assistant, offline sync). | The most capable model available (Fable), or Opus at high effort with the plan reviewed by the owner first | The most capable model, high reasoning, with the plan reviewed first |

The line in the issue reads `**Nivel recomendado:** estándar (Opus, esfuerzo medio). <why>`.
The model names in the table will age: when they do, update the table here, not the issues,
which only carry the level. Whatever the level, the work ends the same way: `make check` passes
and the change is shipped with `ship-a-change`. If an issue turns out harder than its level
(the checks keep failing, the design is not clear), stop and tell the owner instead of pushing
through: they can raise the level.

**An approved issue says which agent takes it**, with the label `agente: claude` or
`agente: codex` ("Two agents", below).

**Every issue says when it is done**, so that the session working on it can tell by itself,
and so that it is not the one that decides what "done" means:

- `**Hecho cuando**`: a short list of behaviours someone could observe, each one checkable by a
  test (pytest for a rule or a route, Playwright for what a person sees) or, when no test can,
  by a look of a few seconds that the criterion describes. Write them when creating the issue,
  before any code exists.
- `**Fuera de alcance**`: what the issue does not include, even if it is close.
- `**Partes**`, in a wide issue: each part has its own criteria and is its own pull request, in
  the order given. Only the last one closes the issue.

## How the work flows

The owner works only through coding agents and wants to be asked as little as possible. Each
task runs in a new session that knows nothing of earlier conversations: what matters is written
here, in the skills or in the issue. If you learn something the next session will need, write
it there in the same pull request.

- **The queue.** The label `listo` means the owner has approved the issue: take it without
  asking. The pinned issue "Cola de trabajo" (#36) gives the order: take the first open one
  that carries your agent's label ("Two agents", below) and not the label `en curso`. When you
  take an issue, add `en curso` to it
  (`gh api -X POST "repos/{owner}/{repo}/issues/<n>/labels" -f "labels[]=en curso"`) before
  anything else, and remove it when your pull request is merged or you stop: it is how other
  sessions, and the notice the owner gets, know what is free. An issue without `listo` is an
  idea, not a task: do not start it on your own. `aparcada` means not for now. An issue of
  level `exigente` is never taken from the queue: it is worked with the owner, with the plan
  reviewed first.
- **At most two at a time**, in different areas, and only one that adds a migration or changes
  the API: migration numbers and the generated API files collide otherwise. If `main` moved
  while you worked, update your branch, renumber your migration if its number was taken and
  regenerate the types (`make types`) instead of merging them by hand.
- **Decide; do not ask.** Yours to decide, without asking: the implementation, names, the
  layout and wording of a screen within the design rules below, tests, a migration that only
  adds, and merging on green. When the issue leaves something open, choose the simplest option
  that fits the app, and say so in the pull request under "Decisions made" (what you chose,
  what the alternative was): the owner reads it afterwards and changes it with another issue
  if they disagree.
- **Ask first, and stop until answered**, only for: a migration that deletes or rewrites
  existing data; a new cloud service, account or cost; an exemption to the dependency rules; a
  change to how sign-in, sessions, keys or the isolation between users work; anything that
  would send the owner's data somewhere new; and a doubt about what the issue is for that
  would be expensive to undo. Ask as a comment on the issue or the pull request, with the
  options and the one you recommend, and add the label `bloqueada` to it: that is what
  notifies the owner ("Telling the owner", below).
- **Done is the issue's "Hecho cuando", not your impression.** Write the test of a rule before
  the code that keeps it, and see it fail first. The pull request lists each criterion with
  the test that covers it. Never weaken or delete a test, or a criterion, to get to green: if
  a criterion turns out wrong or impossible, say so and stop.
- **Stay inside the issue.** Something else you notice (a bug, an improvement) becomes a new
  issue in Spanish with its level, without `listo`: the owner decides. Fix it in passing only
  if it blocks the task.
- **When to stop.** If after three real attempts the same check still fails, or the task
  needs something from the list above, stop: leave the branch pushed, write on the issue what
  you tried, what fails and what you would do next, add the label `bloqueada` to it and end
  the session. A clear stop is worth more than a forced merge.
- **Telling the owner.** The owner does not watch sessions: they act when GitHub notifies
  them. You work with their own account, and GitHub notifies no one of what they did
  themselves, so two workflows speak for you as the Actions bot. `deploy.yml` comments on the
  merged pull request when production has the change (or the deploy failed), and names the
  next free issue of the queue (it reads the open issue labelled `cola` and the labels `listo`
  and `en curso`) with the level its first line recommends and the agent its label names:
  nothing for you to do, other than keeping those labels true. `blocked.yml` mentions the owner when an issue or a pull request gets the label
  `bloqueada`: write your comment first, then add the label
  (`gh api -X POST "repos/{owner}/{repo}/issues/<n>/labels" -f "labels[]=bloqueada"`, which
  works for pull requests too and in a cloud session). Remove the label when you take the
  work up again. Without the label the owner does not know you are waiting.
- **A second pair of eyes** for an issue that adds a migration, is of level `exigente` or says
  so: before merging, have the diff reviewed by an agent that did not write it and is told only
  what the issue asks, and fix what it finds that is real. The reviewer is the other agent
  ("Two agents", below); a fresh subagent of your own when it does not answer.
- **What the owner looks at** is the result, not the code. End the pull request with "How to
  see it": the screen, the tab and the steps, so that they can find the change in the app in
  a few seconds.

## Two agents: who does what

The owner works with two coding agents, Claude Code and Codex, and each has its part. Claude
Code steers: it is where the owner talks, what decides and the only one that touches their
account. Codex does the work that takes volume and not the owner's attention. Each reviews the
other, because they make different mistakes.

| Work | Who does it | The other one |
| --- | --- | --- |
| An issue with a migration or an API change, or about sign-in, keys or privacy | Claude Code | Codex reviews; for `nivel: exigente` it also writes a plan of its own, without seeing the first, before the owner approves one |
| An issue that only changes the visor | Claude Code | Codex reviews, or builds a second version when the owner asks for two |
| Tests, documentation, dependencies, the template (`copier update`) | Codex | Claude Code reviews |
| Long work that may be thrown away: a prototype, faster checks, more coverage | Codex, on a branch of its own | Claude Code reviews what the owner decides to keep |
| An audit: security, accessibility, dependencies, stale documentation | Codex | It ends in issues, never in code |
| The owner's account | Claude Code | Codex never writes there |

How it is kept:

- **A label per agent.** An issue gets `agente: claude` or `agente: codex` when it gets `listo`:
  the table decides, unless the owner says otherwise. Take only the issues with your label. If
  the owner names one with the other's, say so before starting.
- **The other one reviews.** On a pull request of Codex's, a fresh Claude Code agent. On one of
  Claude Code's, Codex: its automatic review, or the comment `@codex review` on the pull
  request (`gh api -X POST "repos/{owner}/{repo}/issues/<n>/comments" -f body="@codex review"`);
  it answers with a review on GitHub, which reads "Code Review Rules", below. Wait for it
  before merging when "A second pair of eyes" applies, and if none has come after 15 minutes,
  say so in the pull request and use a fresh agent of your own. Any other pull request merges
  on green, and what a later review finds that is real is fixed in a new one.
- **Two versions of a screen.** When the owner asks for two versions of a visual change, each
  agent builds its own on a branch that ends in `-claude` or `-codex`, as a draft pull request
  with the pictures in the session (demo data, never in the pull request). Neither is merged:
  the owner picks one by looking, and the other is closed and its branch deleted, without
  carrying anything over.
- **Work that may be thrown away** stays a draft pull request until the owner says to keep it.
- **An audit ends in issues**, in Spanish, each with its level and without `listo`.
- **Never both on the same issue**, two versions aside. "At most two at a time" counts the work
  of both.

Which model each one uses is in "Issues", above. The split is the owner's, and it will move as
they see which agent does what better: change the table here, not the issues.

## Code Review Rules

For whoever reviews a pull request here; Codex's review on GitHub reads this section. Report
what would hurt the owner's real data, their privacy or what the change claims. The checks
already cover style.

### Privacy and isolation

- A query on a table with `user_id` (or one that hangs from it) that does not filter by the
  signed-in user, or a new table or route without its case in `tests/test_isolation.py`.
- Personal data (a real name, balance, schedule, recipe or health detail) in code, tests,
  fixtures, documentation, demo data, a commit or the pull request.
- The session token in JSON, a token stored unhashed, a GET that changes state, a cookie
  request that changes state without `check_same_origin`, or `Cache-Control` set on a route
  whose data is not public.

### Migrations and data

- An applied migration edited instead of a new file, or one that is not safe to apply once to
  real data.
- A migration that deletes or rewrites existing data without the owner's yes on the pull
  request.
- SQL built with string formatting instead of `$1` parameters.
- A route that waits on the network while it holds a database connection (`CurrentUser` or
  `ConnectionDep` where `BriefUser` and `DatabaseDep` belong), or a background task that is not
  safe to repeat.

### What the change claims

- A criterion of the issue's "Hecho cuando" without a test, or a test weakened or deleted to get
  to green.
- A generated file edited by hand or left stale: `backend/openapi.json`,
  `frontend/src/api/schema.d.ts`, a lockfile.
- A trace, a log or a stored conversation that keeps what the person said, what a tool received
  or a recording.

### The visor

- The service worker answering or storing `/api`, or a kind of queued change whose shape
  changed (`src/offline/queue.ts`).
- `LoadError` shown on `query.isError` instead of `query.isLoadingError`.
- A raw colour or a Tailwind palette colour instead of the theme's tokens, or text a person
  reads that is not Spanish.

## Where things are

- `backend/`: the API. Python 3.14 (`.python-version`) with uv, FastAPI, asyncpg (no ORM), pydantic-settings, Typer, Logfire.
  - `src/enver/api/`: the app (`main.py`), the system routes (`routes.py`) and one module per area: `profile.py` (with the suggested serving size), `today.py` (the home screen in one call), `agenda.py` (tasks, events, habits with their streaks and history), `training.py` (routines, workouts with their sets, each exercise's progress, measurements), `exercises.py` (the exercise catalog, for the visor and agents), `meals.py` (recipes, menu, pantry, shopping list), `menus.py` (copying a week's menu, menu templates), `finance.py` (accounts, categories, transactions, summary), `plan.py` (fixed expenses, subscriptions and planned income, in their months; the year planned against real), `goals.py` (savings goals: an amount by a date, how much is left), `guidelines.py` (training guidelines: a physio's advice or a restriction, in force for some days and some routines, never acting on them), `notes.py` (context notes for agents, by slug), `calendars.py` (external calendars by their private iCal address: read with a short cache and shown in the agenda, never copied; the address is never returned), `backup.py` (a whole account as one document). `common.py` has the shared helpers. Every route is under `/api`.
  - `src/enver/api/mcp.py`: the MCP server at `/api/mcp`, the same areas as tools for agents (Claude, Codex…), signed in with an API key only; `mcp_tools.py` has the tools, each calling the route it mirrors (`docs/agents-api.md`, "Through MCP").
  - `src/enver/backups.py`: automatic backups, an encrypted copy of each account in the configured storage every night (`api/backups.py` lists and restores them; the job is in `jobs/tasks.py`). `docs/backups.md` says how to turn them on.
  - `src/enver/shopping.py`: the shopping list's rules, pure code. `planning.py`: which months a recurring amount falls in and what a savings goal asks for each month, pure code. `habits.py`: a habit's current and best streak, pure code. `portions.py`: the serving size a profile suggests (and how), pure code. `progress.py`: an exercise's last session and load history from the sets done, pure code. `pantry.py`: what cooking takes from the pantry and what shopping adds, pure code. `emoji.py`: what counts as one emoji, the only text a recipe's `emoji` may hold, pure code. `ical.py`: which events of an iCal feed fall on which days, in the person's time zone, pure code. `exercises.py`: the exercise catalog, the same for everyone, read from `exercises.json` (generated by `make exercises`; `docs/exercise-catalog.md`), and its search, pure code. `defaults.py`: what a new account starts with. `demo.py`: made-up data (`enver data demo`).
  - `src/enver/db/`: the connection pool (`pool.py`), the migration runner (`migrate.py`) and the SQL migrations (`migrations/NNNN_name.sql`).
  - `src/enver/auth/`: sign-in. Accounts, sessions and API keys in PostgreSQL (`0002_auth.sql`), the `CurrentUser`/`AdminUser` dependencies (`deps.py`) and `/api/auth/*` (`routes.py`). The package docstring lists its invariants.
  - `src/enver/settings.py`: configuration from environment variables prefixed `ENVER_`; defaults work locally.
  - `src/enver/jobs/`: background jobs in PostgreSQL (`0004_jobs.sql`). Your tasks and the periodic schedule in `tasks.py`; the queue (`enqueue`, `run_soon`, `run_due`) in `queue.py`; `/api/jobs/tick` in `routes.py`.
  - `src/enver/agent/`: the assistant, an LLM agent built with Pydantic AI that writes down what a sentence says. Its instructions, its two ways of ending (`done`, `ask`) and the limits of one run in `assistant.py`; its tools, which are the MCP tools called in process, in `tools.py`; the question it is waiting an answer to in `conversations.py`; its microphone in `voice.py` (a recording is transcribed by a model that reads audio, then handled as text, and kept nowhere); the models from `ENVER_AI_MODEL` and `ENVER_ASSISTANT_VOICE_MODEL` in `model.py`; `/api/assistant` in `routes.py`. Each docstring lists the rules it keeps.
  - `src/enver/observability.py`: Logfire set-up and the deployed commit. `obs.py`: production status from traces.
  - `src/enver/cli.py`: the `enver` command (`migrate`, `users`, `api-keys`, `data export|import|demo`, `jobs run|work|failed|retry`, `openapi`, `obs status`).
  - `openapi.json`: the API contract, generated (`make types`). Committed.
  - `tests/`: pytest; the integration tests use a real PostgreSQL database.
- `frontend/`: the visor. Vite, React, TypeScript, Tailwind CSS 4 (Vite plugin, theme in `src/index.css`), oxlint (with type-aware rules), oxfmt, Vitest, Playwright.
  - `src/api/client.ts`: the typed API client and its React hooks (`$api`), the query cache and the models' names. `src/api/schema.d.ts` is generated from `backend/openapi.json`: never edit it.
  - `src/app/`: the frame around the screens (`Shell.tsx`), the areas and their colours (`areas.ts`), the quick-add sheet (`QuickAdd.tsx`) with the assistant's field at its top (`Assistant.tsx`: a sentence to `/api/assistant`, typed or said, its answer and what it wrote down, worded by `changes.ts`; `recorder.ts` records with the browser's own recorder), the signed-in user and profile (`session.ts`).
  - `src/features/<area>/`: one folder per screen: `today`, `agenda`, `training`, `meals`, `finance`, `settings`. `src/ui/`: the shared primitives. `src/lib/`: dates, money.
  - `src/RequireSignIn.tsx`: the sign-in form, shown until `/api/auth/me` answers with a user; then `App`. The session cookie is HttpOnly: the visor never sees a token and never stores one.
  - `src/sw.ts`: the service worker that keeps the app on the device so that it opens without a connection (its header has its rules). It is not part of the bundle: `vite.config.ts` writes it to `/sw.js` when the build is done, with the list of the build's files, and `tsconfig.sw.json` type-checks it. `src/offline/register.ts` registers it, in production builds only.
  - `src/offline/`: what the visor does without a connection. `register.ts` registers the service worker. `copy.ts` has the rules of the copy of a person's data kept on their device (whose it is, how long it is trusted, what is never kept), pure code; `device.ts` reads and writes it (`store.ts`: IndexedDB) and moves it to and from the query cache; `warmup.ts` asks ahead for the day, the tasks and the week's menu and shopping list. `queue.ts` has the rules of the ticks that wait to be sent (what may wait, whose they are, what an answer means), pure code; `outbox.ts` keeps them on the device and sends them; `overlay.ts` lays them over the server's data for the screens, pure code. `src/RequireSignIn.tsx` decides when the copy and the queue are used and erased; `src/app/OfflineNotice.tsx` says that there is no connection, what waits and what the server refused; `src/app/ErrorBoundary.tsx` erases a copy the app can no longer read.
  - `src/**/*.test.ts`: unit tests (Vitest). `e2e/`: browser tests (Playwright); they answer `/api` themselves through `e2e/api.ts` (`mockApi`). They run against the development server, except `e2e/offline.spec.ts`: the Playwright project `installed` runs it against the build (`vite preview`), where the service worker exists.
  - `public/exercises/`: the exercise catalog's pictures (WebP), generated with the catalog by
    `scripts/exercises.mjs` (`make exercises`) from free-exercise-db at a pinned commit; the Spanish
    names and the steps of how each exercise is done (2 to 4 short sentences, with the style
    rules in `docs/exercise-catalog.md`) are `scripts/exercises-es.json` and
    `scripts/exercises-steps-es.json`, the exercises a search shows first (the ones anyone
    does in a gym, the most common first) `scripts/exercises-common.json`, and the exercises the
    source lacks `scripts/exercises-added.json`, all written by hand, with their original pictures
    in `scripts/exercises-added/` (SVG drawn for Enver by `draw.py` there, which checks every
    pose). Never edit the pictures or the
    catalog by hand; a test keeps the pictures under 25 MB.
  - `public/`: what a phone needs to install the visor as an app: the manifest, the mark (`icon.svg`) and the PNG icons and iPhone start-up images drawn from it by `scripts/icons.mjs` (`make icons`). `scripts/splash.json` lists the iPhone screens; `vite.config.ts` writes their `<link>` tags into `index.html`. Never edit the PNGs by hand.
- `docs/`: `design.md` (goals, decisions and the rules the code keeps), `backups.md` (automatic copies and Neon's recovery), `exercise-catalog.md` (where the exercise catalog and its pictures come from, their licence and how to regenerate them), `agents-api.md` (using the API from a script or an agent, and connecting agents to the MCP server), `cloud-sessions.md` (working from a cloud session), `tour.md` and `screenshots/` (the app with made-up data).
- `.claude/settings.json`: the `SessionStart` hook that prepares a cloud session (`scripts/cloud-setup.sh`); it does nothing on a laptop.
- `.mcp.json` configures Logfire for Claude Code. `.codex/config.toml` configures it for Codex
  and sets the project instruction size limit. `.codex/environments/environment.toml` defines
  setup and actions for local Codex worktrees.
- `Makefile`: one target per task (below). `scripts/`: what the Makefile runs (`doctor.sh`, `steps.sh`, `db-name.sh`).
- `docker-compose.yml`: the local PostgreSQL 18 on port 5434, one Compose project (`enver`) shared by every checkout of the repository.
- `.github/workflows/ci.yml`: the CI; `.github/scripts/what-changed.sh` decides which half a pull request can affect. `make check` audits the workflows with zizmor: keep `persist-credentials: false` on checkouts and pinned actions. The visor half is `make check-frontend-static` plus the Playwright tests in four parallel shards (`make check-frontend-e2e` with `E2E_SHARD=n/4`, one job each); `make check-frontend` runs both, and the required check `Frontend` fails if any of those jobs fails or is cancelled. The separate `ty (advisory)` job annotates the pull request using the editor's locked dependency. `.github/dependabot.yml`: weekly grouped dependency updates.
- `vercel.json`: one Vercel project with two services, the visor and the API (Python functions) under `/api`. `.github/workflows/deploy.yml`: migrates, then deploys production, and tells the owner on the pull request. `.github/workflows/blocked.yml`: tells the owner when something gets the label `bloqueada`.
- `.agents/skills/`: skills for agents (`.claude/skills` links here). The project's own procedures
  (`change-the-api`, `add-a-screen`, `ship-a-change`, `use-the-api`, `use-the-mcp-tools`,
  `look-at-production`) are directories; `fastapi`, `typer`, `building-pydantic-ai-agents`,
  `logfire-evals`, `logfire-gateway` and
  `logfire-instrumentation` are links to the skills those libraries ship in `backend/.venv`, so they
  follow the installed version (`make setup` creates their targets, `make check` checks them). Never
  edit a linked skill. `.vscode/`: editor settings that match the checks.

## Commands

Run everything from the repository root. No target asks for input; each ends with a reliable exit
code, and the multi-step ones print a summary of what passed and failed.

| Command | What it does |
| --- | --- |
| `make doctor` | Checks uv, Node and Docker; says how to fix what is missing. |
| `make setup` | Installs dependencies, starts PostgreSQL, migrates and generates the API schema and types. Safe to repeat. |
| `make dev` | Runs the API on :8000 and the visor on :5173 with reload. |
| `make demo` | Creates (or refills) a local demo account with made-up data and prints how to sign in. |
| `make screenshots` | Retakes `docs/screenshots/` from the demo account (needs `make demo` and `make dev` running). |
| `make icons` | Redraws the installed app's icons and iPhone start-up images (`frontend/public/`) from `frontend/public/icon.svg`. Run it when the mark, the paper colours or `frontend/scripts/splash.json` change, and commit the result. |
| `make exercises` | Regenerates the exercise catalog (`backend/src/enver/exercises.json`) from free-exercise-db at the pinned commit, keeping the pictures already in `frontend/public/exercises/` (`ARGS=--pictures` encodes them all again). Needs the network; commit the result. |
| `make check` | Everything the CI checks. Must pass before a pull request. `make check-frontend-static` and `make check-frontend-e2e` (`E2E_SHARD=1/4` for a quarter) are its visor halves. |
| `make test` | pytest and Vitest. `make e2e` runs Playwright. |
| `make coverage` | pytest with the backend lines no test runs. A report to read, with no threshold to pass. |
| `make fmt` | Formats and auto-fixes (ruff, oxfmt). |
| `make types` | Regenerates `backend/openapi.json` and `frontend/src/api/schema.d.ts`. Run it after any API change. |
| `make migrate` | Applies pending migrations to the local database. |

Single checks while working: `cd backend && uv run pytest tests/test_api.py -k healthz`, `cd frontend && npx playwright test e2e/home.spec.ts`.

## Before opening a pull request

1. `make fmt`, then `make check`. All steps must pass; the CI runs the same targets
   (`make check-backend`, `make check-frontend`).
2. If the API changed: `make types` and commit the regenerated files. The CI fails when they are stale.
3. Commit lockfiles (`backend/uv.lock`, `frontend/package-lock.json`) whenever dependencies change.

## Conventions

- **Small pull requests.** One task per branch and per pull request, against `main`. The
  description says what changes, why, what deserves attention in review and which checks passed.
  Commit subjects, PR titles and final squash subjects follow "Commit style" below.
- **Merge on green.** When the pull request is complete (final description, nothing left to
  decide), mark it with `gh pr merge --squash --auto`: GitHub merges it as soon as the required
  checks `Backend` and `Frontend` pass, and never if they fail. If the CI fails, fix and push; the
  mark stays. If the checks already passed, `--auto` refuses ("clean status"): merge with
  `gh pr merge --squash`. In every case, pass `--subject "$pr_title"` with the final PR title
  as described in `ship-a-change`. This holds only while `main` requires those checks (README, "Deploy"): the
  `ship-a-change` skill looks before marking and, on an unprotected `main`, waits for the CI itself.
- **Merging is deploying.** A push to `main` deploys through `deploy.yml` (migrate, then deploy). Nothing is deployed by hand.
- **Check production after merging.** A task that touches `backend/` ends when production runs the
  new commit without errors: `cd backend && uv run enver obs status --commit <merge commit> --wait 15`
  (exit 0: deployed, no errors; 1: errors since the deploy; 2: not deployed in time; 3: no read
  token, then say so and check by hand). Investigate any error before calling the task done. Do not
  poll production with `curl` meanwhile.
- **Tests.** Every new rule or route gets a pytest test; every visible behaviour of the visor a
  Playwright test (mocking `/api`); plain logic a unit test next to it. Before finishing a
  backend change, `make coverage` lists the lines of the files you touched that no test runs: cover
  the ones that carry a rule or an error case.
- **The visor.** In Spanish (`lang="es"`): every word a person reads is Spanish, sentence case,
  plain verbs; code, comments and tests are English. How it is built:
  - *Screens.* One screen per area in `src/features/<area>/<Area>Page.tsx`, registered in `App.tsx`
    and in `src/app/areas.ts`. A screen's views are tabs kept in the URL (`useView`, `?v=…`).
    Forms open in a `Sheet` and live in their own file (`TaskForm.tsx`), so `QuickAdd` and other
    screens can reuse them. Split a file that grows past ~400 lines.
  - *Data.* Only through the typed client in `src/api/client.ts`: `$api.useQuery('get', '/api/…')`
    and `$api.useMutation('put', '/api/…/{id}')` (TanStack Query through `openapi-react-query`).
    Types come from `schema.d.ts` (re-exported by name from `client.ts`), never redeclared. Every
    successful change refetches what is on screen and a failed one shows a toast: both happen in
    `client.ts`, so a form only calls `mutate(…, { onSuccess: onDone })`. Every screen handles
    loading, failure and "nothing yet" with `Loading`, `LoadError` and `Empty` (`src/ui/Page.tsx`).
    Show `LoadError` on `query.isLoadingError`, never on `query.isError`: a refresh that fails
    (no connection) must leave what was on screen, not replace it with an error.
  - *Look.* The theme is in `src/index.css` (read its header): each area has a colour that always
    means that area, exposed as `--accent`; set it with `style={accent('meals')}`
    (`src/app/areas.ts`) and use `bg-accent`, `text-accent`, `border-accent`, `bg-accent-soft`.
    Other colours are the tokens `paper`, `surface`, `ink`, `ink-soft`, `ink-faint`, `line`,
    `danger`: never a raw colour or a Tailwind palette colour, so dark mode keeps working.
    Inside meals, each meal of the day also has a colour (`--slot-*`, set with `slotAccent(slot)`
    from `features/meals/slots.ts`), always next to the slot's name. Inside money, each spending
    category has a colour (`--cat-1` to `--cat-8`, set with `categoryAccent` from
    `features/finance/categories.ts`) and an emoji picked from its name (`CategoryMark`), always
    next to the category's name; the month's ring is `Donut` (`src/ui/`). The net worth chart
    (`WorthChart`) tells what it is held in with `--hold-cash`, `--hold-investment` and
    `--hold-pension`, always next to their names in its legend. A recipe is drawn with
    `FoodEmoji` and `recipeEmoji` (`features/meals/emoji.ts`: the saved emoji, else one picked
    from the name), never read out (a native `<option>` is the exception: name first, then the emoji).
    Surfaces are flat (`Panel`: a border, no shadow); headings use `font-display`. Build screens
    from `src/ui/` (`Button`, `Sheet`, `Field`, `Tick`, `Tabs`, `Page`, `Meter`, `LineChart`,
    `Donut`, `DeleteButton`) and add a primitive there when two screens need the same thing. Phone first:
    every screen works at 375 px wide, with touch targets of at least 40 px.
  - *Dates and money.* A day is the string `YYYY-MM-DD` and money an integer of cents; format and
    parse them only with `src/lib/dates.ts` and `src/lib/money.ts`.
  - *Tests.* Plain logic goes in a `.ts` file with a Vitest test next to it (never name two files
    that differ only in case: macOS cannot tell them apart). Every visible behaviour gets a
    Playwright test in `e2e/<area>.spec.ts` that starts from `mockApi` (`e2e/api.ts`) and finds
    things the way a person does (`getByRole`, `getByLabel`), on desktop and phone.
  - *Without a connection.* The service worker (`src/sw.ts`) keeps the app, never data: do not
    make it answer or store `/api`, and keep it one script with no imports. It only exists in a
    build, so `make dev` never has it: its tests are `npx playwright test --project=installed`,
    and to look at it by hand, `npx vite build && npx vite preview` (which sends `/api` to the
    local API). A file the app needs to run must be under `assets/` in the build (anything
    imported from `src/`) to be kept on the device; `public/` is not, except the mark.
    The data a person last saw is kept by the app itself (`src/offline/`): every query answered
    through `$api.useQuery` is kept on the device and shown again without a connection, so a
    new screen needs nothing to work read-only. A route whose data only the settings read, or
    that must not stay on a device, goes in `NOT_KEPT` (`src/offline/copy.ts`). Without a
    connection a save fails and says so, except a tick (a task, a habit, a line of the shopping
    list): those go through `send` (`src/offline/outbox.ts`), with or without a connection,
    and wait on the device until they are sent. To let another action wait, it must set one
    thing to one state and be harmless when repeated, on a route that says only that (never
    one that adds or creates): add its kind to `Change`, `target` and `KINDS` in `queue.ts`,
    its request and its line in `confirm` in `outbox.ts` (what writes a tick the server took
    into the data in memory, or it flickers), and how it shows while it waits in `overlay.ts`,
    laid over the data where the screen reads it (`usePending`). The queue is stored on
    devices: never change the shape of a kind that exists, add another. No request waits for
    ever: past its limit (`src/api/patience.ts`, longer for the assistant and imports) it fails
    like one without a connection. An open page reloads itself into a new version once its new
    worker takes over, when it goes to the background or comes back and no form is open
    (`src/offline/update.ts`). In a test,
    `api.offline(true)` (`e2e/api.ts`) takes the
    connection away; opening the app again without one needs the worker, so that goes in
    `e2e/offline.spec.ts`.
  - *Libraries.* React Router, TanStack Query and lucide-react (icons) are in. Add another only
    when the visor needs it, in its own pull request; charts are plain SVG (`LineChart`).
- **SQL, no ORM.** Queries are plain SQL run with asyncpg, with `$1` parameters (never string
  formatting: ruff's `S608` rejects it), next to the code that uses them; rows become Pydantic models right there. Write the
  SQL yourself and do not add an ORM or a query builder: explicit SQL is easier to review and test.
- **Migrations.** A schema change is a new file `backend/src/enver/db/migrations/NNNN_short_name.sql`
  (next number). Never edit an applied migration: the runner stores checksums and refuses changed files.
  The runner is idempotent and takes a PostgreSQL advisory lock, so concurrent starts are safe.
  Each file runs in one transaction: a statement PostgreSQL refuses inside one (`CREATE INDEX
  CONCURRENTLY`) fails; the docstring of `db/migrate.py` says what to do instead.
- **Git worktrees.** Several worktrees can run `make setup`, `make check` and the tests at the same
  time. They share the local PostgreSQL, and each worktree has its own databases in it,
  a development database named by `bash scripts/db-name.sh` and its disposable `-test` database.
  The main checkout keeps `enver` for development. `make db-up` creates them and writes the worktree's
  `ENVER_DATABASE_URL` to its `backend/.env`, so `make`, the app and the CLI all use them. `make db-down`
  stops PostgreSQL for every checkout. A removed worktree's databases stay: `docker compose exec
  postgres psql -U enver -l` lists them and `docker compose exec postgres dropdb -U enver <name>` drops one.
- **No caching by default.** Every API response carries `Cache-Control: no-store` unless its route
  sets `Cache-Control` itself (`api/main.py`), so no shared cache serves one caller's response to
  another. Set it only on routes whose data is public.
- **Sign-in.** Protect a route with a `user: CurrentUser` parameter (`AdminUser` for
  administrators) from `auth/deps.py`: 401 without credentials, 403 without permission.
  `CurrentUser` and `ConnectionDep` share one connection of the pool, kept until the response
  is sent, and the pool is small: a route that waits on the network takes `BriefUser` and
  `DatabaseDep` instead (never `ConnectionDep`), and a connection only around its queries
  (`async with database.acquire() as conn:`). The
  browser sends the session cookie by itself, and scripts an API key (`Authorization: Bearer`).
  Keep the invariants in `auth/__init__.py`, which `tests/test_auth.py` checks: the session token
  never goes in JSON, tokens are stored hashed, no GET changes state, a cookie request that
  changes state passes `check_same_origin`. `0002_auth.sql` never changes: extend the tables in a
  new migration. Accounts are created with the CLI (`users create`); there is no sign-up route.
- **Background jobs.** Work that may fail or take long leaves the request: add an async task
  `(conn, payload)` to `TASKS` in `jobs/tasks.py`, queue it with `await queue.enqueue(conn, "name",
  {...})` inside the route's transaction, and call `queue.run_soon(background, request)` (a
  `BackgroundTasks` parameter) so it starts after the response. Periodic tasks go in `SCHEDULE`
  (`Every(minutes=…)`, `Daily(at=…)`, UTC). Delivery is at least once: tasks must be safe to
  repeat and short (a lease of 5 minutes); failures retry 5 times, then `jobs failed` lists them.
  The API process runs them while awake; `.github/workflows/jobs-tick.yml` calls `/api/jobs/tick` every 10 minutes.
- **The agent.** Agent code lives in `agent/`: instructions in `assistant.py` (more
  agents next to it), the model only from `ENVER_AI_MODEL` and the provider's own key variable, never
  a key in code. The agent is built without a model, so the API starts without a key and
  `/api/assistant` answers 503 until one is set. Every run passes `assistant.LIMITS`. Tests never call
  a real model (`tests/conftest.py` blocks it): they script one with the `model` fixture
  (`model([call("add_task", title="…")], [done("…")])`, a `FunctionModel`), as `tests/test_agent.py`
  does. The route needs a signed-in user (`CurrentUser`).
  The assistant gets a tool only by name: a new MCP tool (`api/mcp_tools.py`) goes in
  `ASSISTANT_TOOLS` or in `LEFT_OUT` with its reason (`agent/tools.py`; a test fails until it is in
  one), and one that writes also says what it changed (`CHANGES`) and, if it would overwrite, how
  to see what is there (`ALREADY_THERE`). It only adds, each change in its own transaction; what
  changed is reported from the saved row, never from the model's words; the client never sends
  the conversation, only the id of a question (`agent/conversations.py`). A recording
  (`agent/voice.py`) is transcribed first and never stored, traced or kept in a conversation;
  its tests script the model that listens with the `listen` fixture (`tests/test_voice.py`).
  The `building-pydantic-ai-agents` skill has the patterns; Logfire is already set up for the
  agent (`instrument_agent` in `observability.py`): its traces keep the metadata of a run (model,
  tokens, tools, duration), never what the person said, what a tool received or a file's content.
  The default model goes through the Pydantic AI Gateway (`gateway/…`, the `logfire-gateway`
  skill); only Google's provider is installed.
- **Configuration.** New settings go in `settings.py` with a local default and the `ENVER_` prefix,
  and in `backend/.env.example`. Secrets never enter the repository; everything runs locally without credentials.
- **Library skills are generic; this file wins.** Where a linked library skill and this file or
  the project's own skills disagree, follow this project. Known differences: the `fastapi` skill
  runs the app with `fastapi dev` (here `make dev`) and suggests FastAPI's native OpenTelemetry,
  but Logfire traces the requests here (`observability.py`);
  it suggests SQLModel, but queries here are plain SQL with asyncpg ("SQL, no ORM");
  it presents FastAPI Cloud as the way to deploy, but this project deploys to Vercel ("Deploy");
  its suggested ty runs in VS Code and in an advisory CI job. The required type check uses Pyright.
  `logfire-instrumentation` suggests `logfire run` and its own `configure()`, but Logfire is
  configured once in `observability.py` (add `instrument_*()` calls there). Skip its first and last
  steps, signing in (`whoami`, `auth`, `projects`) and checking that data reached Logfire: work on
  the code without signing in, verify with pytest (tests never send) and, after a deploy, with
  `obs status`. Logfire accounts, projects and tokens are for the user.
  `building-pydantic-ai-agents`, `logfire-evals` and `logfire-gateway` start with a model in
  `Agent(...)`, `logfire.configure()` next to the agent and Logfire or Gateway sign-in
  (`logfire-cli auth`, `whoami`, keys), and say not to use `send_to_logfire='if-token-present'`:
  here the agent has no model of its own (`ENVER_AI_MODEL`), Logfire is configured once in
  `observability.py` with `if-token-present` on purpose (nothing is sent without a token), and
  keys are for the user.
- **No repeated work.** Read what the task needs, not every file. Run long commands (`make check`,
  Playwright) once at the end, in the background if your tool allows it, and do not spend turns
  saying they are still running.
- **Generated files.** `backend/openapi.json`, `frontend/src/api/schema.d.ts` and the lockfiles are generated:
  regenerate them, never edit them by hand.
- **Dependencies.** uv and npm only install releases that are at least 7 days old, and Dependabot
  waits as long: a compromised release is usually found and withdrawn within days. A newer version
  fails to resolve, so pick an older one. Exempting a package for an urgent fix needs the user's
  go-ahead: `exclude-newer-package = { <name> = false }` in `backend/pyproject.toml`, or
  `npm install --min-release-age=0 <name>@<version>` in `frontend/`.
  Dependabot's updates within a range only change the lockfiles. Raise a range in
  `backend/pyproject.toml` or `frontend/package.json` only when the code needs the newer version:
  the template owns those lines, and `copier update` conflicts where both sides changed one.

## Commit style

This project's saved Copier answer is `commit_style=gitmoji`. Apply it to every new
agent-authored commit subject, PR title and final squash subject. Use one concise English
imperative sentence describing the result, without a trailing period; explain why in the body.

Format: `<emoji> <summary>`, with exactly one Unicode emoji and one space (no `:shortcodes:`).
Use this small Gitmoji-based vocabulary; choose the main purpose of a mixed change, not every
file it touches. A feature's tests and docs keep the feature category; separate test-only or
docs-only changes use their own category.

| Emoji | Purpose | Example |
| --- | --- | --- |
| ✨ | Feature, including the initial project | `✨ Add account export` |
| 🐛 | Bug fix | `🐛 Reject expired sessions` |
| 📝 | Documentation only | `📝 Explain local setup` |
| ♻️ | Refactoring without behavior changes | `♻️ Extract session lookup` |
| ✅ | Tests only | `✅ Cover expired sessions` |
| 👷 | CI and build workflows | `👷 Run browser tests in CI` |
| ⬆️ | Dependency upgrades | `⬆️ Upgrade FastAPI` |
| 🔧 | Configuration and other maintenance | `🔧 Configure the test database` |

The summary must make sense without the emoji: it is a visual cue, not the only explanation.

For the PR and squash, summarize the whole change; individual commits describe their own result.
Before merging, normalize the final PR title (including bot PRs), explicitly use it as the squash
subject, and verify the resulting commit on `main`. Do not rewrite existing commits to change
their style. Describe breaking changes and migration steps in words in the body and release notes.
This is not Conventional Commits and does not automate versions or changelogs; tools expecting
`feat:` / `fix:` need a separate project decision and configuration. No commit hook is required.

To change the saved choice, use `copier update --defaults --data commit_style=plain` (without
emojis) or `--data commit_style=gitmoji`. Commit `.copier-answers.yml` and the rendered instructions;
future updates keep that answer. Projects without this answer take `gitmoji` on their first update;
pass `--data commit_style=plain` on that update to retain the previous plain style.

## Deploy

Visor and API are one Vercel project and one domain (`vercel.json`); the API runs as Python functions. The database is Neon through its pooler (small pool per instance, no statement cache);
`deploy.yml` migrates with the direct connection string and then deploys. Logfire receives the traces when `LOGFIRE_TOKEN` is set. The agent needs its model's key on the platform (`PYDANTIC_AI_GATEWAY_API_KEY` for the default model, which goes through the Pydantic AI Gateway). The first administrator is created with the CLI against the production database (README, "Accounts").
The one-time manual steps (accounts, secrets, variables) are in the README, "Deploy". Never create
or change cloud services without the user's explicit go-ahead.

## Template updates

The project can take later improvements of its template: with a clean worktree, run
`copier update --defaults` (add `--vcs-ref=HEAD` for the template's latest commit), resolve any
conflict markers, run `make setup` and `make check`, and open a pull request with the result.
Read the template's release notes first, from the project's version (`_commit` in
`.copier-answers.yml`) to the latest; the template's repository is `_src_path` there. They name any
new default the project would take and the `--data` that keeps the old behavior: tell the user
before taking one.
