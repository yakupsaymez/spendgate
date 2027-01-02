import { asc, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { adminEvents, departments, users } from "../src/db/schema";
import {
  as,
  createUser,
  ctx,
  disable,
  enable,
  events,
  NEW_PASSWORD,
  newUser,
  PASSWORD,
  resetPassword,
  setupAdminSuite,
} from "./admin-support";

setupAdminSuite();

type Dept = { name: string; approverEmail: string; backupApproverEmail?: string | null };
const depts = () => ctx.client.admin.departments;
const createDept = (json: Dept) => depts().$post({ json }, as(ctx.financeCookie));
/** Sends the row as it is now as `expected` (AC37.1), like a freshly opened form. */
async function updateDept(id: string, json: Dept) {
  const list = await (await depts().$get(undefined, as(ctx.financeCookie))).json();
  const row = list.find((d) => d.id === id);
  if (!row) throw new Error(`no department ${id}`);
  const { name, approverEmail, backupApproverEmail } = row;
  const expected = { name, approverEmail, backupApproverEmail };
  return depts()[":id"].$put({ param: { id }, json: { ...json, expected } }, as(ctx.financeCookie));
}
const archive = (id: string) =>
  depts()[":id"].archive.$post({ param: { id } }, as(ctx.financeCookie));
const unarchive = (id: string) =>
  depts()[":id"].unarchive.$post({ param: { id } }, as(ctx.financeCookie));

const trailOf = (subjectId: string) =>
  ctx.conn.db
    .select()
    .from(adminEvents)
    .where(eq(adminEvents.subjectId, subjectId))
    .orderBy(asc(adminEvents.id));
/** One 200 page of the trail; the `rows` check narrows away the validator's 400 body. */
async function page(query: Record<string, string>) {
  const res = await events(query);
  expect(res.status).toBe(200);
  const body = await res.json();
  if (!("rows" in body)) throw new Error(`no rows: ${JSON.stringify(body)}`);
  return body;
}
const eventCount = async () => (await ctx.conn.db.select().from(adminEvents)).length;

let seq = 0;
const deptName = () => {
  seq += 1;
  return `Dept ${process.pid} ${seq}`;
};

async function newDept(json: Partial<Dept> = {}) {
  const res = await createDept({ name: deptName(), approverEmail: "a@test.local", ...json });
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; name: string };
}

