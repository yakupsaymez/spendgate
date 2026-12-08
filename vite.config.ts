import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { API_PREFIXES } from "./src/contracts/api-prefixes.ts";

// The UI build and dev server only. It runs inside the Docker build, where tests/ does not exist,
// so it never imports test code (enforced by check-boundaries); Vitest lives in vitest.config.ts.

// E2E points the dev proxy at its own API port (see playwright.config.ts).
const apiTarget = process.env.API_PROXY_TARGET ?? "http://localhost:3000";

export default defineConfig({
  plugins: [react()],
  server: {
    // Dev pins 5175 (5173 belongs to another local project); E2E's CLI `--port 5174 --strictPort`
    // overrides both (playwright.config.ts). Open dev at http://spendgate.localhost:5175 so the
    // browser keeps SpendGate's cookies and saved passwords apart from other localhost apps.
    port: 5175,
    strictPort: true,
    allowedHosts: ["spendgate.localhost"],
    // ADR-0007: one list for the dev proxy and the production SPA fallback. Keys starting with `^`
    // are regexes, so `/auth` proxies `/auth` and `/auth/...` but never a UI route like `/authors`.
    proxy: Object.fromEntries(API_PREFIXES.map((p) => [`^${p}(?:[/?]|$)`, apiTarget])),
  },
});
