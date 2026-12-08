# Project: SpendGate

## Source of Truth Hierarchy (Top Wins on Conflict)
1. Executable Schema: `src/contracts/` + `src/db/schema*.ts` + `drizzle/`
2. Accepted ADRs: `docs/adr/`
3. Current Product Spec & Slice Contracts: `docs/PRODUCT.md` (consolidated, kept current) and `docs/ROADMAP.md`
- `docs/archive/` is historical and never a source of truth.
- Archived v1/v2 acceptance criteria (`docs/archive/ROADMAP-v1-v2.md`) are a citation source for `docs/PRODUCT.md` references and test names, not a rule source; AC ids are looked up in `docs/ROADMAP.md` and that file.
- If the spec and an ADR conflict, the ADR wins and the conflict is a bug (ADR-0008 §2).

UI design source of truth: `docs/DESIGN.md`.

Project rules come before user-level skills (proje kuralları kullanıcı düzeyi skill'lerin önündedir). Mechanism: `.claude/settings.json` denies 18 user-level skills in this project only with `Skill(name)` + `Skill(name *)` (AC13B.9): `caveman`, `ultracave`, `megacave`, `caveman-commit`, `caveman-review`, `caveman-explore`, `cavecrew`, `caveman-compress`, `caveman-learn`, `caveman-setup`, `caveman-discover`, `caveman-manage`, `caveman-optimize`, `caveman-evidence-review`, `frontend-design`, `migration`, `find-skills`, `verify-and-stop`. Open: `caveman-stats`, `caveman-help`, `investigate-first`, `lean-build`, `safe-refactor`, `surgical-patch`.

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
- `npm run check` — Full gate (`tsc` + boundaries + `biome` + `knip` + `vitest` + `test:replay` + `vite build`); also runs as git `pre-commit`
- `npm run test:e2e` — Playwright E2E on ports 3100/5174 against `spendgate_test` (required by `/slice-finish` and CI)

## Advisor Rule
- `/advisor fable` is OFF by default (keep it OFF while an external Principal Critic review is active).
- Turn it on only inside single-agent Plan Mode for these v3 high-risk points (ADR-0008 §9), or after 2 consecutive architectural blockers:
  - **Slice 15:** e-Fatura XML security + mapping rules.
  - **Slice 18:** concurrent decision with two approval tokens.
  - **Slice 22:** consistent backup under load.
  - **Slice 23:** signature verification.

## Working Protocol
- Explain in direct, concise Turkish; keep all code, identifiers, tests, and commits in English.
- 1 session = 1 vertical slice = 1 branch = 1 PR.
- Convert slice acceptance criteria into failing tests before implementation.
- Never implement out-of-scope ideas mid-slice; park them via `gh issue create --label idea`.
- After 2 failed fix attempts on the same issue, stop patching and propose resetting to clean state.
- **Context:** when context use passes 60%, hand off with `/devir` (`npm run handoff -- <n>`). **Yalnız metin; izlemek ürün sahibinin işidir** (AC13B.12): no hook receives the context percentage, and the user-level status line that shows it is not in the repository. `/slice-pause` always ends with `npm run handoff -- <n>`.
- **Dual-Filter Slice Flow:** no branch, migration, or red test until the `0 diff` read-only Plan Mode discovery (`file:line` facts), architectural seam decisions, and (if UI changes) the Eşik v4 ASCII mockup are approved.
- **Pre-Feature Safe Refactoring:** before adding a feature to a file at `300+` lines (cap `350`), split it by responsibility first while tests are green.
- **Frozen CSS & Full Design Lock:** `src/client/screens/screens.css` is frozen (`0 diff`). New screen/feature styles go in their own modular `.css` file and obey `scripts/boundaries/design-lock.mjs`: only `tokens.css` variables and `src/client/ui/` primitives; zero raw colours, zero `rgb/hsl/oklch/color-mix`, zero non-token spacing, zero JSX `style`.
- **Branch Naming & Live Gate:** Feature branches use `slice/<n>-<slug>`; slice ids may carry a letter (`13A` → `slice/13a-<slug>`). No `git push` or PR until live browser verification is approved. Mechanism: `/slice-finish` asks "Canlı kontrol onaylandı mı?" and stops (AC13B.6); `settings.json` `ask` rules on `git push`, `gh pr create`, `gh pr ready` and `gh pr merge` prompt on every path. The only exception is `/slice-pause` opening a Draft PR, and it goes through the same `ask` prompt.
- **Live Check Migration Rehearsal (ADR-0006):** Şema değiştiren dilimde canlı kontrol listesini vermeden önce ajan: `pg_dump` ile `spendgate_dev_copy` oluşturur → migration'ı kopyada dener → `spendgate_dev`'e uygular → son migration kaydını raporlar → kopyayı siler. `spendgate_dev` hiçbir koşulda DROP/RESET edilmez. Migration `spendgate_dev`'e uygulandıktan sonra commit edilmemiş olsa da değiştirilmez; düzeltme yeni migration ile yapılır. `spendgate_dev_copy` üzerindeki provada yeniden üretmek serbesttir.

## Environment
- **Local Dev vs E2E Isolation:** live dev runs at `spendgate.localhost:5175` + API `3000` (`spendgate_dev`, `var/storage/spendgate_dev`); its data is never reset. E2E uses `3100/5174` + `spendgate_test`.
- **Vite 8 Lock:** never run `npm run check` and `npm run test:e2e` in parallel. Port `5175` must be closed before `test:e2e` (single-server lock; `--bypass-lock` is forbidden).
- New API route prefixes are added only to `src/contracts/api-prefixes.ts`; the `vite.config.ts` dev proxy is generated from that list (ADR-0007 §4).

## Autonomous Execution Rule
- Do NOT ask confirmation for routine technical details, file edits, or test runs.
- Ask questions ONLY when facing a genuine business-rule contradiction in `docs/PRODUCT.md`.
