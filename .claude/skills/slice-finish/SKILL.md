---
name: slice-finish
description: Run full gates, Opus adversarial review, commit, and open PR autonomously.
disable-model-invocation: true
---
Close the active slice autonomously:
1. Run `gate-runner` for `npm run check` (`tsc` + `biome` + `knip` + `vitest`).
2. Verify all modified source files are 350 lines or fewer.
3. Run `adversarial-reviewer` on `git diff main...HEAD`; fix any `BLOCKER` or `HIGH-RISK` issues and re-run `gate-runner`.
4. Commit with a Conventional Commit message, push the slice branch, and create/update the PR with AC checkboxes. Leave final merge to the user.
