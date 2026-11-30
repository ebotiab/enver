# Working on Enver from a cloud session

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

The script prints one line with the result. If it says "NOT fully ready", it lists what failed
and keeps the full log in `/tmp/enver-cloud-setup.log`: fixing that comes before the task.

## What a cloud session does not have

- **Your private notes and data.** `CLAUDE.local.md`, the production connection strings and
  anything else that is not in the repository stay on your computer. A cloud session works with
  the demo data (`make demo`) and never touches production directly.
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
3. Do not put production secrets in the environment: a cloud session does not need them.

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

It pushes its branch and opens a pull request; it does not merge. Merging to `main` deploys to
production, where the real data is, so that step is the owner's: read the pull request, check
that the CI passed, and merge it (GitHub's app is enough). Then the deploy workflow migrates
and deploys.
