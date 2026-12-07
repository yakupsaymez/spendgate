# Project: SpendGate

## Source of Truth Hierarchy (Top Wins on Conflict)
1. Executable Schema: `src/contracts/` + `src/db/schema*.ts` + `drizzle/`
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
- `/advisor fable` is OFF by default (keep it OFF while an external Principal Critic review is active).
- Turn it on only inside single-agent Plan Mode for these v2.0 high-risk points, or after 2 consecutive architectural blockers:
  - **Slice 10:** deterministic integer-kurus allocation of a document-level discount across lines of a multi-VAT-rate invoice + the `FINANCE` full-`REVERSE` invariant in a `PERIOD_CLOSED` period.
  - **Slice 11:** separating the DB transaction boundary from the external SMTP call in the `FOR UPDATE SKIP LOCKED` background worker + Origin/CSRF protection that does not break the emailed `APPROVER` link.

## Working Protocol
- Explain in direct, concise Turkish; keep all code, identifiers, tests, and commits in English.
- 1 session = 1 vertical slice = 1 branch = 1 PR.
- Convert slice acceptance criteria into failing tests before implementation.
- Never implement out-of-scope ideas mid-slice; park them via `gh issue create --label idea` (or `docs/ICEBOX.md` before remote setup).
- After 2 failed fix attempts on the same issue, stop patching and propose resetting to clean state.
- **Dual-Filter Slice Flow:** no branch, migration, or red test until the `0 diff` read-only Plan Mode discovery (`file:line` facts), architectural seam decisions, and (if UI changes) the Eşik v4 ASCII mockup are approved.
- **Pre-Feature Safe Refactoring:** before adding a feature to a file at `300+` lines (cap `350`), split it by responsibility first while tests are green.
- **Frozen CSS & Full Design Lock:** `src/client/screens/screens.css` is frozen (`0 diff`). New screen/feature styles go in their own modular `.css` file and obey `scripts/boundaries/design-lock.mjs`: only `tokens.css` variables and `src/client/ui/` primitives; zero raw colours, zero `rgb/hsl/oklch/color-mix`, zero non-token spacing, zero JSX `style`.
- **Branch Naming & Live Gate:** v2.0 feature branches use `slice/<n>-<slug>`. No `git push` or PR until live browser verification is approved.
- **Live Check Migration Rehearsal (ADR-0006):** Şema değiştiren dilimde canlı kontrol listesini vermeden önce ajan: `pg_dump` ile `spendgate_dev_copy` oluşturur → migration'ı kopyada dener → `spendgate_dev`'e uygular → son migration kaydını raporlar → kopyayı siler. `spendgate_dev` hiçbir koşulda DROP/RESET edilmez. Migration `spendgate_dev`'e uygulandıktan sonra commit edilmemiş olsa da değiştirilmez; düzeltme yeni migration ile yapılır. `spendgate_dev_copy` üzerindeki provada yeniden üretmek serbesttir.

## Environment
- **Local Dev vs E2E Isolation:** live dev runs at `spendgate.localhost:5175` + API `3000` (`spendgate_dev`, `var/storage/spendgate_dev`); its data is never reset. E2E uses `3100/5174` + `spendgate_test`.
- **Vite 8 Lock:** never run `npm run check` and `npm run test:e2e` in parallel. Port `5175` must be closed before `test:e2e` (single-server lock; `--bypass-lock` is forbidden).
- New API route prefixes must be added to the `vite.config.ts` dev proxy list.

## Autonomous Execution Rule
- Do NOT ask confirmation for routine technical details, file edits, or test runs.
- Ask questions ONLY when facing a genuine business-rule contradiction in `docs/PRODUCT.md`.
