#!/usr/bin/env bash
# Prepare a Claude Code cloud session (claude.ai/code) so that `make check` runs there.
#
# The SessionStart hook in .claude/settings.json runs it at the start of every session; outside
# a cloud session it does nothing. Safe to repeat. It never fails the session: when a step does
# not work it says which one, and the agent fixes it (docs/cloud-sessions.md).
#
# The session does not wait for the slow part. The hook does the quick part (the variables the
# session needs, and saying what the environment gives access to) and leaves PostgreSQL and
# `make setup` running in the background, about half a minute. Before the first `make` or test,
# `bash scripts/cloud-setup.sh --wait` waits for that part and prints its result.
#
# Where no hook runs (a thread of a Claude Project never runs a repository's hooks), `--wait`
# does all of it: it starts the set-up when nothing has prepared this machine, or when
# PostgreSQL is gone because the machine was paused, and then waits. The variables the hook
# would have given to every command are then kept in a file that `make` reads by itself.
#
# What differs from a laptop, and what this does about it:
#   - No running Docker: the image's own PostgreSQL is started on the port the project expects
#     (5434), with the same user and password as docker-compose.yml.
#   - Node comes with an older npm: frontend/.npmrc needs npm 11.10 or newer.
#   - Playwright cannot download its browser (those hosts are outside the default network
#     allowlist): the browser tests use the Chrome the image ships (ENVER_CHROME_PATH).
#   - No Logfire read token for `enver obs status`: when the environment has a Logfire key as a
#     network secret, the proxy puts it on every request to Logfire, replacing whatever the
#     request carried. So a placeholder read token is enough to let the command start, and the
#     script sets one only after checking that Logfire answers with it.
set -uo pipefail

# Where this keeps its files (the tests give it a directory of their own).
DIR=${ENVER_CLOUD_SETUP_DIR:-/tmp}
LOG=$DIR/enver-cloud-setup.log
# "running" while the background part works; then "ready ..." or "NOT fully ready" and the list.
STATUS=$DIR/enver-cloud-setup.status
# The variables for the session's later commands, when no hook hands this a file for them
# (`keep`, below). The Makefile gives it to its commands; its name is the same there.
KEPT=$DIR/enver-cloud-env.sh
PORT=5434
problems=()

pg_ready() { command -v pg_isready >/dev/null 2>&1 && pg_isready -q -h localhost -p "$PORT"; }

if [ "${1:-}" = "--wait" ]; then
  if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
    if [ ! -f "$STATUS" ]; then
      echo "[cloud-setup] nothing to wait for: the set-up has not run here"
      exit 0
    fi
  elif [ ! -f "$STATUS" ] || { grep -q '^ready' "$STATUS" && ! pg_ready; }; then
    # No hook prepared this machine, or it was paused and its PostgreSQL is gone.
    bash "$0"
  fi
  for _ in $(seq 1 600); do
    [ "$(head -n1 "$STATUS")" = running ] || break
    sleep 1
  done
  sed 's/^/[cloud-setup] /' "$STATUS"
  grep -q '^ready' "$STATUS"
  exit
fi

