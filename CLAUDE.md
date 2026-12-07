# Project: SpendGate

## Source of Truth Hierarchy (Top Wins on Conflict)
1. Executable Schema: `src/contracts/` + `src/db/schema.ts` + `drizzle/`
2. Accepted ADRs: `docs/adr/`
3. Product & Slice Contracts: `docs/PRODUCT.md` and `docs/ROADMAP.md`

UI design source of truth: `docs/DESIGN.md`.

## Locked Tech Stack
- Runtime & API: Node.js + TypeScript (`strict: true`) + Hono (`hc` typed RPC)
- Database: PostgreSQL + Drizzle ORM (row-level locking via `SELECT ... FOR UPDATE`)
- Validation: Zod (shared schemas across DB, API, AI parser, and UI)
- Frontend: Vite + React + TanStack Query (zero raw `fetch`)
- Gates: Biome (lint/format) + Knip (dead code) + Vitest (real PostgreSQL integration tests) + `scripts/check-boundaries.mjs` (layer/size) + Playwright (live Chromium E2E)

## Non-Negotiable Architecture Rules
- **Money Invariant:** Store and compute all monetary amounts strictly as integer minor units (kurus/cents). Floating-point money math is forbidden.
- **Functional Core (`src/domain/`):** Pure business logic and state machines (`fn(input, state)`). Zero HTTP, Hono, React, or raw process env coupling.
- **Imperative Shell (`src/server/`):** Thin routes handling auth, Zod validation, DB transaction boundaries, and HTTP status mapping.
- **Untrusted AI Boundary:** LLM extraction outputs untrusted data; it must pass `src/domain/` arithmetic and duplicate checks before touching budgets.
- **File Size Cap:** Max 350 lines per file.

## Commands
- `npm run check:fast` — Fast TypeScript check (`tsc --noEmit`)
- `npm run check` — Full gate (`tsc` + boundaries + `biome` + `knip` + `vitest` + `vite build`); also runs as git `pre-commit`
- `npm run test:e2e` — Playwright E2E on ports 3100/5174 against `spendgate_test` (required by `/slice-finish` and CI)

## Advisor Rule
- `/advisor fable` is OFF by default.
- Turn it on only inside Plan Mode for: Slice 4 locking/race plan, Slice 5 SLA/reversal-entry plan, `ADR-0003` schema evolution, or after 2 consecutive architectural blockers.

## Working Protocol
- Explain in direct, concise Turkish; keep all code, identifiers, tests, and commits in English.
- 1 session = 1 vertical slice = 1 branch = 1 PR.
- Convert slice acceptance criteria into failing tests before implementation.
- Never implement out-of-scope ideas mid-slice; park them via `gh issue create --label idea` (or `docs/ICEBOX.md` before remote setup).
- After 2 failed fix attempts on the same issue, stop patching and propose resetting to clean state.

## Autonomous Execution Rule
- Do NOT ask confirmation for routine technical details, file edits, or test runs.
- Ask questions ONLY when facing a genuine business-rule contradiction in `docs/PRODUCT.md`.
