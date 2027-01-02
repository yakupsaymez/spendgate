import { describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { adminEvents } from "../src/db/schema";
import { listAdminEvents } from "../src/server/admin-events";
import { ctx, newUser, setupAdminSuite } from "./admin-support";

setupAdminSuite();

/** The query builder, with `after` run once its answer is in and before the caller sees it. */
const then = <T extends object>(builder: T, after: () => Promise<void>): T =>
  new Proxy(builder, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key);
      if (typeof value !== "function") return value;
      if (key !== "then") return (...args: unknown[]) => then(value.apply(target, args), after);
      return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) =>
        value
          .call(target, async (answer: unknown) => {
            await after();
            return answer;
          })
          .then(ok, bad);
    },
  });

/** `db` in which `after` runs behind the first select, inside a transaction or not. */
function between(db: Db, after: () => Promise<void>): Db {
  let first = true;
  const wrap = <T extends object>(conn: T): T =>
    new Proxy(conn, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key);
        if (typeof value !== "function") return value;
        if (key === "transaction")
          return (run: (tx: object) => unknown, config: unknown) =>
            value.call(target, (tx: object) => run(wrap(tx)), config);
        if (key !== "select") return value.bind(target);
        return (...args: unknown[]) => {
          const builder = value.apply(target, args);
          if (!first) return builder;
          first = false;
          return then(builder, after);
        };
      },
    });
  return wrap(db);
}

describe("#97: the count and the rows of the event log are read at one moment", () => {
  it("does not let an event written between the two reads into only one of them", async () => {
    const user = await newUser("OPERATOR");
    const query = { page: 1, pageSize: 100 };
    const before = await listAdminEvents(ctx.conn.db, query);
    let written = 0;
    // Written on another connection, and committed, while the list is half read.
    const read = await listAdminEvents(
      between(ctx.conn.db, async () => {
        const snapshot = { email: user.email, role: "OPERATOR" as const, disabledAt: null };
        await ctx.conn.db.insert(adminEvents).values({
          actorId: ctx.financeId,
          subjectKind: "USER",
          subjectId: user.id,
          event: "USER_PASSWORD_RESET",
          before: snapshot,
          after: snapshot,
        });
        written += 1;
      }),
      query,
    );
    expect(written).toBe(1);
    expect(read.total).toBe(before.total);
    expect(read.rows).toHaveLength(read.total);
    expect((await listAdminEvents(ctx.conn.db, query)).total).toBe(before.total + 1);
  });
});
