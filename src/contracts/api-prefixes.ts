/**
 * ADR-0007: every API path prefix, in one side-effect-free module. The production SPA fallback
 * never answers these with index.html, and vite.config.ts builds its dev proxy from the same list
 * (so the config never loads a module that opens a database client).
 */
export const API_PREFIXES = [
  "/auth",
  "/documents",
  "/departments",
  "/envelopes",
  "/approvals",
  "/desk",
  "/budget",
  "/admin",
  "/healthz",
] as const;

/** Matches on a path-segment boundary: `/auth` and `/auth/me`, never `/authors`. */
export const isApiPath = (path: string): boolean =>
  API_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
