import { asc, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { adminEvents, departments } from "../src/db/schema";
import { as, ctx, setupAdminSuite } from "./admin-support";

setupAdminSuite();

type Values = { name: string; approverEmail: string; backupApproverEmail: string | null };

const depts = () => ctx.client.admin.departments;

let seq = 0;
async function newDept(backupApproverEmail: string | null = null) {
  seq += 1;
  const res = await depts().$post(
    {
      json: {
        name: `Conflict ${process.pid} ${seq}`,
        approverEmail: "lead@test.local",
        backupApproverEmail,
      },
    },
    as(ctx.financeCookie),
  );
  expect(res.status).toBe(201);
  const d = (await res.json()) as Values & { id: string };
  const opened: Values = {
    name: d.name,
    approverEmail: d.approverEmail,
    backupApproverEmail: d.backupApproverEmail,
  };
  return { id: d.id, opened };
}

/** `body` is untyped on purpose: the refused shapes do not satisfy the contract. */
const put = (id: string, body: unknown) =>
  depts()[":id"].$put({ param: { id }, json: body as never }, as(ctx.financeCookie));

const rowOf = async (id: string) =>
  (await ctx.conn.db.select().from(departments).where(eq(departments.id, id)))[0];

const updatesOf = async (id: string) =>
  (
    await ctx.conn.db
      .select()
      .from(adminEvents)
      .where(eq(adminEvents.subjectId, id))
      .orderBy(asc(adminEvents.id))
  ).filter((e) => e.event === "DEPARTMENT_UPDATED");

/** Resolves once `n` statements of this database wait for a lock. */
async function lockWaiters(n: number) {
  await expect
    .poll(async () => {
      const [row] = await ctx.conn.db.execute<{ waiting: number }>(sql`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`);
      return row?.waiting;
    })
    .toBe(n);
}

describe("AC37.1 — a department update based on an old state is refused (ADR-0024 §3)", () => {
  it("(a) each of the three compared fields: 409, the row stays, no event", async () => {
    const { id, opened } = await newDept("second@test.local");
    const row = await rowOf(id);
    const stale: Values[] = [
      { ...opened, name: `${opened.name} old` },
      { ...opened, approverEmail: "old@test.local" },
      { ...opened, backupApproverEmail: "old@test.local" },
      { ...opened, backupApproverEmail: null },
      // Compared as sent: no trimming and no lower-casing.
      { ...opened, approverEmail: "Lead@test.local" },
      { ...opened, name: ` ${opened.name}` },
    ];
    for (const expected of stale) {
      const res = await put(id, { ...opened, approverEmail: "new@test.local", expected });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "DEPARTMENT_CHANGED" });
    }
    expect(await rowOf(id)).toEqual(row);
    expect(await updatesOf(id)).toHaveLength(0);
  });

  it("(b) two concurrent updates of the same state: one 200, one 409, one event", async () => {
    const { id, opened } = await newDept();
    let pending: ReturnType<typeof put>[] = [];
    // Hold the row so that both requests are in flight before either can compare.
    await ctx.conn.db.transaction(async (tx) => {
      await tx.select().from(departments).where(eq(departments.id, id)).for("update");
      pending = ["one@test.local", "two@test.local"].map((approverEmail) =>
        put(id, { ...opened, approverEmail, expected: opened }),
      );
      await lockWaiters(2);
    });
    const results = await Promise.all(pending);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const refused = results.find((r) => r.status === 409);
    expect(await refused?.json()).toEqual({ error: "DEPARTMENT_CHANGED" });
    const updates = await updatesOf(id);
    expect(updates).toHaveLength(1);
    expect(updates[0]?.after).toMatchObject({
      approverEmail: (await rowOf(id))?.approverEmail,
    });
  });

  it("(c) without expected: 400", async () => {
    const { id, opened } = await newDept();
    expect((await put(id, opened)).status).toBe(400);
    expect(await updatesOf(id)).toHaveLength(0);
  });

  it("(d) expected.backupApproverEmail has no default: missing is 400, null is accepted", async () => {
    const { id, opened } = await newDept();
    const { backupApproverEmail: _, ...partial } = opened;
    expect((await put(id, { ...opened, expected: partial })).status).toBe(400);
    expect(await updatesOf(id)).toHaveLength(0);
    expect(opened.backupApproverEmail).toBeNull();
    expect((await put(id, { ...opened, expected: opened })).status).toBe(200);
  });

  it("(e) an archived department answers DEPARTMENT_ARCHIVED before comparing", async () => {
    const { id, opened } = await newDept();
    const archived = await depts()[":id"].archive.$post({ param: { id } }, as(ctx.financeCookie));
    expect(archived.status).toBe(200);
    const res = await put(id, { ...opened, expected: { ...opened, name: "old" } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "DEPARTMENT_ARCHIVED" });
  });

  it("(f) a current update that changes nothing is 200 and writes an event", async () => {
    const { id, opened } = await newDept("second@test.local");
    expect((await put(id, { ...opened, expected: opened })).status).toBe(200);
    const updates = await updatesOf(id);
    expect(updates).toHaveLength(1);
    expect(updates[0]?.before).toEqual(updates[0]?.after);
  });
});
