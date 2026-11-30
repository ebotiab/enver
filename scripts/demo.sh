#!/usr/bin/env bash
# Create (or refill) a local demo account with made-up data, to try the app: `make demo`.
#
# Local development only: the password below is public, so the script refuses any database that
# is not on this machine. Sign in at http://localhost:5173 with the email and password it prints.
set -euo pipefail

EMAIL="demo@example.com"
PASSWORD="enver-demo-local"

cd "$(dirname "$0")/../backend"
url="${ENVER_DATABASE_URL:-${DATABASE_URL:-}}"
if [ -z "$url" ] && [ -f .env ]; then
  url="$(grep -E '^(ENVER_)?DATABASE_URL=' .env | tail -1 | cut -d= -f2- || true)"
fi
case "$url" in
  "" | *@localhost[:/]* | *@127.0.0.1[:/]*) ;;
  *)
    echo "make demo is for the local database only; DATABASE_URL points somewhere else." >&2
    exit 1
    ;;
esac

uv run enver migrate
printf '%s\n' "$PASSWORD" | uv run enver users create --email "$EMAIL" 2>/dev/null \
  || echo "The account $EMAIL already exists: refilling it."
uv run enver data demo --email "$EMAIL" --replace
echo
echo "Sign in at http://localhost:5173 (make dev) with $EMAIL / $PASSWORD"
