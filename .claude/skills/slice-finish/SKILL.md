---
name: slice-finish
description: Run full gates, Opus adversarial review, commit, and open PR autonomously.
disable-model-invocation: true
---
Close the active slice autonomously:
1. Run `gate-runner` for BOTH `npm run check` (`tsc` + boundaries + process gates + `biome` + `knip` + `vitest` + `test:replay` + `vite build`) and `npm run test:e2e` (live Chromium via Playwright), one after the other. Both are mandatory; a red E2E blocks the slice. Its reply must start with `gate-runner: proje tanımı` and relay the `vitest:` / `playwright:` count lines.
1a. Run `node scripts/check-skips.mjs --changed main` (AC13B.2). If it names a test file that did not run and pass, STOP before committing and report the file and its blocker (permission or environment); such a test is not committed.
2. Verify all modified source files are 350 lines or fewer (enforced by `scripts/check-boundaries.mjs`).
3. Run `adversarial-reviewer` on `git diff main...HEAD`; fix any `BLOCKER` or `HIGH-RISK` issues and re-run `gate-runner` (both commands).
4. Commit with a Conventional Commit message, push the slice branch, and create/update the PR with AC checkboxes (convert an existing Draft PR with `gh pr ready`). Leave final merge to the user.
