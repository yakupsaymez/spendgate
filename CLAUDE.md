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
Each rule names the mechanism that enforces it, or is marked **yalnız metin** (enforced only by tests and review).
- **Money Invariant:** Store and compute all monetary amounts strictly as integer minor units (kurus/cents). Floating-point money math is forbidden. **Yalnız metin:** no script checks it; tests and review do.
- **Functional Core (`src/domain/`):** Pure business logic and state machines (`fn(input, state)`). Zero HTTP, Hono, React, or raw process env coupling; time and randomness arrive as parameters. Mechanism: `scripts/check-boundaries.mjs` (imports, `process.env`, `new Date(`, `Date.now(`, `Math.random(`, `http`/`https`; AC13B.10).
- **Imperative Shell (`src/server/`):** Thin routes handling auth, Zod validation, DB transaction boundaries, and HTTP status mapping. **Yalnız metin.**
- **Untrusted AI Boundary:** LLM extraction outputs untrusted data; it must pass `src/domain/` arithmetic and duplicate checks before touching budgets. Mechanism: integration tests (`tests/documents.test.ts`, `test:replay`).
- **File Size Cap:** Max 350 lines per file. Mechanism: `scripts/check-boundaries.mjs`.

## Commands
- `npm run check:fast` — Fast TypeScript check (`tsc --noEmit`)
- `npm run check` — Full gate (`tsc` + boundaries + `check-ports` + `check-trust-roots` + `check:process` + `biome` + `knip` + `vitest` with skip report + `test:replay` + `eval:ci` + `vite build`); also runs as git `pre-commit` and in CI. `check:process` = `check-skips`, `check-product-refs`, `check-slice-preconditions`, `check-claude-refs`, `check-eval-tracked`.
- `npm run eval -- --adapter=<fake|anthropic|gemini> --set=<manifest.json> [--out=<dir>]` — parser evaluation harness (Slice 17, PRODUCT V1–V9): database-independent, never imported by the app, refused under `NODE_ENV=production`; reports go to `var/reports/eval/`. Real invoices live in `eval/private/` (ignored by git and Docker) and are sent only with `EVAL_REAL_DATA_CONFIRMED=kvkk` (Gemini also `EVAL_GEMINI_PAID_TIER=confirmed`). `eval:ci` runs the fake adapter on `eval/synthetic/` inside `check`.
- `npm run test:e2e` — Playwright E2E on ports 3100/5174 against `spendgate_test`, then the Playwright skip report (required by `/slice-finish` and CI)
- `npm run smoke` — container smoke test (AC14.1, AC14.2): builds `spendgate:smoke`, starts compose as project `spendgate-smoke` on an internal-only network with placeholders (`.env` is never read), seeds, calls every list endpoint, runs the off-site chain against MinIO (ADR-0015 §4, AC22.2–AC22.5, AC22.9), always `down -v`. `npm run smoke -- --livecheck up|down [--port N]` starts an empty installation for live checks (`spendgate-livecheck`, placeholder FINANCE `finance@livecheck.local` / `livecheck-pass-1234`). With `--tls [--host <name>] [--mail-port N]` it adds the `tls` profile (Caddy on 80/443, local CA, ADR-0014): the FINANCE password is random per run and printed only to the terminal, `root.crt` goes to `var/livecheck/`, and `--livecheck down` deletes the CA. Without `--ops` the live check reads no `.env` and runs with `ALERT_CHANNEL=disabled` and `BACKUP_OFFSITE=disabled`. `--livecheck up [--tls] --ops` reads only the 13 allowlisted names from `.env` (`scripts/livecheck-env.mjs`: `ALERT_SMTP_*` five, `ALERT_EMAIL_TO`, `LIVECHECK_HEARTBEAT_URL`, `BACKUP_S3_*` five, `BACKUP_AGE_RECIPIENT`) and stops before starting anything, printing names only, when one is missing or empty. `LIVECHECK_HEARTBEAT_URL` reaches the stack as `HEARTBEAT_URL`; production's `HEARTBEAT_URL` never does. The object name is never read from `.env`: the default compose passes no `BACKUP_S3_OBJECT_KEY`, so production always writes `spendgate/backup.tar.age`, and `docker-compose.livecheck.yml` fixes the live check's `livecheck/backup.tar.age` (ADR-0015 §4, review Ö1). Its alerts go to the same address with the subject `SpendGate alert [livecheck]: <condition>` (#124: `ALERT_SUBJECT_TAG: livecheck` is fixed in `docker-compose.livecheck.yml`, the only accepted value; the default compose never passes the name). Every `--livecheck up` stops before starting anything when a host port its merged config publishes is taken (#106: the default stack collides only on ports, API 3200 and with `--tls` Mailpit 8125 and 80/443); pick others with `--port N` / `--mail-port N`, so a running production stack need not be stopped. The proxy's 80/443 cannot move: the message asks to stop what holds them. The probe is `127.0.0.1` only, and `up` on a running live check is refused (`down` first).
- `npm run cert:check -- --url https://<host> --ca <root.crt> [--address <ip>]` — TLS chain and root expiry check (AC21.6, ADR-0014 §9): exit 0 OK, 1 WARN (root ≤ 30 days), 2 FAIL.
- `npm run secret-scan [-- --root <dir>] [--env-file <path>] [--no-docker]` — AC22.3 scan for the age private key (tree without `node_modules`/`.git`, environment, containers, volumes) and for `.env` secrets inside plain backups; the e-Fatura test signing keys are reported as `test fixture` only at `tests/fixtures/einvoice/signing/test-leaf-*.key` and are a finding anywhere else (ADR-0016 §9); names only; exit 0 clean, 1 found, 2 scan failed.
- `bash scripts/restore-offsite.sh --identity <700 mktemp dir>/identity.txt [--version-id <id>] [--key <object name>]` — off-site restore (ADR-0015 §4; the private key is pasted from Apple Passwords into a `mktemp -d` folder with mode 700 and removed afterwards, RUNBOOK): downloads `--key` (default `spendgate/backup.tar.age`, production's; the live check's is `livecheck/backup.tar.age`) through `npm run offsite:fetch` with `RESTORE_S3_*` from the shell (never `.env`), verifies, decrypts with stock `age`, then prints the `restore-drill.sh --from` command to run next.
- `npm run load:xml -- --origin <APP_ORIGIN> [--email <a>] [--count 60] [--per-minute 25]` — live-check write load (e-Fatura upload + SUBMIT); `LOAD_PASSWORD` from the environment only; 30/min or more is refused with exit 2 (#110).
- `npm run handoff [-- <n>]` — handoff package to the clipboard (`/devir`)
- CI jobs: `check` and `adr-gate` (`ci.yml`); `product-sync` and `oddities` (`pr-meta.yml`, non-draft PRs only). `smoke` (`ci.yml`) is the fifth. These five names are fixed. The `main-branch-lock` ruleset requires all five by name (G13B.3, verified in `docs/discovery/slice-14.md`; `smoke` added after merge per G14.1, verified with `gh api` on 2026-12-09).

## Advisor Rule
**Yalnız metin.**
- `/advisor fable` is OFF by default (keep it OFF while an external Principal Critic review is active).
- Turn it on only inside single-agent Plan Mode for these v3 high-risk points (ADR-0008 §9), or after 2 consecutive architectural blockers:
  - **Slice 15:** e-Fatura XML security + mapping rules.
  - **Slice 18:** concurrent decision with two approval tokens.
  - **Slice 22:** consistent backup under load.
  - **Slice 23:** signature verification.

## Working Protocol
- Explain in direct, concise Turkish; keep all code, identifiers, tests, and commits in English. **Yalnız metin.**
- 1 session = 1 vertical slice = 1 branch = 1 PR. **Yalnız metin.**
- Convert slice acceptance criteria into failing tests before implementation. **Yalnız metin.**
- A skipped test is never committed silently. Mechanism: `scripts/check-skips.mjs` + `tests/skip-allowlist.json` (every skip registered with issue and `ci: run|skip`; `.only` never; report counts per file; AC13B.1); `gate-runner` relays the script's count line; `/slice-finish` runs `check-skips --changed main` (AC13B.2).
- Never implement out-of-scope ideas mid-slice; park them via `gh issue create --label idea`. Oddities noticed during a slice become issues at once. Mechanism (partial): the `oddities` PR job requires a `## Gözlenen tuhaflıklar` section with `#N` or `yok` (AC13B.13); **whether the list is complete is yalnız metin.**
- After 2 failed fix attempts on the same issue, stop patching and propose resetting to clean state. **Yalnız metin.**
- **Context:** when context use passes 60%, hand off with `/devir` (`npm run handoff -- <n>`). **Yalnız metin; izlemek ürün sahibinin işidir** (AC13B.12): no hook receives the context percentage, and the user-level status line that shows it is not in the repository. `/slice-pause` always ends with `npm run handoff -- <n>`.
- **Dual-Filter Slice Flow:** no branch, migration, or red test until the `0 diff` read-only Plan Mode discovery (`file:line` facts), architectural seam decisions, and (if UI changes) the Eşik v4 ASCII mockup are approved. Mechanism: `/slice-start` steps; every `G…`/`K…` precondition gets a `KARŞILANDI` / `ENGEL` / `İSTEĞE BAĞLI YOK` line (a `| KALAN: …` suffix for evidence finished later), and a single `ENGEL` stops the plan. The branch's first commit is `docs/discovery/slice-<n>.md`; `scripts/check-slice-preconditions.mjs` fails `check` when it is missing or an id is unanswered, and `/slice-finish` stops on an open `KALAN` that is not `merge sonrası` (AC13B.5).
- **Spec sync:** `docs/PRODUCT.md` changes with behavior. Mechanism: `scripts/check-product-refs.mjs` (every rule carries an existing ADR item or AC; AC13B.3) and the `product-sync` PR job (behavior paths need a `PRODUCT.md` change or a `PRODUCT: değişmedi — <gerekçe>` body line; AC13B.4).
- **Pre-Feature Safe Refactoring:** before adding a feature to a file at `300+` lines (cap `350`), split it by responsibility first while tests are green. **Yalnız metin** (the cap itself is checked).
- **Frozen CSS & Full Design Lock:** `src/client/screens/screens.css` is frozen (`0 diff`). New screen/feature styles go in their own modular `.css` file and obey `scripts/boundaries/design-lock.mjs`: only `tokens.css` variables and `src/client/ui/` primitives; zero raw colours, zero `rgb/hsl/oklch/color-mix`, zero non-token spacing, zero JSX `style`. Mechanism: `design-lock.mjs` in `check`; the `screens.css` freeze is **yalnız metin.**
- **Branch Naming & Live Gate:** Feature branches use `slice/<n>-<slug>`; slice ids may carry a letter (`13A` → `slice/13a-<slug>`). No `git push` or PR until live browser verification is approved. Mechanism: `/slice-finish` asks "Canlı kontrol onaylandı mı?" and stops (AC13B.6); `settings.json` `ask` rules on `git push`, `gh pr create`, `gh pr ready` and `gh pr merge` prompt with and without arguments; `gh api` prompts only with arguments (there is no bare `gh api` rule). Proven by experiment only in auto mode (`docs/discovery/slice-13b.md` Deney 1, 2, 8, 9, 10, 11; `docs/discovery/slice-14.md` Deney S3): `git push` and `gh pr merge` with and without arguments, `gh pr ready` and `gh pr create` only without arguments, `gh api` only with arguments (that bare `gh api` does not prompt follows from the missing rule and is **yalnız metin**). The argument forms of `gh pr ready`/`gh pr create` and the other permission modes rest on the Claude Code docs and are **yalnız metin.** The only exception is `/slice-pause` opening a Draft PR, and it goes through the same `ask` prompt. `gh pr merge … --admin` is denied (AC13B.14).
- **Live Check Migration Rehearsal (ADR-0006):** Şema değiştiren dilimde canlı kontrol listesini vermeden önce ajan: `pg_dump` ile `spendgate_dev_copy` oluşturur → migration'ı kopyada dener → `spendgate_dev`'e uygular → son migration kaydını raporlar → kopyayı siler. `spendgate_dev` hiçbir koşulda DROP/RESET edilmez. Migration `spendgate_dev`'e uygulandıktan sonra commit edilmemiş olsa da değiştirilmez; düzeltme yeni migration ile yapılır. `spendgate_dev_copy` üzerindeki provada yeniden üretmek serbesttir. Mechanism: `/slice-finish` step 4a with a green `npm run db:check` in the report (AC13B.7); `settings.json` allows only the copy's `createdb`/`pg_restore`/`dropdb` and denies `dropdb spendgate_dev`; `guard-paths.sh` blocks editing committed migrations.
- **Agent permissions:** the agent never loosens its own permissions. `.claude/settings.json`, `.claude/hooks/`, `.claude/skills/`, `.claude/agents/`, `.githooks/`, `docs/ROADMAP.md`, `docs/MILESTONES.md` and `docs/archive/` are denied to `Edit`; changes there are prepared as a patch and applied by the product owner. Mechanism: `settings.json` deny rules; `guard-bash.mjs` blocks the shell routes to these paths (#65); `adr-gate` fails on any change to an existing `docs/archive/` file.
- **File writes:** files are written only with `Edit`/`Write`. Tool-generated files (`package-lock.json` by `npm install`, migrations by `npm run db:generate`) and byte copies checked against `SHA256SUMS` (a recorded N-note, e.g. slice 15 N12) are the exceptions. Mechanism: `.claude/hooks/guard-bash.mjs` (PreToolUse on Bash, #65) blocks `sed -i`/`perl -i`, interpreter code that writes files (inline, heredoc, or an ignored/out-of-repo scratch script), `>`/`>>`/`tee`/`dd of=` into a repository path git does not ignore, `git apply`/`git am`/`patch`, copy names (`_v2.`, `.bak`, …) and file or `git checkout`/`restore`/`rm` commands on the locked paths above (plus `.claude/settings.local.json` and committed `drizzle/` migrations).
- **Accepted ADRs are immutable** except for an added `Durum:` line (ADR-0008 §2). **Yalnız metin:** `adr-gate` only checks that a protected doc change comes with an ADR change, not what changed inside an accepted ADR (#49).

## Environment
- **Local Dev vs E2E Isolation:** live dev runs at `spendgate.localhost:5175` + API `3000` (`spendgate_dev`, `var/storage/spendgate_dev`); its data is never reset. E2E uses `3100/5174` + `spendgate_test`. Mechanism: `tests/db-guard.ts` refuses non-`_test` databases in Vitest and Playwright.
- **Vite 8 Lock:** never run `npm run check` and `npm run test:e2e` in parallel. Port `5175` must be closed before `test:e2e` (single-server lock; `--bypass-lock` is forbidden). **Yalnız metin.**
- New API route prefixes are added only to `src/contracts/api-prefixes.ts`; the `vite.config.ts` dev proxy is generated from that list (ADR-0007 §4). Mechanism: the generated proxy itself.

## Known Limits of the Mechanisms (yalnız metin)
- `ask`/`deny` patterns match how a command is written. `git -C . push`, `sh -c "…"` or an `exec` from inside `node`/`npm` get past them. This layer protects against accidents, not against deliberate evasion.
- `Edit` deny rules also cover the Bash redirections and file commands Claude Code recognizes (`>`, `tee`, `sed`), but not a `node`/`npm` script that writes the file itself. `Write(...)` deny rules are not matched at all; `Edit(...)` rules cover every file-editing tool.
- `guard-bash.mjs` reads the command text (#65). It does not see a tracked or not-ignored repository script that writes files (review covers it), an `npm` script, a path built from a variable other than `$HOME`/`$PWD`/`$CLAUDE_PROJECT_DIR`, or an interpreter that shells out (`subprocess`, `execSync`). Its write-API list is a pattern list, not a language parser. A parse failure blocks the call (fail closed).
- Permission paths written `/path` resolve against the directory Claude Code was started in; start the agent from the repository root.
- The gate scripts (`scripts/check-*`, `package.json` `check`, `ci.yml`, `pr-meta.yml`) are written and changed by the agent itself; only review protects those changes.
- `check-product-refs` checks that a reference exists, not that it supports the rule (13A found F3/A1 by hand), nor that a `[#N]` issue is open (AC13B.3).
- `Skill(name)` deny blocks the model's Skill tool call (AC13B.9 evidence). What happens when the user types `/name` was not tested and is **yalnız metin.**
- A changed agent definition may load only in a new session; prove agent behavior from a fresh session (K13B.1).

## Autonomous Execution Rule
- Do NOT ask confirmation for routine technical details, file edits, or test runs.
- Ask a question when facing a genuine business-rule contradiction in `docs/PRODUCT.md`, and stop at exactly these three process points (#44):
  1. `/slice-finish` live check: "Canlı kontrol onaylandı mı?" (AC13B.6).
  2. A precondition is `ENGEL` (AC13B.5): no plan, no branch.
  3. A patch to an edit-denied file (e.g. `.claude/settings.json`, G13B.2) waits for the product owner to apply it.
- Permission prompts from `ask` rules are not questions the agent asks; they come from Claude Code.
