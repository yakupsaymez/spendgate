import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { ledgerFilterSchema, ledgerPageSchema } from "../contracts/budget";
import { budgetMonthQuerySchema } from "../contracts/budget-read";
import type { Db } from "../db/client";
import { istanbulPeriod } from "../domain/budget";
import { readBudgetMonth } from "./budget-month";
import { listEnvelopeLedgers } from "./budget-read";
import { listDesk } from "./desk-store";
import { ledgerCsv, listLedgerPage } from "./ledger-query";
import type { Auth, Env } from "./session";

/** Read models of the product UI; they decide nothing and write nothing. */
export function readModelRoutes(db: Db, auth: Auth, now: () => Date) {
  const { requireSession, requireRole } = auth;
  return new Hono<Env>()
    .get("/desk", requireSession, async (c) => c.json(await listDesk(db, now()), 200))
    .get("/budget/ledger", requireSession, requireRole("FINANCE"), async (c) =>
      c.json(await listEnvelopeLedgers(db), 200),
    )
    .get(
      "/budget/month",
      requireSession,
      requireRole("FINANCE"),
      zValidator("query", budgetMonthQuerySchema),
      async (c) => {
        const period = c.req.valid("query").period ?? istanbulPeriod(now());
        return c.json(await readBudgetMonth(db, period), 200);
      },
    )
    .get(
      "/budget/entries",
      requireSession,
      requireRole("FINANCE"),
      zValidator("query", ledgerPageSchema),
      async (c) => c.json(await listLedgerPage(db, c.req.valid("query")), 200),
    )
    .get(
      "/budget/entries.csv",
      requireSession,
      requireRole("FINANCE"),
      zValidator("query", ledgerFilterSchema),
      async (c) => {
        const filter = c.req.valid("query");
        const name = `ledger-${filter.period ?? "all"}.csv`;
        return c.body(await ledgerCsv(db, filter), 200, {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="${name}"`,
          "cache-control": "no-store",
        });
      },
    );
}
