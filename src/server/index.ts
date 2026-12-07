import { serve } from "@hono/node-server";
import { createDb, databaseUrl } from "../db/client";
import { createApp } from "./app";
import { createBlobStore, defaultStorageRoot } from "./blob-store";
import { createEmailSender } from "./email";
import { loadEnv } from "./env";
import { createExtractor } from "./llm/config";
import { createRateLimiter } from "./security";
import { createWorker } from "./worker";

const port = Number(process.env.PORT ?? 3000);
const WORKER_INTERVAL_MS = 60_000;
// Validated before the DB pool opens so a misconfiguration fails fast (R1).
const env = loadEnv(process.env);
const extractor = createExtractor(process.env);
const sender = createEmailSender(env);
const { db } = createDb();
const storageRoot = defaultStorageRoot(process.env, databaseUrl());
const blobs = createBlobStore(storageRoot);
const limiter = createRateLimiter();

const app = createApp(db, extractor, undefined, blobs, {
  appOrigin: env.appOrigin,
  trustProxy: env.trustProxy,
  limiter,
});
serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `SpendGate API listening on http://localhost:${info.port} (origin: ${env.appOrigin}, files: ${storageRoot})`,
  );
});

// SYSTEM worker: SLA expiry, outbox email and session purge. The timer never keeps the process
// alive on shutdown; `tick` itself never throws and never overlaps a running round.
const worker = createWorker({ db, sender, appOrigin: env.appOrigin, limiter });
const timer = setInterval(async () => {
  const report = await worker.tick();
  if (report && report.expired.length > 0) {
    console.log(`SLA sweep expired ${report.expired.length} reservation(s)`);
  }
  if (report?.delivery && report.delivery.sent + report.delivery.failed > 0) {
    console.log(`outbox: ${report.delivery.sent} sent, ${report.delivery.failed} failed`);
  }
}, WORKER_INTERVAL_MS);
timer.unref();
