---
name: look-at-production
description: >-
  See what is happening in Enver's production through Logfire — errors, slow or failing requests, what a deploy changed, what the browser reported. Use it when the owner says something fails or feels slow, after merging a change, before touching code that production depends on, or whenever a guess about production could be replaced by looking.
---

# Look at production

Logfire is here so that you can see production instead of guessing: the API sends a trace of
every request (route, status, duration, the SQL it ran) and the visor sends the errors of the
browser. Look before you theorize, and look again after you fix.

## How

The server is named `logfire` in both `.mcp.json` (Claude Code) and `.codex/config.toml`
(Codex). See [Working with Codex](../../../docs/codex.md#optional-service-access) for Codex sign-in. Its tools:

- `query_schema_reference`: call it once before writing a query. It gives the table and
  the column names; do not write SQL from memory.
- `query_run`: SQL over the telemetry. Always filter by time and by environment.
- `issue_list` and `issue_get`: exceptions grouped by kind, with first and last time seen.
- `project_logfire_link`: a link to a trace for the owner.

What to filter by:

| | Value |
| --- | --- |
| Project | the owner's Logfire project for this app (ask `project_list` if unsure) |
| Environment | `production` (`preview` and `local` also exist) |
| API | `service_name = 'enver-api'`; `service_version` is the deployed commit |
| Visor | the browser's records carry the visor's commit as their service version and only exist for sessions that had an error |

Questions worth asking, in the order that usually pays:

1. **Is the new commit live, and clean?** The latest `service_version` of `enver-api`, when it
   was first seen, and the errors since then. From the owner's computer,
   `cd backend && uv run enver obs status --commit <sha> --wait 15` answers exactly this.
2. **What is failing?** Records with an exception or a 5xx status in the last hours, grouped by
   route and exception type; then one trace of the worst group, whole.
3. **What is slow?** The slowest routes by duration, and inside one trace, which SQL took the
   time.
4. **What did the browser see?** The visor's error records around the time the owner mentions.
5. **Did my fix work?** The same query as in step 2, after the deploy, compared with before.

If the tools are missing or answer 401, check the selected endpoint and sign-in for the current
client. Use the [Claude Code cloud guide](../../../docs/cloud-sessions.md#letting-cloud-sessions-see-production)
or [Codex guide](../../../docs/codex.md#optional-service-access). If telemetry is unavailable,
report that and use `$ENVER_URL/api/healthz` when the installation's address is configured.

## Rules

- **Reading only.** Do not create alerts, dashboards or anything else in Logfire unless the
  owner asks for that.
- **What you see stays in the conversation.** Traces can show paths, dates and query text from
  a personal app. Never copy them into the repository, a commit, a pull request or an issue;
  describe the failure in your own words ("the meals route fails when the week has no menu").
- **Say what you looked at.** Report the time range, the filter and what you found, including
  "no errors in the last 24 hours": that is a finding too.
- **A quiet Logfire is not proof.** No records can mean no traffic, or telemetry that is not
  arriving. Check that recent records exist at all before concluding that all is well.
