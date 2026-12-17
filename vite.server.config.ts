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
        // ADR-0015 §3, §7: the ops service's scheduler, the certificate check it runs daily and
        // the manifest verifier the restore check uses.
        "ops-run": "src/db/ops-run.ts",
        "cert-check": "src/server/cert-check.ts",
        "backup-manifest": "src/db/backup-manifest.ts",
        // Not run on its own in the image: an entry only so its CLI's main-module check is not
        // inlined into ops-run.mjs (tests/server-bundle-entries.test.ts).
        "backup-snapshot": "src/db/backup-snapshot.ts",
        // AC22.5 (B4): the off-site restore check; run in a clean ops container by the smoke.
        "restore-check": "src/db/restore-check.ts",
      },
      output: {
        format: "esm",
        entryFileNames: "[name].mjs",
        chunkFileNames: "chunks/[name]-[hash].mjs",
      },
    },
  },
});
