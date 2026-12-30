---
name: slice-merge
description: Merge an approved slice PR safely (green CI, squash), sync main, clean the branch, and migrate spendgate_dev after a backup.
disable-model-invocation: true
---
Merge PR `$ARGUMENTS`. It needs a valid approval that names this PR's commit (CLAUDE.md "Approval", ADR-0029 §4); starting this command does not approve the live check.
1. `gh pr view $ARGUMENTS --json state,isDraft,baseRefName,headRefName,headRefOid`: `headRefOid` must equal the approved commit, and the PR must be OPEN, not draft, base `main`. Otherwise STOP and report.
2. `gh pr checks $ARGUMENTS --watch`. If any check fails, STOP; never merge red, never use `--admin`.
3. `gh pr merge $ARGUMENTS --squash --delete-branch --match-head-commit <approved commit>`.
4. `git switch main && git pull --ff-only origin main && git fetch --prune`.
5. Merged-content check, always (also when gh already deleted the local branch): `git fetch -q origin pull/$ARGUMENTS/head && git diff --stat FETCH_HEAD <merge-sha>` must print nothing; otherwise STOP and report the diff stat. Then, if the local slice branch still exists, delete it with `git branch -D`.
6. `git status --porcelain` must be empty.
7. If the merge added files under `drizzle/`: back up first with `pg_dump --format=custom -f backups/dev-<UTC timestamp>.dump spendgate_dev`, then `npm run db:migrate` (DATABASE_URL defaults to spendgate_dev). Never touch spendgate_test here.
8. Report: merge commit (`git log --oneline -1`), backup path, migrations applied, and the next step `/slice-start <n+1>` in a new session.
