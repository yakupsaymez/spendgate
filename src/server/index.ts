import { serve } from "@hono/node-server";
import { createDb, databaseUrl } from "../db/client";
import { createApp } from "./app";
import { createBlobStore, defaultStorageRoot } from "./blob-store";
import { createExtractor } from "./llm/config";
import { purgeExpiredSessions } from "./session";
import { expireDueReservations } from "./sla-store";

const port = Number(process.env.PORT ?? 3000);
const SWEEP_INTERVAL_MS = 60_000;
// Validated before the DB pool opens so a misconfiguration fails fast.
const extractor = createExtractor(process.env);
const { db } = createDb();
const storageRoot = defaultStorageRoot(process.env, databaseUrl());
const blobs = createBlobStore(storageRoot);

serve({ fetch: createApp(db, extractor, undefined, blobs).fetch, port }, (info) => {
  console.log(`SpendGate API listening on http://localhost:${info.port} (files: ${storageRoot})`);
});

// A4 + #3: SYSTEM sweep. A slow round is skipped over rather than overlapped; each step fails on
// its own, so a session purge error never blocks SLA expiry (or vice versa). The timer never keeps
// the process alive on shutdown.
let sweeping = false;
const sweep = setInterval(async () => {
  if (sweeping) return;
  sweeping = true;
  try {
    try {
      const expired = await expireDueReservations(db, new Date());
      if (expired.length > 0) console.log(`SLA sweep expired ${expired.length} reservation(s)`);
    } catch (err) {
      console.error("SLA sweep failed", err);
    }
    try {
      await purgeExpiredSessions(db, new Date());
    } catch (err) {
      console.error("session purge failed", err);
    }
  } finally {
    sweeping = false;
  }
}, SWEEP_INTERVAL_MS);
sweep.unref();
