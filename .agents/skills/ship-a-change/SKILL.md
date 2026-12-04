---
name: ship-a-change
description: >-
  Take a change in Enver from a branch to verified production — checks, pull request, auto-merge and the Logfire check after the deploy. Use it whenever a task is ready to become a pull request, or when asked to merge, deploy or check production.
---

# Ship a change

The rules behind each step are in `AGENTS.md` ("Before opening a pull request", "Conventions").
This is the order.

1. **Branch.** Work on a branch off an up-to-date `main`, one task per branch.
2. **API changed?** Run `make types` and keep the regenerated `backend/openapi.json` and `frontend/src/api/schema.d.ts`.
   Schema changed? A new migration file, never an edit of an applied one (`make migrate` applies it locally).
3. **Check.** `make fmt`, then `make check`. Fix until the summary says every step passed.
   Run it once, at the end, not after every edit.
4. **Commit and push.** Follow `AGENTS.md`, "Commit style": `commit_style=gitmoji`,
   one Unicode emoji, a space and an English imperative summary
   (for example, `🐛 Reject expired sessions`). Include lockfiles when dependencies changed.
5. **Pull request.** `gh pr create` with a description that says what changes, why, what to look at
   in review and which checks passed. The title uses the same commit style and summarizes the
   whole change. If the task closes an issue, add `Closes #N` (for a part of an issue with
   "Partes" that is not the last, `Part of #N` instead). For work on an issue, the description
   also has (`AGENTS.md`, "How the work flows"): **Done when**, each criterion of the issue's
   "Hecho cuando" with the test that covers it; **Decisions made**, what you chose where the
   issue left it open, and the alternative; **How to see it**, the screen, tab and steps to
   find the change in the app.
6. **Merge on green.** When nothing is left to decide. `--auto` waits for the CI only if `main`
   requires its checks, and merging is deploying. First normalize the final PR title to the
   selected style, including bot PRs, then read `pr_title=$(gh pr view --json title --jq .title)`.
   Pass it explicitly as the squash subject: GitHub's default can use an individual commit's
   subject instead of the PR title. If the title changes after scheduling auto-merge, refresh
   the scheduled subject too. Check protection:
   `gh api 'repos/{owner}/{repo}/branches/main' --jq '.protection.required_status_checks.contexts'`
   - It lists `Backend` and `Frontend`: `gh pr merge --squash --auto --subject "$pr_title"`. If the CI fails, read the
     failing job (`gh run view --log-failed`), fix, push; the mark stays. If it answers "Pull
     request is in clean status", the CI already passed and there is nothing to wait for:
     `gh pr merge --squash --subject "$pr_title"`.
   - It does not (`main` is not protected yet): wait for the CI yourself,
     `gh pr checks --watch --fail-fast && gh pr merge --squash --subject "$pr_title"` (if it says no checks are reported
     yet, run it again in a moment), and tell the user to protect `main` (README, "Deploy").
7. **After the merge.** Update your local `main` (`git checkout main && git pull`).
   Read the PR's merge SHA (`gh pr view <number> --json mergeCommit --jq .mergeCommit.oid`) and
   inspect `git show -s --format=%s <merge-sha>`: it must keep the selected style and final PR title
   (a PR number suffix is fine). Report a mismatch; never rewrite published history to fix style. If the visor changed, open the production URL and look at the change.
8. **Production.** If `backend/` changed:
   `cd backend && uv run enver obs status --commit <merge commit sha> --wait 15`.
   Done only when it exits 0 (the commit is deployed and has no errors). Exit 1: investigate the
   errors it lists before finishing. Exit 2: the deploy did not arrive; look at the platform's
   deploy log. Exit 3: there is no Logfire read token; tell the user and check by hand.

## In a cloud session

In Codex Cloud, follow steps 1 to 8 using the GitHub access configured for that environment.
If the checkout has push access but no authenticated `gh`, use the available GitHub integration
for the pull request, required checks and merge. The same rules for destructive migrations apply.

A session started from claude.ai/code or `claude --cloud` cannot use `gh pr …` or `gh issue …`
(its GitHub access refuses the API they use): the REST API through `gh api` does the same.
Steps 1 to 4 are the same; then:

- **Pull request**, with the REST API (the title follows "Commit style"; write the body to a
  file first):

  ```bash
  gh api "repos/{owner}/{repo}/pulls" -f title="✨ Add habit streaks" -f head="$(git branch --show-current)" -f base=main -F body=@/tmp/pr-body.md --jq .html_url
  ```

  If that is refused too, push the branch and say so: the owner opens the pull request with the
  "Create PR" button of the session.
- **Checks**: `gh api "repos/{owner}/{repo}/commits/$(git rev-parse HEAD)/check-runs" --jq '.check_runs[] | "\(.name): \(.conclusion)"'`.
  Fix what fails and push again.
  Wait until `Backend` and `Frontend` both say `success` (ask again after a minute or two;
  run long waits in the background).
- **Destructive migration?** If the change deletes or rewrites existing data (dropping a table
  or a column, changing a type, an `UPDATE` or `DELETE` over existing rows), stop here: say so
  in the pull request and wait for the owner's yes. Merging deploys to their real data.
- **Merge**, squashed, with the pull request's title as the subject:

  ```bash
  gh api -X PUT "repos/{owner}/{repo}/pulls/<number>/merge" -f merge_method=squash -f commit_title="✨ Add habit streaks (#<number>)" --jq .sha
  ```

  Never merge with a check failing or still running, and never push to `main` directly.
- **After the merge.** The deploy workflow migrates and deploys. Check its run
  (`gh api "repos/{owner}/{repo}/actions/runs?branch=main&per_page=3" --jq '.workflow_runs[] | "\(.name): \(.status) \(.conclusion)"'`)
  and, when `ENVER_URL` is set, that `$ENVER_URL/api/healthz` reports the merge commit. A
  change that adds or moves a file the API reads at run time (like `exercises.json`) is checked
  with a `GET` of a route that reads it too (`$ENVER_URL/api/exercises`): a package without the
  file only fails there. If
  `backend/` changed, step 8 (`enver obs status`) works here too when the environment has the
  Logfire key (`scripts/cloud-setup.sh` sets `LOGFIRE_READ_TOKEN`); exit 3 means it has not. If the
  deploy fails, say so at once: do not try again blindly.
- **Report.** End with the pull request's address, what changed, which checks passed and
  whether production serves it.