describe("AC19.1 — every administration action is written with actor, subject and before/after", () => {
  it("user actions: create, reset password, disable, enable", async () => {
    const u = await newUser("OPERATOR");
    expect((await resetPassword(u.id, NEW_PASSWORD)).status).toBe(200);
    expect((await disable(u.id)).status).toBe(200);
    expect((await enable(u.id, PASSWORD)).status).toBe(200);

    const trail = await trailOf(u.id);
    expect(trail.map((e) => e.event)).toEqual([
      "USER_CREATED",
      "USER_PASSWORD_RESET",
      "USER_DISABLED",
      "USER_ENABLED",
    ]);
    for (const e of trail) expect(e).toMatchObject({ actorId: ctx.financeId, subjectKind: "USER" });
    const active = { email: u.email, role: "OPERATOR", disabledAt: null };
    expect(trail[0]).toMatchObject({ before: null, after: active });
    expect(trail[1]).toMatchObject({ before: null, after: null });
    expect(trail[2]?.before).toEqual(active);
    expect(trail[2]?.after).toMatchObject({ email: u.email, disabledAt: expect.any(String) });
    expect(trail[3]?.before).toEqual(trail[2]?.after);
    expect(trail[3]?.after).toEqual(active);
  });

  it("department actions: create, approver and backup change, no-op PUT, archive, restore", async () => {
    const d = await newDept();
    const base = { name: d.name, approverEmail: "a@test.local" };
    const withBackup = {
      ...base,
      approverEmail: "b@test.local",
      backupApproverEmail: "c@test.local",
    };
    expect((await updateDept(d.id, withBackup)).status).toBe(200);
    expect((await updateDept(d.id, withBackup)).status).toBe(200); // changes nothing
    expect((await archive(d.id)).status).toBe(200);
    expect((await unarchive(d.id)).status).toBe(200);

    const trail = await trailOf(d.id);
    expect(trail.map((e) => e.event)).toEqual([
      "DEPARTMENT_CREATED",
      "DEPARTMENT_UPDATED",
      "DEPARTMENT_UPDATED",
      "DEPARTMENT_ARCHIVED",
      "DEPARTMENT_UNARCHIVED",
    ]);
    for (const e of trail)
      expect(e).toMatchObject({ actorId: ctx.financeId, subjectKind: "DEPARTMENT" });
    const v0 = { ...base, backupApproverEmail: null, archivedAt: null };
    const v1 = { ...withBackup, archivedAt: null };
    expect(trail[0]).toMatchObject({ before: null, after: v0 });
    expect(trail[1]).toMatchObject({ before: v0, after: v1 });
    expect(trail[2]).toMatchObject({ before: v1, after: v1 });
    expect(trail[3]?.after).toMatchObject({ archivedAt: expect.any(String) });
    expect(trail[4]).toMatchObject({ before: trail[3]?.after, after: v1 });
  });

  it("#94 (accepted): a PUT without backupApproverEmail clears the backup and records x → null", async () => {
    const d = await newDept({ backupApproverEmail: "keep@test.local" });
    const res = await updateDept(d.id, { name: d.name, approverEmail: "a@test.local" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ backupApproverEmail: null });
    const last = (await trailOf(d.id)).at(-1);
    expect(last?.event).toBe("DEPARTMENT_UPDATED");
    expect(last?.before).toMatchObject({ backupApproverEmail: "keep@test.local" });
    expect(last?.after).toMatchObject({ backupApproverEmail: null });
  });

  it("no password, scrypt string or stored hash appears in any event", async () => {
    const rows = await ctx.conn.db.select().from(adminEvents);
    const hashes = (await ctx.conn.db.select({ h: users.passwordHash }).from(users)).map(
      (r) => r.h,
    );
    const text = JSON.stringify(rows.map((r) => [r.before, r.after]));
    for (const secret of [PASSWORD, NEW_PASSWORD, "scrypt$", "password", ...hashes])
      expect(text).not.toContain(secret);
  });
});

describe("AC19.2 — admin_events is append-only in the database", () => {
  it("UPDATE and DELETE fail; only USER_CREATED may have no actor", async () => {
    await newUser("OPERATOR");
    const appendOnly = { cause: { code: "23001", message: /admin_events is append-only/ } };
    await expect(
      ctx.conn.db.execute(sql`UPDATE admin_events SET event = event`),
    ).rejects.toMatchObject(appendOnly);
    await expect(ctx.conn.db.execute(sql`DELETE FROM admin_events`)).rejects.toMatchObject(
      appendOnly,
    );
    await expect(
      ctx.conn.db.insert(adminEvents).values({
        actorId: null,
        subjectKind: "USER",
        subjectId: ctx.financeId,
        event: "USER_DISABLED",
      }),
    ).rejects.toMatchObject({ cause: { code: "23514" } });
  });
});

