---
name: slice-start
description: Plan vertical slice $ARGUMENTS via the v2.0 Dual-Filter flow (0 diff Plan Mode discovery, approval before any branch or code).
disable-model-invocation: true
---
Prepare Slice `$ARGUMENTS` with the v2.0 Dual-Filter flow. Filter 1 is read-only: create NO branch, migration, test, or file edit until the user approves the plan.

**Filter 1 — `0 diff` Plan Mode discovery**
1. Verify `git status --porcelain` is empty (`0 diff`) on `main`. If dirty, STOP and report.
2. Read `docs/PRODUCT.md`, `docs/ROADMAP.md` (Slice `$ARGUMENTS`), `docs/MILESTONES.md`, and `docs/adr/`; read `docs/DESIGN.md` if UI changes.
3. Run `xray-explorer` on every affected existing flow and record exact `file:line` facts (contracts, schema, routes, tests).
4. Line budget: run `wc -l` on every file to be touched. Any file at `300+` lines (cap `350`) gets a pre-split plan (Pre-Feature Safe Refactoring, done first while tests are green).
5. Decide architectural seams: what lives in `src/domain/` (pure) vs `src/server/` (shell), transaction/lock boundaries, new contracts in `src/contracts/`, migrations, and new API prefixes for the `vite.config.ts` dev proxy.
6. If UI changes: draw an Eşik v4 ASCII mockup. Styles go in a new modular `.css` file (`screens.css` is frozen) under `scripts/boundaries/design-lock.mjs`.

**Plan output (max 35 lines)**
- Target branch `slice/<$ARGUMENTS lowercased>-<slug>` (e.g. `13A` → `slice/13a-<slug>`), `file:line` discovery summary, pre-split plan, seam decisions, files to create/edit (max 15), exact failing tests per AC, ASCII mockup if UI.
- Ask ZERO routine questions; only flag genuine `docs/PRODUCT.md` contradictions. Then STOP and wait for user approval.

**Filter 2 — after approval**
7. Create the branch, do any pre-split refactor first (green), write failing tests for the ACs, implement end-to-end, and run `gate-runner` autonomously.
8. Do not `git push` or open a PR until live browser verification is approved.
