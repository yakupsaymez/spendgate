import { serve } from "@hono/node-server";
import { createDb } from "../db/client";
import { createApp } from "./app";
import { createExtractor } from "./llm/config";

const port = Number(process.env.PORT ?? 3000);
// Validated before the DB pool opens so a misconfiguration fails fast.
const extractor = createExtractor(process.env);
const { db } = createDb();

serve({ fetch: createApp(db, extractor).fetch, port }, (info) => {
  console.log(`SpendGate API listening on http://localhost:${info.port}`);
});