describe("AC19.3 — an action whose event cannot be written is rolled back", () => {
  it("every action answers 500 and leaves no trace while inserts into admin_events fail", async () => {
    const u = await newUser("OPERATOR");
    const off = await newUser("OPERATOR");
    expect((await disable(off.id)).status).toBe(200);
    const d = await newDept();
    const gone = await newDept();
    expect((await archive(gone.id)).status).toBe(200);
    const before = {
      users: await ctx.conn.db.select().from(users).orderBy(asc(users.id)),
      depts: await ctx.conn.db.select().from(departments).orderBy(asc(departments.id)),
      events: await eventCount(),
    };

    await ctx.conn.db.execute(sql`
      CREATE FUNCTION test_admin_events_fail() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'admin_events unavailable'; END; $$`);
    await ctx.conn.db.execute(sql`
      CREATE TRIGGER test_admin_events_fail BEFORE INSERT ON admin_events
      FOR EACH ROW EXECUTE FUNCTION test_admin_events_fail()`);
    try {
      const calls = [
        () =>
          createUser({
            email: `rollback-${process.pid}@test.local`,
            role: "OPERATOR",
            password: PASSWORD,
          }),
        () => resetPassword(u.id, NEW_PASSWORD),
        () => disable(u.id),
        () => enable(off.id, NEW_PASSWORD),
        () => createDept({ name: deptName(), approverEmail: "a@test.local" }),
        () => updateDept(d.id, { name: d.name, approverEmail: "z@test.local" }),
        () => archive(d.id),
        () => unarchive(gone.id),
      ];
      for (const call of calls) expect((await call()).status).toBe(500);
    } finally {
      await ctx.conn.db.execute(sql`DROP TRIGGER test_admin_events_fail ON admin_events`);
      await ctx.conn.db.execute(sql`DROP FUNCTION test_admin_events_fail()`);
    }

    expect(await ctx.conn.db.select().from(users).orderBy(asc(users.id))).toEqual(before.users);
    expect(await ctx.conn.db.select().from(departments).orderBy(asc(departments.id))).toEqual(
      before.depts,
    );
    expect(await eventCount()).toBe(before.events);
  });

  it("a duplicate e-mail or department name is 409 and writes no event", async () => {
    const u = await newUser("OPERATOR");
    const d = await newDept();
    const n = await eventCount();
    const dupUser = await createUser({ email: u.email, role: "OPERATOR", password: PASSWORD });
    expect(dupUser.status).toBe(409);
    const dupDept = await createDept({ name: d.name.toUpperCase(), approverEmail: "a@test.local" });
    expect(dupDept.status).toBe(409);
    const other = await newDept();
    const clash = await updateDept(other.id, { name: d.name, approverEmail: "a@test.local" });
    expect(clash.status).toBe(409);
    expect(await eventCount()).toBe(n + 1); // only `other`'s DEPARTMENT_CREATED
  });
});

describe("AC19.6 — FINANCE pages and filters the trail; others are refused", () => {
  it("pages newest first and filters by event and subject kind", async () => {
    for (let i = 0; i < 3; i += 1) await newDept();
    const body = await page({ pageSize: "100" });
    expect(body.total).toBe(await eventCount());
    const ids = body.rows.map((r) => r.id);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));

    const p1 = await page({ pageSize: "2", page: "1" });
    const p2 = await page({ pageSize: "2", page: "2" });
    expect(p1.rows).toHaveLength(2);
    expect(p2.rows.map((r) => r.id)).toEqual(ids.slice(2, 4));

    const disabled = await page({ event: "USER_DISABLED" });
    expect(disabled.rows.length).toBeGreaterThan(0);
    expect(disabled.rows.every((r) => r.event === "USER_DISABLED")).toBe(true);
    const deptRows = await page({ subjectKind: "DEPARTMENT" });
    expect(deptRows.rows.every((r) => r.subjectKind === "DEPARTMENT")).toBe(true);
    expect(deptRows.rows[0]).toMatchObject({ actorEmail: "finance@test.local" });
    expect(deptRows.rows[0]?.subjectLabel).toMatch(/^Dept /);
  });

  it("before/after carry only snapshot fields, and a SYSTEM row has no actor e-mail", async () => {
    const u = await newUser("OPERATOR");
    const leaky = { email: u.email, role: "OPERATOR", disabledAt: null, passwordHash: "leak" };
    await ctx.conn.db.insert(adminEvents).values([
      {
        actorId: ctx.financeId,
        subjectKind: "USER",
        subjectId: u.id,
        event: "USER_DISABLED",
        before: leaky,
      },
      { actorId: null, subjectKind: "USER", subjectId: u.id, event: "USER_CREATED", after: leaky },
    ]);
    const body = await page({ subjectKind: "USER", pageSize: "2" });
    expect(JSON.stringify(body)).not.toContain("leak");
    expect(body.rows[0]).toMatchObject({
      event: "USER_CREATED",
      actorEmail: null,
      subjectLabel: u.email,
    });
    expect(body.rows[0]?.after).toEqual({ email: u.email, role: "OPERATOR", disabledAt: null });
  });

  it("rejects a page size above 100; OPERATOR gets 403 and no session 401", async () => {
    expect((await events({ pageSize: "101" })).status).toBe(400);
    expect((await events({ event: "NOPE" })).status).toBe(400);
    expect((await events({}, ctx.operatorCookie)).status).toBe(403);
    expect((await ctx.client.admin.events.$get({ query: {} })).status).toBe(401);
  });
});
