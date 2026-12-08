---
name: slice-pause
description: Park an unfinished slice as a clean WIP commit, push the branch, and open or update a Draft PR with AC checkboxes.
disable-model-invocation: true
---
Pause the active slice without losing state:
1. Verify the current branch is NOT `main` (`git branch --show-current`). If it is, STOP and report.
2. Stage everything: `git add -A`. Confirm no secrets (`.env*`, credentials) are staged; if any are, STOP.
3. Commit with the WIP hook mode (runs `check:fast` instead of the full gate; never use `--no-verify`):
   `SPENDGATE_WIP=1 git commit -m "wip(<slice-id>): <what is done / what is next>"`.
   If `check:fast` fails, fix type errors first; do not bypass the hook.
4. Verify `git status --porcelain` is empty (`0 diff`). If not, STOP and report.
5. Push: `git push -u origin <branch>`.
6. Draft PR: if `gh pr view --json number` finds none, `gh pr create --draft --base main`; otherwise `gh pr edit`. This is the only push/PR before live-check approval (CLAUDE.md, AC13B.6); the `settings.json` `ask` prompt still applies.
   Body: the slice's acceptance criteria from `docs/ROADMAP.md` as `- [x]` (covered by a passing test) / `- [ ]` (open),
   plus a "Next step" line and the last failing gate output (if any).
7. Report the PR URL and the exact next action for `/slice-start` or the next session.
8. Last step: `npm run handoff -- <slice-id>` (AC13B.12); it copies the handoff package for that slice to the clipboard.
