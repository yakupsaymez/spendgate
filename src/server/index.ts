import { mkdirSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createDb, databaseUrl } from "../db/client";
import { assertMigrationsApplied } from "../db/migration-gate";
import { createApp } from "./app";
import { createBlobStore, defaultStorageRoot } from "./blob-store";
import { deliveryFailures } from "./desk-delivery";
import { buildTrustStore } from "./einvoice/signature/roots";
import { createEmailSender } from "./email";
import { loadEnv } from "./env";
import { createExtractor } from "./llm/config";
import { log } from "./log";
import { describeError } from "./log-safe";
import { createMonitor, startMonitor } from "./monitor";
import { healthDetail, serveUi } from "./ops";
import { createRateLimiter } from "./security";
import { createWorker } from "./worker";

const port = Number(process.env.PORT ?? 3000);
// Validated before the DB pool opens so a misconfiguration fails fast (R1).
const env = loadEnv(process.env);
// AC12.4 / ADR-0006: never serve, and never start the worker, on a database out of step with
// this build. The API and the worker are one process (ADR-0005), so this is the only gate.
try {
  await assertMigrationsApplied(databaseUrl());
} catch (err) {
  // AC20.2: a connection error can quote the database name or a value; drift names tags only.
  log("error", "migration gate failed", { err: describeError(err) });
  process.exit(1);
}
const extractor = createExtractor(env.llm);
const sender = createEmailSender(env);
const { db } = createDb();
const storageRoot = defaultStorageRoot(process.env, databaseUrl());
mkdirSync(storageRoot, { recursive: true });
const blobs = createBlobStore(storageRoot);
const limiter = createRateLimiter();

// ADR-0016 §9, §10: a root or test-root digest mismatch throws here and refuses the start.
const trustStore = buildTrustStore({ testRootFile: env.signatureTestRootFile });
log("info", `signature: ${env.signatureTestRootFile ? "test root enabled" : "production roots"}`);
const health = healthDetail(env);
const app = createApp(
  db,
  extractor,
  undefined,
  blobs,
  { appOrigin: env.appOrigin, trustProxy: env.trustProxy, limiter },
  { companyTaxId: env.companyTaxId, trustStore },
  health,
);
// AC22.8: says whether a heartbeat goes out, never where (ADR-0015 §6).
log("info", `external heartbeat: ${health.heartbeat}`);
if (env.uiDistDir) serveUi(app, env.uiDistDir);
serve({ fetch: app.fetch, port }, (info) => {
  log("info", "SpendGate API listening", {
    port: info.port,
    origin: env.appOrigin,
    files: storageRoot,
    worker: env.workerEnabled,
  });
});

// SYSTEM worker: SLA expiry, outbox email and session purge. The timer never keeps the process
// alive on shutdown; `tick` itself never throws and never overlaps a running round. A restore
// drill turns it off (WORKER_ENABLED=false): restored data must not send mail or expire.
if (env.workerEnabled) {
  const worker = createWorker({ db, sender, appOrigin: env.appOrigin, limiter });
  const timer = setInterval(async () => {
    const report = await worker.tick();
    if (report && report.expired.length > 0) {
      log("info", "SLA sweep", { expired: report.expired.length });
    }
    if (report?.delivery && report.delivery.sent + report.delivery.failed > 0) {
      log("info", "outbox", { sent: report.delivery.sent, failed: report.delivery.failed });
    }
  }, env.workerIntervalMs);
  timer.unref();

  // ADR-0015 §5: the monitor follows the worker, so a restore drill neither alerts nor beats.
  // Tests (alerts null) never start it. A tour never throws; one never overlaps the next.
  if (env.alerts) {
    const monitor = createMonitor({
      ...env.monitor,
      now: () => new Date(),
      alerts: env.alerts,
      signatureTestRoot: env.signatureTestRootFile !== undefined,
      workerFailedTours: worker.failedTours,
      deadLetters: async () =>
        [...(await deliveryFailures(db)).values()].reduce((n, list) => n + list.length, 0),
    });
    void startMonitor(monitor, {
      intervalMs: env.monitor.intervalMs,
      every: (ms, fn) => void setInterval(fn, ms).unref(),
    });
  }
}
