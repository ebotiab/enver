# Working on Enver with Codex

## Desktop app and CLI

Open the repository folder in Codex, or run `codex` from its root. Trust the checkout when
Codex asks so it can load `.codex/config.toml`. That file gives Codex enough room to read
the whole of [AGENTS.md](../AGENTS.md). Claude Code imports the same file through
`CLAUDE.md`. CI checks the import and the byte limit. Both clients discover the project
procedures in `.agents/skills/`.

On a fresh checkout, start Docker and run `make setup`. This installs the dependencies,
resolves the library skills, and prepares PostgreSQL and the browser tests. In the desktop
app, select the **Enver** local environment when creating a worktree. Its setup runs the same
command. Each worktree gets its own development and disposable test databases.

| What you want to do | From the repository root | Desktop action |
| --- | --- | --- |
| Load or refill the local account with made-up data | `make demo` (prints the sign-in details) | Integrated terminal |
| Open the visor | `make dev`, then open `http://localhost:5173` | **Start Enver** |
| Run the checks used by CI | `make check` | **Run checks** |

To continue Claude Code's work in Codex or the other way around, open the same branch and
issue or pull request. Use separate worktrees for simultaneous changes. When two copies of
the app are running, give the second one free ports, for example
`make dev API_PORT=8100 WEB_PORT=5174`. For how Codex starts worktrees and runs actions,
see the [local environment guide](https://learn.chatgpt.com/docs/environments/local-environment).

## Codex Cloud

Choose **Work in → Cloud** and select the environment for this repository. A fresh chat
gets a checkout and a local PostgreSQL instance for development and tests. For new work on
`main`, the start instructions fast-forward a clean checkout to the current remote commit.
For a pull request or a task in progress, work from its requested revision. Use `make demo`
when you want to refill the demo account and `make check` before shipping a change.

To see the app, ask Codex to run `make dev` and open `http://localhost:5173` in the cloud
computer's browser. The browser and its demo data are available through that chat's
**Desktop** view.

Follow these steps to prepare the environment in another workspace.

1. In **Settings → Codex Cloud → Environments**, choose **Create environment**. Select
   the Enver repository from the GitHub connection and its `main` branch. Choose **Only me**
   for a private environment.
2. Use Docker Compose, uv, Node and npm as checked by `make doctor`. If using the image's
   Chromium, set `ENVER_CHROME_PATH` to its executable in the environment variables for
   both installation and future chats. Set `API_PORT=8100` if that port is free. The cloud
   browser uses port 8000.
3. Have the **Install script** run `make setup` from the checkout. For new work on `main`,
   have the **Start skill** fetch `origin/main`, fast-forward a clean checkout and rerun
   `make setup` when dependency locks change. Run `make migrate` on each new chat.
   It brings up PostgreSQL on port 5434, provisions the
   databases and applies pending migrations. Check readiness with
   `docker compose exec -T postgres pg_isready -U enver -d enver`.
4. Run `make check`, create the demo account with `make demo`, then run
   `make dev API_PORT=8100`. Verify
   `http://127.0.0.1:8100/api/healthz` and sign in through `http://localhost:5173` in the
   cloud browser. Save and publish the environment, then check startup in a fresh cloud chat.

The GitHub connection supplies access to the code. Development, the demo and checks run
without service keys. The [Codex Cloud guide](https://learn.chatgpt.com/docs/environments/cloud-environments)
describes publication, repository access and secret storage.

## Sharing the work with Claude Code

[AGENTS.md](../AGENTS.md), "Two agents", says which work is Codex's and which is Claude Code's,
and how each reviews the other. Codex takes the issues labelled `agente: codex`. To have it
review Claude Code's pull requests, connect the repository in Codex's settings and turn on
**Automatic review** for it, or comment `@codex review` on a pull request; what it looks for is
in "Code Review Rules" in the same file
([Review GitHub pull requests with Codex](https://learn.chatgpt.com/docs/third-party/github)).

## Optional service access

- **Read production telemetry from local Codex.** From this checkout run
  `codex mcp get logfire` to see the endpoint, then `codex mcp login logfire` to authorize
  Logfire in your browser. The repository uses the EU endpoint. For a US project, pass
  `-c 'mcp_servers.logfire.url="https://logfire-us.pydantic.dev/mcp"'` to Codex for login
  and subsequent sessions. The separate `enver obs status` command uses a Logfire read
  token as described in the [deployment guide](../README.md#deploy).
- **Use an Enver account from Codex Cloud.** For a task that needs the owner's real
  account, the owner runs `uv run enver api-keys create --email you@example.com --name codex-cloud`
  from `backend/` in their trusted administration terminal for that installation. Use the
  account's email and store the key when it is printed. See [Using Enver from a script](agents-api.md#a-key).
  In the environment settings, add the installation's HTTPS origin as the variable
  `ENVER_URL`. Under **HTTP secrets**, add `ENVER_API_KEY` with that key as its value and
  only the installation's hostname as its allowed domain. Supply the value in the settings
  field and keep it out of chats and Git. Save and publish the change for future chats.
  The cloud proxy substitutes the secret when the request sends
  `Authorization: Bearer $ENVER_API_KEY` to that host. This read-only check prints the HTTP status.

  ```bash
  curl -sS -o /dev/null -w '%{http_code}\n' \
    -H "Authorization: Bearer $ENVER_API_KEY" "$ENVER_URL/api/auth/me"
  ```

  A 200 confirms account access. The owner can revoke the key using its ID in the same
  administration terminal. Production database and deployment credentials stay with the owner.
- **Try Enver's built-in assistant with a live model.** Its default provider is Pydantic AI
  Gateway. Use the Gateway's Connect page to create a key with a spending limit and obtain
  the regional base URL. For a cloud demo, store the key as the HTTP secret
  `PYDANTIC_AI_GATEWAY_API_KEY` scoped to the gateway host and set
  `PYDANTIC_AI_GATEWAY_BASE_URL` to that URL. The automated tests use a test model.
  See the [provider settings in the deployment guide](../README.md#deploy).
