---
name: slice-finish
description: Run full gates and adversarial review, commit, give the live check list, and push / open the PR only after an explicit live-check approval.
disable-model-invocation: true
---
Close the active slice. Everything up to the live check list runs without questions; push and PR wait for an explicit approval.
1. Run `gate-runner` for BOTH `npm run check` (`tsc` + boundaries + process gates + `biome` + `knip` + `vitest` + `test:replay` + `vite build`) and `npm run test:e2e` (live Chromium via Playwright), one after the other. Both are mandatory; a red E2E blocks the slice. Its reply must start with `gate-runner: proje tanımı` and relay the `vitest:` / `playwright:` count lines.
1a. Run `node scripts/check-skips.mjs --changed main` (AC13B.2). If it names a test file that did not run and pass, STOP before committing and report the file and its blocker (permission or environment); such a test is not committed.
2. Verify all modified source files are 350 lines or fewer (enforced by `scripts/check-boundaries.mjs`).
3. Run `adversarial-reviewer` on `git diff main...HEAD`; fix any `BLOCKER` or `HIGH-RISK` issues and re-run `gate-runner` (both commands).
4. Commit with a Conventional Commit message.
5. Run `node scripts/check-slice-preconditions.mjs --require-closed`. If any precondition is `ENGEL` or has a `KALAN` that is not `merge sonrası`, STOP and report it; no live check list.
5a. If `git diff --name-only --diff-filter=A main...HEAD -- drizzle/` is not empty, run the ADR-0006 §3 rehearsal first (AC13B.7): `createdb spendgate_dev_copy` → `pg_dump --format=custom spendgate_dev | pg_restore -d spendgate_dev_copy` → `DATABASE_URL=<…/spendgate_dev_copy> npm run db:migrate` → `npm run db:migrate` (spendgate_dev) → `npm run db:check` (spendgate_dev) → report the last migration row → `dropdb spendgate_dev_copy`. Put the green `db:check` output in the report; if it is not green, STOP and give no live check list. Never drop or reset `spendgate_dev`.
6. Give the live check list (what to click and see at `spendgate.localhost:5175`), then ask exactly: "Canlı kontrol onaylandı mı?" and STOP (AC13B.6). Only an explicit approval in the chat continues; anything else ends the command without pushing.
7. After approval: push the slice branch and create/update the PR with AC checkboxes, a `## Gözlenen tuhaflıklar` section listing every oddity noticed during the slice as an issue number (`#N`, opened with `gh issue create` when noticed) or an explicit `yok` (AC13B.13), and either a `docs/PRODUCT.md` change or a `PRODUCT: değişmedi — <gerekçe>` line when behavior paths changed (AC13B.4) (convert an existing Draft PR with `gh pr ready`). `settings.json` puts `git push`, `gh pr create` and `gh pr ready` behind an `ask` prompt as a second layer. Leave final merge to the user.