[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "$(dirname "$0")/.."

say() { printf '[cloud-setup] %s\n' "$*"; }

as_root() {
  if [ "$(id -u)" = 0 ]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo -n "$@"
  else
    return 1
  fi
}

# A variable for this script and for every later command of the session: in the file the hook
# gives for that, which Claude Code reads before each command, or in a file of this script's.
keep() {
  printf 'export %s=%q\n' "$1" "$2" >> "${CLAUDE_ENV_FILE:-$KEPT}"
  export "$1=$2"
}

# Writes the result of the background part where `--wait` reads it.
finish() {
  if [ ${#problems[@]} -eq 0 ]; then
    printf 'ready: dependencies installed, PostgreSQL on :%s, migrations applied.\n' "$PORT" > "$STATUS.new"
  else
    printf 'NOT fully ready. Fix these before relying on `make check` (full log: %s; guide: docs/cloud-sessions.md):\n' "$LOG" > "$STATUS.new"
    printf '  - %s\n' "${problems[@]}" >> "$STATUS.new"
  fi
  mv "$STATUS.new" "$STATUS"
}

# The slow part: npm, PostgreSQL and `make setup`, started below with --background --------
if [ "${1:-}" = "--background" ]; then
  # Some images ship a Node whose own npm is missing (a global update left half done): install
  # it again with the npm of another Node in the image, run by this Node so that it lands here.
  if ! command -v npm >/dev/null 2>&1; then
    for cli in /opt/node*/lib/node_modules/npm/bin/npm-cli.js; do
      if [ -f "$cli" ] && node "$cli" install -g npm@11 >> "$LOG" 2>&1; then break; fi
    done
    hash -r
  fi
  npm_version=$(npm --version 2>/dev/null || echo 0)
  oldest=$(printf '%s\n11.10.0\n' "$npm_version" | sort -V | head -n1)
  if [ "$oldest" != "11.10.0" ]; then
    if ! npm install -g npm@11 >> "$LOG" 2>&1 && ! as_root npm install -g npm@11 >> "$LOG" 2>&1; then
      problems+=("npm $npm_version is older than 11.10 and could not be updated")
    fi
  fi

  if ! pg_ready && ! docker info >/dev/null 2>&1; then
    for conf in /etc/postgresql/*/main/postgresql.conf; do
      if [ -f "$conf" ]; then
        as_root sed -i -E "s/^#?port = .*/port = $PORT/" "$conf"
      fi
    done
    as_root service postgresql restart >> "$LOG" 2>&1
    for _ in $(seq 1 30); do
      if pg_ready; then break; fi
      sleep 1
    done
    if pg_ready; then
      # The same account as docker-compose.yml. Repeating it only reports that they exist.
      as_root su postgres -c "psql -p $PORT -q -c \"CREATE ROLE enver LOGIN SUPERUSER PASSWORD 'enver'\"" >> "$LOG" 2>&1
      as_root su postgres -c "psql -p $PORT -q -c \"CREATE DATABASE enver OWNER enver\"" >> "$LOG" 2>&1
    else
      problems+=("PostgreSQL did not start on port $PORT (see $LOG)")
    fi
  fi

  # The project's own setup: dependencies, databases, migrations, API types.
  if ! make setup >> "$LOG" 2>&1; then
    failed=$(grep -E '^  FAIL' "$LOG" | tr '\n' ';')
    problems+=("make setup failed: $failed")
  fi
  finish
  exit 0
fi

# The quick part, which the session waits for ----------------------------------------------
: > "$LOG"
# This script's own file starts empty each time; the hook's file is Claude Code's.
[ -n "${CLAUDE_ENV_FILE:-}" ] || : > "$KEPT"

if ! command -v make >/dev/null 2>&1; then
  as_root apt-get install -y -q make >> "$LOG" 2>&1 \
    || problems+=("make is missing and could not be installed")
fi

if ! command -v uv >/dev/null 2>&1; then
  if curl -LsSf https://astral.sh/uv/install.sh | sh >> "$LOG" 2>&1; then
    keep PATH "$HOME/.local/bin:$PATH"
  else
    problems+=("uv is missing and could not be installed")
  fi
fi

# Browser for Playwright.
chrome=${CHROME_PATH:-/usr/bin/google-chrome}
if [ -x "$chrome" ]; then
  keep ENVER_CHROME_PATH "$chrome"
else
  problems+=("no Chrome at $chrome: the browser tests need one, or network access to Playwright's downloads")
fi

# Logfire for `enver obs status`. A real token wins; without one, a placeholder that the proxy
# replaces with the environment's Logfire key. Not a problem when it is missing: production
# checks then fall back to $ENVER_URL/api/healthz (docs/cloud-sessions.md, "Letting cloud
# sessions see production").
if [ -z "${LOGFIRE_READ_TOKEN:-}" ] && [ ! -s "$HOME/.config/enver/logfire-read-token" ]; then
  case "${LOGFIRE_MCP_URL:-}" in
    *logfire-us.*) region=us ;;
    *) region=eu ;;
  esac
  placeholder="pylf_v1_${region}_placeholder"
  answer=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -G \
    "https://logfire-$region.pydantic.dev/v1/query" --data-urlencode "sql=SELECT 1" \
    -H "Accept: application/json" -H "Authorization: $placeholder" 2>> "$LOG")
  if [ "$answer" = 200 ]; then
    keep LOGFIRE_READ_TOKEN "$placeholder"
  else
    echo "Logfire ($region) answered ${answer:-nothing}: enver obs status has no access" >> "$LOG"
  fi
fi

# What this environment gives access to, so that the session knows it without guessing.
if [ -n "${ENVER_URL:-}" ]; then
  access="the owner's account through the API (ENVER_URL is set; skill use-the-api)"
else
  access="no access to the owner's account (ENVER_URL is not set; use make demo)"
fi
if [ -n "${LOGFIRE_READ_TOKEN:-}" ] || [ -s "$HOME/.config/enver/logfire-read-token" ]; then
  access="$access; production through Logfire (skill look-at-production)"
else
  access="$access; no Logfire access"
fi

if [ ${#problems[@]} -eq 0 ]; then
  echo running > "$STATUS"
  setsid nohup bash "$0" --background < /dev/null >> "$LOG" 2>&1 &
  say "preparing in the background (PostgreSQL on :$PORT and \`make setup\`, about half a minute). Run \`bash scripts/cloud-setup.sh --wait\` before the first \`make\` or test. Access: $access."
else
  finish
  sed 's/^/[cloud-setup] /' "$STATUS"
  say "Access: $access."
fi
if [ -z "${CLAUDE_ENV_FILE:-}" ]; then
  say "No start-up hook ran here, so the session's variables are in $KEPT. \`make\` reads it by itself; start any other command that needs them (a single Playwright test, \`enver obs status\`) with \`. $KEPT &&\`."
fi
exit 0
