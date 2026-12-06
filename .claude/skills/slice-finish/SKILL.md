---
name: slice-finish
description: Run full gates, Opus adversarial review, commit, and open PR autonomously.
disable-model-invocation: true
---
Close the active slice autonomously:
1. Run `gate-runner` for BOTH `npm run check` (`tsc` + boundaries + `biome` + `knip` + `vitest` + `vite build`) and `npm run test:e2e` (live Chromium via Playwright). Both are mandatory; a red E2E blocks the slice.
2. Verify all modified source files are 350 lines or fewer (enforced by `scripts/check-boundaries.mjs`).
3. Run `adversarial-reviewer` on `git diff main...HEAD`; fix any `BLOCKER` or `HIGH-RISK` issues and re-run `gate-runner` (both commands).
4. Commit with a Conventional Commit message, push the slice branch, and create/update the PR with AC checkboxes (convert an existing Draft PR with `gh pr ready`). Leave final merge to the user.
