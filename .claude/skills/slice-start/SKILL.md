---
name: slice-start
description: Plan a vertical slice via the Dual-Filter flow (0 diff Plan Mode discovery, approval before any branch or code). Argument: the slice id, optionally followed by a brief.
disable-model-invocation: true
---
Arguments: `$ARGUMENTS`. The slice id `<id>` is the first whitespace-separated token of the arguments (e.g. `23B`); everything after it, on the same line or on following lines, is the brief and never part of a name (#119). Every branch, file and section name below is built from `<id>` only.

Prepare Slice `<id>` with the Dual-Filter flow. Filter 1 is read-only: create NO branch, migration, test, or file edit until the plan is approved: by the user in the chat, or by a valid record that their hook brings (CLAUDE.md "Approval", ADR-0029 §1).

**Filter 1 — `0 diff` Plan Mode discovery**
1. Verify `git status --porcelain` is empty (`0 diff`) on `main`. If dirty, STOP and report.
2. Read `docs/PRODUCT.md`, `docs/ROADMAP.md` (Slice `<id>` and the section shared by the Savak slices), and `docs/MILESTONES.md`; read `docs/DESIGN.md` if UI changes. For the ADRs (ADR-0027 §4), first list only titles and states: `grep -HE '^(# |- Durum:)' docs/adr/*.md`. Then open the ADRs those two sections cite, the ADRs cited by the `docs/PRODUCT.md` rules the slice touches, the ADRs that change any of these (their `Durum:` lines), and any other whose title touches the slice; never the whole folder.
2a. Preconditions (AC13B.5): for every `G…` and `K…` id in the slice's `docs/ROADMAP.md` section write one line: `KARŞILANDI: <evidence>`, `ENGEL: <what is missing>` or `İSTEĞE BAĞLI YOK: <consequence>`. Evidence that can only be completed inside the slice or after merge is written `KARŞILANDI: <evidence so far> | KALAN: <Filter 2 step | merge sonrası>`. A single `ENGEL` → STOP: no plan, no branch; report what is missing.
3. Run `xray-explorer` on every affected existing flow and record exact `file:line` facts (contracts, schema, routes, tests).
4. Line budget: run `wc -l` on every file to be touched. Any file at `300+` lines (cap `350`) gets a pre-split plan (Pre-Feature Safe Refactoring, done first while tests are green).
5. Decide architectural seams: what lives in `src/domain/` (pure) vs `src/server/` (shell), transaction/lock boundaries, new contracts in `src/contracts/`, migrations, and new API prefixes for the `vite.config.ts` dev proxy.
6. If UI changes: draw an ASCII mockup and name the Savak boards it follows; the mockup does not replace the board (ADR-0022 §11). Styles go in a new modular `.css` file in the `savak` layer (`screens.css` is frozen until Slice 42) under `scripts/boundaries/design-lock.mjs`.

**Plan output (max 75 non-blank lines and 15 code files; the precondition lines come first and count toward neither limit, ADR-0027 §4)**
- Target branch `slice/<id lowercased>-<slug>` (e.g. `13A` → `slice/13a-<slug>`), `file:line` discovery summary, pre-split plan, seam decisions, files to create/edit (max 15 code files; tests under `tests/` and `e2e/` and `*.md` documents are listed but not counted), exact failing tests per AC, ASCII mockup if UI.
- One checkpoint line written exactly `■ DUR ve SOR: <commit>` for every commit after which the agent stops for the critic's review (step 7a) (at least one; one after each heavy commit).
- Ask ZERO routine questions; only flag genuine `docs/PRODUCT.md` contradictions. Then STOP and wait for the approval of the plan.

**Filter 2 — after approval**
7. Create the branch. Its first commit is `docs/discovery/slice-<id lowercased>.md` with the precondition lines and the `file:line` discovery facts (`scripts/check-slice-preconditions.mjs` fails `npm run check` on the branch otherwise). Then do any pre-split refactor first (green), write failing tests for the ACs, implement end-to-end, and run `gate-runner` autonomously.
7a. At every `■ DUR ve SOR` checkpoint of the approved plan: commit green, then STOP, report the commit and wait for the critic's result; continue only when it is clean and the approval of the plan covers the next step. At 80% of the context, or if the next step would pass it, hand off with /devir (`npm run handoff -- <n>`) instead of continuing (ADR-0029 §7).
8. Do not `git push` or open a PR before the HEAD commit has a valid approval and, if behavior changes, has first passed its live check (ADR-0029 §3, §4).
