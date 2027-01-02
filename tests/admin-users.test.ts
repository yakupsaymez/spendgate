import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { sessions, users } from "../src/db/schema";
import {
  activeFinance,
  as,
  cookieOf,
  createUser,
  ctx,
  disable,
  login,
  me,
  newUser,
  PASSWORD,
  setupAdminSuite,
} from "./admin-support";

setupAdminSuite();

describe("AC8.1 — FINANCE opens a department and an OPERATOR account", () => {
  it("the new operator logs in without a seed and uploads into the new department", async () => {
    const dept = await ctx.client.admin.departments.$post(
      { json: { name: "  Research   Lab ", approverEmail: " Lab-Approver@Test.local " } },
      as(ctx.financeCookie),
    );
    expect(dept.status).toBe(201);
    const d = (await dept.json()) as { id: string; name: string; approverEmail: string };
    expect(d).toMatchObject({ name: "Research Lab", approverEmail: "lab-approver@test.local" });

    const res = await createUser({
      email: "  New.Op@Test.LOCAL ",
      role: "OPERATOR",
      password: PASSWORD,
    });
    expect(res.status).toBe(201);
    const created = await res.json();
    expect(created).toMatchObject({
      email: "new.op@test.local",
      role: "OPERATOR",
      disabledAt: null,
    });
    expect(JSON.stringify(created)).not.toMatch(/password|hash/i);

    const cookie = cookieOf(await login({ email: "new.op@test.local", password: PASSWORD }));
    const file = new File(["%PDF-ac81"], "ac81.pdf", { type: "application/pdf" });
    const up = await ctx.client.documents.$post({ form: { departmentId: d.id, file } }, as(cookie));
    expect(up.status).toBe(201);
  });

  it("lists users without any password material", async () => {
    const res = await ctx.client.admin.users.$get(undefined, as(ctx.financeCookie));
    expect(res.status).toBe(200);
    const rows = await res.json();
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(rows)).not.toMatch(/password|hash/i);
  });

  it("lists Operators before Finance and sorts each role by email, not by insertion", async () => {
    const mail = (letter: string) => `${letter}-order@test.local`;
    // Ten of them in no order, the roles interleaved: no scan of the table returns these sorted.
    const added = [..."hcjaegbidf"].map((letter, i) => ({
      email: mail(letter),
      role: i % 2 === 0 ? ("OPERATOR" as const) : ("FINANCE" as const),
      passwordHash: "never-signs-in",
    }));
    await ctx.conn.db.insert(users).values(added);

    const res = await ctx.client.admin.users.$get(undefined, as(ctx.financeCookie));
    const rows = (await res.json()) as { email: string; role: string }[];
    const listed = rows.filter((r) => r.email.endsWith("-order@test.local")).map((r) => r.email);
    expect(listed).toEqual([..."bdehj", ..."acfgi"].map(mail));
  });

  it("a case variant of an existing email is 409 EMAIL_ALREADY_EXISTS; a short password is 400", async () => {
    const dup = await createUser({
      email: "NEW.OP@test.local",
      role: "FINANCE",
      password: PASSWORD,
    });
    expect(dup.status).toBe(409);
    expect(await dup.json()).toEqual({ error: "EMAIL_ALREADY_EXISTS" });
    const short = await createUser({
      email: "short@test.local",
      role: "OPERATOR",
      password: "x".repeat(11),
    });
    expect(short.status).toBe(400);
  });

  it("every admin route is 403 for OPERATOR and 401 without a session", async () => {
    const id = ctx.financeId;
    const calls = (cookie: string) => [
      ctx.client.admin.users.$get(undefined, as(cookie)),
      ctx.client.admin.users.$post(
        { json: { email: "x@test.local", role: "OPERATOR", password: PASSWORD } },
        as(cookie),
      ),
      ctx.client.admin.users[":id"].password.$post(
        { param: { id }, json: { password: PASSWORD } },
        as(cookie),
      ),
      ctx.client.admin.users[":id"].disable.$post({ param: { id } }, as(cookie)),
      ctx.client.admin.departments.$get(undefined, as(cookie)),
      ctx.client.admin.departments.$post(
        { json: { name: "X", approverEmail: "x@test.local" } },
        as(cookie),
      ),
      ctx.client.admin.departments[":id"].$put(
        {
          param: { id },
          json: {
            name: "X",
            approverEmail: "x@test.local",
            expected: { name: "X", approverEmail: "x@test.local", backupApproverEmail: null },
          },
        },
        as(cookie),
      ),
      ctx.client.admin.departments[":id"].archive.$post({ param: { id } }, as(cookie)),
    ];
    expect((await Promise.all(calls(ctx.operatorCookie))).map((r) => r.status)).toEqual(
      Array(8).fill(403),
    );
    expect((await Promise.all(calls(""))).map((r) => r.status)).toEqual(Array(8).fill(401));
    expect(await activeFinance()).toBeGreaterThanOrEqual(1);
  });
});

describe("AC8.2 — disabling drops sessions at once and refuses new logins", () => {
  it("both open cookies answer 401, no session row survives, and login is refused", async () => {
    const u = await newUser("OPERATOR");
    const c1 = cookieOf(await login(u));
    const c2 = cookieOf(await login(u));
    expect((await me(c1)).status).toBe(200);

    const res = await disable(u.id);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ endedOwnSession: false, user: { id: u.id } });
    expect((await me(c1)).status).toBe(401);
    expect((await me(c2)).status).toBe(401);
    expect(await ctx.conn.db.select().from(sessions).where(eq(sessions.userId, u.id))).toHaveLength(
      0,
    );

    const again = await login(u);
    expect(again.status).toBe(401);
    expect(await again.json()).toEqual({ error: "INVALID_CREDENTIALS" });
    expect(again.headers.get("set-cookie")).toBeNull();

    const twice = await disable(u.id);
    expect(twice.status).toBe(409);
    expect(await twice.json()).toEqual({ error: "USER_DISABLED" });
  });

  it("the middleware refuses a disabled user even if a session row is left behind", async () => {
    const u = await newUser("OPERATOR");
    const cookie = cookieOf(await login(u));
    await ctx.conn.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, u.id));
    expect((await me(cookie)).status).toBe(401);
  });

  it("an unknown user id is 404", async () => {
    const res = await disable("00000000-0000-4000-8000-000000000000");
    expect(res.status).toBe(404);
  });
});
