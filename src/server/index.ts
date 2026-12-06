import { serve } from "@hono/node-server";
import { createDb } from "../db/client";
import { createApp } from "./app";
import { DEMO_SCRIPTS, FakeLLMAdapter } from "./llm/extractor";

const port = Number(process.env.PORT ?? 3000);
const { db } = createDb();

serve({ fetch: createApp(db, new FakeLLMAdapter(DEMO_SCRIPTS)).fetch, port }, (info) => {
  console.log(`SpendGate API listening on http://localhost:${info.port}`);
});
