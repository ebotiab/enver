# Tasks for Enver. `make help` lists them.
#
# Every target runs without prompts and ends with a reliable exit code; the multi-step ones
# (setup, check, test) keep going after a failure and finish with a short summary
# (scripts/steps.sh). The CI runs `make check-backend` and `make check-frontend`: the same steps.
SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
MAKEFLAGS += --no-print-directory

# A cloud session that no start-up hook prepared (a thread of a Claude Project) keeps the
# variables its commands need in this file (scripts/cloud-setup.sh): bash reads it before each
# recipe. A laptop never has it.
CLOUD_ENV := $(or $(ENVER_CLOUD_SETUP_DIR),/tmp)/enver-cloud-env.sh
ifneq ($(wildcard $(CLOUD_ENV)),)
export BASH_ENV := $(CLOUD_ENV)
endif

API_PORT ?= 8000
WEB_PORT ?= 5173
# This checkout's local database, in the PostgreSQL every checkout shares (docker-compose.yml):
# enver in the main checkout, a distinct name in a git worktree, so that worktrees can run
# `make setup` and `make check` at the same time (scripts/db-name.sh).
DB_NAME := $(shell bash scripts/db-name.sh)
ifeq ($(strip $(DB_NAME)),)
$(error Could not determine this checkout's database name)
endif
LOCAL_POSTGRES := postgresql://enver:enver@localhost:5434
# pytest's throwaway database (emptied by the tests). The CI sets its own.
TEST_DATABASE_URL ?= $(LOCAL_POSTGRES)/$(DB_NAME)-test
STEPS := bash scripts/steps.sh

BACKEND_STEPS := \
	"Python format (ruff format)::cd backend && uv run ruff format --check ." \
	"Python lint (ruff check)::cd backend && uv run ruff check ." \
	"Workflows (zizmor)::cd backend && uv run zizmor --offline --no-progress ../.github" \
	"Python types (pyright)::cd backend && uv run pyright" \
	"OpenAPI schema up to date (backend/openapi.json)::$(MAKE) openapi-check" \
	"Python tests (pytest + PostgreSQL)::cd backend && ENVER_TEST_DATABASE_URL='$(TEST_DATABASE_URL)' uv run pytest" \
	"Shared agent instructions and library skills::uv run --project backend python scripts/check-agent-docs.py && bash scripts/check-skills.sh"

FRONTEND_STATIC_STEPS := \
	"Visor format (oxfmt)::cd frontend && npm run --silent fmt:check" \
	"Visor lint (oxlint)::cd frontend && npm run --silent lint" \
	"Visor types (tsc)::cd frontend && npm run --silent typecheck" \
	"API types up to date (frontend/src/api/schema.d.ts)::$(MAKE) schema-check" \
	"Visor unit tests (Vitest)::cd frontend && npm run --silent test" \
	"Visor build (vite build)::cd frontend && npx vite build"

# E2E_SHARD=2/4 runs only the second quarter of the browser tests (the CI runs four such jobs in
# parallel, each with its own check); unset, it runs them all.
FRONTEND_E2E_STEPS := \
	"Visor browser tests (Playwright)::cd frontend && npx playwright test $${E2E_SHARD:+--shard=$${E2E_SHARD}}"

.PHONY: help doctor setup dev demo screenshots icons exercises check check-backend check-frontend check-frontend-static check-frontend-e2e e2e schema-check test coverage fmt types openapi-check migrate db-up db-down

help: ## List the tasks
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  make %-15s %s\n", $$1, $$2}'

doctor: ## Check the tools (uv, Node, Docker) and say how to fix what is missing
	@bash scripts/doctor.sh

setup: ## Install dependencies, start PostgreSQL, migrate and generate the API schema and types
	@bash scripts/doctor.sh
	@$(STEPS) \
		"Python dependencies (uv sync)::cd backend && uv sync" \
		"Visor dependencies (npm)::cd frontend && if [ -f package-lock.json ]; then npm ci; else npm install; fi" \
		"Playwright browser (Chromium)::cd frontend && if [ -n \"$${ENVER_CHROME_PATH:-}\" ]; then echo \"Using the Chrome at $${ENVER_CHROME_PATH:-}\"; else npx playwright install chromium; fi" \
		"PostgreSQL (docker compose)::$(MAKE) db-up" \
		"Migrations::cd backend && uv run enver migrate" \
		"API schema and types::$(MAKE) types"

dev: ## Run the API (:$(API_PORT)) and the visor (:$(WEB_PORT)) with reload; Ctrl-C stops both
	@$(MAKE) migrate
	@trap 'kill 0' EXIT INT TERM; \
		(cd backend && uv run uvicorn enver.api.main:app --reload --port $(API_PORT)) & \
		(cd frontend && API_PORT=$(API_PORT) npm run dev -- --port $(WEB_PORT) --strictPort) & \
		wait

demo: ## Create a local demo account filled with made-up data (prints how to sign in)
	@$(MAKE) db-up
	@bash scripts/demo.sh

screenshots: ## Retake the docs' screenshots from the demo account (needs `make demo` and `make dev` running)
	@cd frontend && node scripts/screenshots.mjs

icons: ## Redraw the installed app's icons and iPhone start-up images from frontend/public/icon.svg
	@cd frontend && node scripts/icons.mjs

exercises: ## Regenerate the exercise catalog and its pictures from free-exercise-db (docs/exercise-catalog.md)
	@cd frontend && node scripts/exercises.mjs $(ARGS)

check: ## Everything the CI checks: format, lint, types, API contract, tests, build, Playwright
	@$(MAKE) db-up
	@$(STEPS) $(BACKEND_STEPS) $(FRONTEND_STATIC_STEPS) $(FRONTEND_E2E_STEPS)

check-backend: ## The backend half of `make check`
	@$(if $(CI),true,$(MAKE) db-up)
	@$(STEPS) $(BACKEND_STEPS)

check-frontend: ## The visor half of `make check`
	@$(STEPS) $(FRONTEND_STATIC_STEPS) $(FRONTEND_E2E_STEPS)

check-frontend-static: ## The visor half without the browser tests (the CI runs it apart from them)
	@$(STEPS) $(FRONTEND_STATIC_STEPS)

check-frontend-e2e: ## Only the browser tests, all of them or one shard (E2E_SHARD=1/4)
	@$(STEPS) $(FRONTEND_E2E_STEPS)

test: ## Run the tests: pytest against PostgreSQL and Vitest (Playwright: make e2e)
	@$(if $(CI),true,$(MAKE) db-up)
	@$(STEPS) \
		"Python tests (pytest)::cd backend && ENVER_TEST_DATABASE_URL='$(TEST_DATABASE_URL)' uv run pytest" \
		"Visor unit tests (Vitest)::cd frontend && npm run --silent test"

coverage: ## Which backend lines no test runs (pytest-cov): a report to read, no threshold
	@$(if $(CI),true,$(MAKE) db-up)
	@cd backend && ENVER_TEST_DATABASE_URL='$(TEST_DATABASE_URL)' uv run pytest --cov --cov-report=term-missing:skip-covered

e2e: ## Run the Playwright browser tests (they answer /api themselves)
	@cd frontend && npx playwright test

fmt: ## Format and auto-fix: ruff and oxfmt
	@cd backend && uv run ruff format . && uv run ruff check --fix .
	@cd frontend && npm run --silent fmt

types: ## Regenerate backend/openapi.json and the visor's API types after changing the API
	@cd backend && uv run enver openapi --output openapi.json
	@cd frontend && npm run --silent types

openapi-check: ## Fail if backend/openapi.json does not match the code
	@cd backend && uv run enver openapi | diff -u openapi.json - \
		|| { echo "backend/openapi.json is out of date: run 'make types' and commit the result."; exit 1; }

schema-check: ## Fail if frontend/src/api/schema.d.ts does not match backend/openapi.json
	@cd frontend && npm run --silent types:print | diff -u src/api/schema.d.ts - \
		|| { echo "frontend/src/api/schema.d.ts is out of date: run 'make types' and commit the result."; exit 1; }

migrate: ## Apply pending SQL migrations to the local database
	@$(MAKE) db-up
	@cd backend && uv run enver migrate

db-up: ## Start the local PostgreSQL (docker compose) and create this checkout's databases
	@bash scripts/db-up.sh "$(DB_NAME)" "$(LOCAL_POSTGRES)"

db-down: ## Stop the local PostgreSQL for every checkout (the data stays in a Docker volume)
	@docker compose stop postgres
