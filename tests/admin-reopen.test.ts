import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditEvents, documents, ledgerEntries, sessions, users } from "../src/db/schema";
import { hashToken } from "../src/server/session";
import { twoLineInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const as = (cookie: string) => ({ headers: { cookie } });
const fin = () => as(h.financeCookie);
const OLD = "old-password-1234";
const NEW = "new-password-5678";

const admin = () => h.client.admin;
const login = (email: string, password: string) =>
  h.client.auth.login.$post({ json: { email, password } });
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0] as string;
const me = (cookie: string) => h.client.auth.me.$get(undefined, as(cookie));
const enable = (id: string, json: { password: string }) =>
  admin().users[":id"].enable.$post({ param: { id }, json }, fin());

describe("AC19.4 — a re-enabled account needs a new password; the old one and old sessions stay dead", () => {
  it("re-enables only with a new password", async () => {
    const email = `reopen-${process.pid}@test.local`;
    const created = await admin().users.$post(
      { json: { email, role: "OPERATOR", password: OLD } },
      fin(),
    );
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const oldCookie = cookieOf(await login(email, OLD));
    expect((await me(oldCookie)).status).toBe(200);

    expect((await admin().users[":id"].disable.$post({ param: { id } }, fin())).status).toBe(200);
    // A session row left behind while disabled (cf. AC8.2) must not come back to life.
    const stray = "stray-session-token";
    await h.conn.db.insert(sessions).values({
      id: hashToken(stray),
      userId: id,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    const missing = await admin().users[":id"].enable.$post(
      // @ts-expect-error — the password is required (ADR-0012 §7)
      { param: { id }, json: {} },
      fin(),
    );
    expect(missing.status).toBe(400);
    expect((await enable(id, { password: "short" })).status).toBe(400);

    const res = await enable(id, { password: NEW });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id, email, role: "OPERATOR", disabledAt: null });

    expect((await login(email, OLD)).status).toBe(401);
    expect((await me(oldCookie)).status).toBe(401);
    expect((await me(`sg_session=${stray}`)).status).toBe(401);
    expect(await h.conn.db.select().from(sessions).where(eq(sessions.userId, id))).toHaveLength(0);
    const fresh = await login(email, NEW);
    expect(fresh.status).toBe(200);
    expect((await me(cookieOf(fresh))).status).toBe(200);
  });

  it("an active account is 409 USER_ACTIVE; an unknown one 404", async () => {
    const [op] = await h.conn.db.select().from(users).where(eq(users.id, h.operatorId));
    const res = await enable(h.operatorId, { password: NEW });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "USER_ACTIVE" });
    const [after] = await h.conn.db.select().from(users).where(eq(users.id, h.operatorId));
    expect(after?.passwordHash).toBe(op?.passwordHash);
    expect((await enable("00000000-0000-4000-8000-000000000000", { password: NEW })).status).toBe(
      404,
    );
  });
});

describe("AC19.5 — a restored department takes documents again; history is unchanged", () => {
  const snapshot = async () => ({
    documents: await h.conn.db.select().from(documents).orderBy(asc(documents.id)),
    ledger: await h.conn.db.select().from(ledgerEntries).orderBy(asc(ledgerEntries.id)),
    audit: await h.conn.db.select().from(auditEvents).orderBy(asc(auditEvents.id)),
  });
  const unarchive = (id: string) =>
    admin().departments[":id"].unarchive.$post({ param: { id } }, fin());

  it("restores an archived department without touching past rows", async () => {
    expect((await s.setEnvelope(100_000_000, "2026-11")).status).toBe(200);
    const posted = await s.uploadOk(output(twoLineInvoice()));
    const token = await s.submitOk(posted.id);
    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
    await s.uploadOk(output(twoLineInvoice(5_002)));

    const archived = await admin().departments[":id"].archive.$post(
      { param: { id: h.departmentId } },
      fin(),
    );
    expect(archived.status).toBe(200);
    const refused = await s.upload(output(twoLineInvoice()));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: "DEPARTMENT_ARCHIVED" });

    const history = await snapshot();
    const res = await unarchive(h.departmentId);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: h.departmentId, archivedAt: null });
    expect(await snapshot()).toEqual(history);

    const fresh = await s.upload(output(twoLineInvoice()));
    expect(fresh.status).toBe(201);
  });

  it("an active department is 409 DEPARTMENT_ACTIVE; an unknown one 404", async () => {
    const res = await unarchive(h.otherDepartmentId);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "DEPARTMENT_ACTIVE" });
    expect((await unarchive("00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });
});
