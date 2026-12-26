import { defineConfig } from "vite";

// AC26.7 (ADR-0026 §5): the live check's sample step, built on this machine into var/ (ignored by
// git and Docker) and mounted into its own service by docker-compose.livecheck.yml. It is not an
// entry of vite.server.config.ts, so no image holds it. Dependencies come from the image.
export default defineConfig({
  build: {
    ssr: true,
    outDir: "var/livecheck/samples",
    emptyOutDir: true,
    target: "node22",
    rollupOptions: {
      input: { "livecheck-samples": "src/db/livecheck-samples.ts" },
      output: { format: "esm", entryFileNames: "[name].mjs" },
    },
  },
});
