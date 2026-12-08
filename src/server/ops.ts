import { readFileSync } from "node:fs";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { isApiPath } from "../contracts/api-prefixes";
import type { Db } from "../db/client";
import type { BlobStore } from "./blob-store";

const HEALTH_TIMEOUT_MS = 2_000;

/** Resolves false on rejection or after `ms`, so a hung dependency cannot hang the probe. */
async function within(ms: number, probe: () => Promise<unknown>): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  const attempt = probe().then(
    (ok) => ok !== false,
    () => false,
  );
  try {
    return await Promise.race([attempt, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** AC12.1: unauthenticated liveness of the two things a restore must bring back. */
export function healthRoutes(db: Db, blobs: BlobStore) {
  return new Hono().get("/healthz", async (c) => {
    const [dbOk, storageOk] = await Promise.all([
      within(HEALTH_TIMEOUT_MS, () => db.execute(sql`SELECT 1`)),
      within(HEALTH_TIMEOUT_MS, () => blobs.probe()),
    ]);
    const ok = dbOk && storageOk;
    return c.json(
      { status: ok ? "ok" : "unavailable", db: dbOk, storage: storageOk },
      ok ? 200 : 503,
    );
  });
}

/**
 * ADR-0007: production serves the built UI itself. Files come from `distDir`; any other GET that
 * is not an API path and does not look like a file (`/approve/<token>`, `/`) gets index.html.
 * Missing assets and API paths stay 404. Registered after the API routes, so those win.
 */
// biome-ignore lint/suspicious/noExplicitAny: mounts on any app regardless of its route types.
export function serveUi(app: Hono<any, any, any>, distDir: string): void {
  const indexHtml = readFileSync(join(distDir, "index.html"), "utf8");
  const files = serveStatic({ root: distDir });
  app.get(
    "*",
    async (c, next) => (isApiPath(c.req.path) ? c.notFound() : files(c, next)),
    (c) => {
      const last = c.req.path.split("/").pop() ?? "";
      if (last.includes(".") || c.req.path.includes("..")) return c.notFound();
      return c.html(indexHtml);
    },
  );
}
