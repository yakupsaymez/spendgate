import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { isApiPath } from "../contracts/api-prefixes";
import type { Db } from "../db/client";
import type { BlobStore } from "./blob-store";
import type { AppEnv } from "./env";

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

/** ADR-0015 §6: what /healthz may say about the operations wiring; fixed values, never a URL. */
export type HealthDetail = {
  heartbeat: "configured" | "none";
  alerts: "configured" | "disabled";
  /** ADR-0016 §9 (decision 1d): which roots verify signatures; never the file's path. */
  signature: "production" | "test-root";
  /** `ops_state`, read on each request for `offsite`; null = unknown. */
  opsStateDir: string | null;
};

const NO_DETAIL: HealthDetail = {
  heartbeat: "none",
  alerts: "disabled",
  signature: "production",
  opsStateDir: null,
};

/** The production path (index.ts); tests without an alert channel read as disabled. */
export function healthDetail(env: AppEnv): HealthDetail {
  return {
    heartbeat: env.monitor.heartbeatUrl ? "configured" : "none",
    alerts: env.alerts && env.alerts !== "disabled" ? "configured" : "disabled",
    // index.ts builds the trust store from the same name; a wrong file refuses the start.
    signature: env.signatureTestRootFile ? "test-root" : "production",
    opsStateDir: env.monitor.opsStateDir,
  };
}

/**
 * E3, B11: from ops' run.json; "unknown" when it is missing, unreadable, not JSON or has no known
 * `offsite`. A record corrupt in another way can still show its last written value (X3, #158).
 */
async function offsiteState(dir: string | null): Promise<string> {
  if (!dir) return "unknown";
  try {
    const run = JSON.parse(await readFile(join(dir, "run.json"), "utf8")) as Record<
      string,
      unknown
    >;
    if (run.status === "config_error") return "invalid";
    if (run.offsite === "configured" || run.offsite === "disabled") return run.offsite;
  } catch {}
  return "unknown";
}

/**
 * AC12.1: unauthenticated liveness of the two things a restore must bring back. The ADR-0015 §6
 * fields only describe; 200/503 follow the database and the store alone (ADR-0007 §5).
 */
export function healthRoutes(db: Db, blobs: BlobStore, detail: HealthDetail = NO_DETAIL) {
  return new Hono().get("/healthz", async (c) => {
    const [dbOk, storageOk, offsite] = await Promise.all([
      within(HEALTH_TIMEOUT_MS, () => db.execute(sql`SELECT 1`)),
      within(HEALTH_TIMEOUT_MS, () => blobs.probe()),
      offsiteState(detail.opsStateDir),
    ]);
    const ok = dbOk && storageOk;
    const { heartbeat, alerts, signature } = detail;
    return c.json(
      {
        status: ok ? "ok" : "unavailable",
        db: dbOk,
        storage: storageOk,
        heartbeat,
        alerts,
        signature,
        offsite,
      },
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
