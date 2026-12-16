import { defineConfig } from "vite";

// ADR-0007: the production server bundle (Node ESM). Dependencies stay external and come from the
// image's `npm ci --omit=dev`; drizzle/ is read at runtime from the working directory.
export default defineConfig({
  build: {
    ssr: true,
    outDir: "dist-server",
    emptyOutDir: true,
    target: "node22",
    sourcemap: true,
    rollupOptions: {
      input: {
        server: "src/server/index.ts",
        migrate: "src/db/migrate.ts",
        seed: "src/db/seed-production.ts",
        // ADR-0013 §3: run by hand (RUNBOOK); dry run unless --apply.
        "file-retention": "src/db/file-retention.ts",
      },
      output: {
        format: "esm",
        entryFileNames: "[name].mjs",
        chunkFileNames: "chunks/[name]-[hash].mjs",
      },
    },
  },
});
