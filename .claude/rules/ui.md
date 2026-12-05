---
paths:
  - "src/client/**"
  - "src/ui/**"
---
# Frontend & TanStack Query Rules
- Zero raw `fetch`: call backend exclusively via typed Hono `hc<AppType>` inside TanStack Query hooks.
- Format minor units only at display boundaries; disable mutation buttons while `isPending`.
