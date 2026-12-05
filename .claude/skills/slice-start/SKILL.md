---
name: slice-start
description: Plan vertical slice $ARGUMENTS cleanly from main without asking routine questions.
disable-model-invocation: true
---
Prepare Slice `$ARGUMENTS`:
1. Verify `git status --porcelain` is empty (`0 diff`) on `main`. If dirty, STOP and report.
2. Read `docs/PRODUCT.md`, `docs/ROADMAP.md` (Slice `$ARGUMENTS`), and `docs/adr/`. Run `xray-explorer` only if existing `src/` code is affected.
3. Output a concise execution plan (max 25 lines): target branch `slice/$ARGUMENTS-<slug>`, files to create/edit (max 15), and exact tests for Slice `$ARGUMENTS` ACs. Ask ZERO questions unless specs directly contradict each other.
4. Once plan is approved, create the branch, write tests first, implement end-to-end, and run `gate-runner` autonomously without stopping mid-way.
