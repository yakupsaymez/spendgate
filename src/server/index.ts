import { mkdirSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createDb, databaseUrl } from "../db/client";
import { assertMigrationsApplied } from "../db/migration-gate";
import { createApp } from "./app";
import { createBlobStore, defaultStorageRoot } from "./blob-store";
import { createEmailSender } from "./email";
import { loadEnv } from "./env";
import { createExtractor } from "./llm/config";
import { describeError } from "./log-safe";
import { serveUi } from "./ops";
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
  console.error(`migration gate failed: ${describeError(err)}`);
  process.exit(1);
}
const extractor = createExtractor(env.llm);
const sender = createEmailSender(env);
const { db } = createDb();
const storageRoot = defaultStorageRoot(process.env, databaseUrl());
mkdirSync(storageRoot, { recursive: true });
const blobs = createBlobStore(storageRoot);
const limiter = createRateLimiter();

const app = createApp(
  db,
  extractor,
  undefined,
  blobs,
  { appOrigin: env.appOrigin, trustProxy: env.trustProxy, limiter },
  { companyTaxId: env.companyTaxId },
);
if (env.uiDistDir) serveUi(app, env.uiDistDir);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `SpendGate API listening on http://localhost:${info.port} (origin: ${env.appOrigin}, files: ${storageRoot}, worker: ${env.workerEnabled ? "on" : "off"})`,
  );
});

// SYSTEM worker: SLA expiry, outbox email and session purge. The timer never keeps the process
// alive on shutdown; `tick` itself never throws and never overlaps a running round. A restore
// drill turns it off (WORKER_ENABLED=false): restored data must not send mail or expire.
if (env.workerEnabled) {
  const worker = createWorker({ db, sender, appOrigin: env.appOrigin, limiter });
  const timer = setInterval(async () => {
    const report = await worker.tick();
    if (report && report.expired.length > 0) {
      console.log(`SLA sweep expired ${report.expired.length} reservation(s)`);
    }
    if (report?.delivery && report.delivery.sent + report.delivery.failed > 0) {
      console.log(`outbox: ${report.delivery.sent} sent, ${report.delivery.failed} failed`);
    }
  }, env.workerIntervalMs);
  timer.unref();
}
