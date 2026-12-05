---
paths:
  - "src/domain/**"
  - "src/contracts/**"
---
# Domain & Contract Rules
- Pure functions only: zero DB, HTTP, Hono, filesystem, or `process.env` imports.
- Pass current time (`now: Date`) explicitly as an argument; never call `new Date()` inside domain logic.
- All monetary values must be integer minor units (`_minor`) and fractional quantities integer milli-units (`_milli`).
