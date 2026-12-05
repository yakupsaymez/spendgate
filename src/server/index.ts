import { serve } from "@hono/node-server";
import { createDb } from "../db/client";
import { createApp } from "./app";

const port = Number(process.env.PORT ?? 3000);
const { db } = createDb();

serve({ fetch: createApp(db).fetch, port }, (info) => {
  console.log(`SpendGate API listening on http://localhost:${info.port}`);
});
