---
paths:
  - "src/db/**"
  - "src/server/**"
  - "drizzle/**"
---
# Database & Hono RPC Rules
- Chain Hono route definitions (`const routes = new Hono().post(...).get(...)`) and export `type AppType = typeof routes`.
- Acquire `SELECT ... FOR UPDATE` on `budget_envelopes` inside `db.transaction()` before checking balance.
- Enforce append-only `ledger_entries` via PostgreSQL trigger blocking `UPDATE` and `DELETE`.
- Use real HttpOnly session cookies (`scrypt` password hash); never trust role headers.
