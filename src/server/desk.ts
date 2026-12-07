import { Hono } from "hono";
import type { Db } from "../db/client";
import { listEnvelopeLedgers } from "./budget-read";
import { listDesk } from "./desk-store";
import type { Auth, Env } from "./session";

/** Read models of the product UI; they decide nothing and write nothing. */
export function readModelRoutes(db: Db, auth: Auth) {
  const { requireSession, requireRole } = auth;
  return new Hono<Env>()
    .get("/desk", requireSession, async (c) => c.json(await listDesk(db), 200))
    .get("/budget/ledger", requireSession, requireRole("FINANCE"), async (c) =>
      c.json(await listEnvelopeLedgers(db), 200),
    );
}
