import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEvents, departments, ledgerEntries } from "../src/db/schema";
import { RESEND_LIMIT } from "../src/domain/approval-resend";
import { RESEND_RULE } from "../src/domain/rate-limit";
import { CapturingEmailSender } from "../src/server/email";
import { deliverOutbox } from "../src/server/outbox-store";
import { approvers, BACKUP_EMAIL, PRIMARY_EMAIL } from "./approvers";
import { setupDocumentsSuite, TEST_ORIGIN } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const a = approvers(s);
const RAW_LINK = /\/approve\/[A-Za-z0-9_-]{43}/;
const APPROVAL_TTL_MS = 72 * 3_600_000;

beforeEach(() => a.setBackup(BACKUP_EMAIL));
afterEach(async () => {
  s.setNow(null);
  await h.conn.db
    .update(departments)
    .set({ approverEmail: PRIMARY_EMAIL, backupApproverEmail: null, archivedAt: null })
    .where(eq(departments.id, h.departmentId));
});

const ledgerOf = (documentId: string) =>
  h.conn.db.select().from(ledgerEntries).where(eq(ledgerEntries.documentId, documentId));
const auditOf = (documentId: string) =>
  h.conn.db.select().from(auditEvents).where(eq(auditEvents.documentId, documentId));

describe("Slice 18 — resend one recipient's approval link (AC18.2, ADR-0011)", () => {
  it("AC18.2 old token 410, new token works, new outbox row, deadline unchanged, other role untouched", async () => {
    const r = await a.reserved(2000);
    const before = await a.tokensOf(r.id);
    const { token, link } = await a.resendOk(r.id, "PRIMARY");
    expect(link).toMatchObject({ role: "PRIMARY", recipient: PRIMARY_EMAIL });

    expect((await a.approval().$get({ param: { token: r.tokens.PRIMARY as string } })).status).toBe(
      410,
    );
    expect((await a.approval().$get({ param: { token } })).status).toBe(200);
    expect((await a.approval().$get({ param: { token: r.tokens.BACKUP as string } })).status).toBe(
      200,
    );

    const after = await a.tokensOf(r.id);
    expect(after).toHaveLength(3);
    expect(new Set(after.map((t) => t.expiresAt.getTime()))).toEqual(
      new Set(before.map((t) => t.expiresAt.getTime())),
    );
    const outbox = await a.outboxOf(r.id);
    expect(outbox).toHaveLength(3);
    expect(outbox.filter((o) => o.recipient === PRIMARY_EMAIL)).toHaveLength(2);
  });

  it(`AC18.2 at most ${RESEND_LIMIT} resends per reservation and role → 409 RESEND_LIMIT_REACHED`, async () => {
    const r = await a.reserved(2001);
    for (let i = 0; i < RESEND_LIMIT; i += 1) await a.resendOk(r.id, "BACKUP");
    const res = await a.resend(r.id, "BACKUP");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "RESEND_LIMIT_REACHED" });
    // The other role keeps its own allowance.
    await a.resendOk(r.id, "PRIMARY");
  });

  it("AC18.2 / A3 past the deadline → 409 RESERVATION_EXPIRED, document EXPIRED, no new token", async () => {
    s.setNow(new Date(Date.now() - APPROVAL_TTL_MS - 60_000));
    const r = await a.reserved(2002);
    s.setNow(null);
    const count = (await a.tokensOf(r.id)).length;
    const res = await a.resend(r.id, "PRIMARY");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "RESERVATION_EXPIRED" });
    expect((await s.detail(r.id)).status).toBe("EXPIRED");
    expect(await a.tokensOf(r.id)).toHaveLength(count);
  });

  it("ADR-0011 §3 backup removed after SUBMIT → 409 RECIPIENT_UNAVAILABLE; the old backup link still works", async () => {
    const r = await a.reserved(2003);
    await a.setBackup(null);
    const res = await a.resend(r.id, "BACKUP");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "RECIPIENT_UNAVAILABLE" });
    expect((await a.approval().$get({ param: { token: r.tokens.BACKUP as string } })).status).toBe(
      200,
    );
  });

  it("ADR-0011 §3 a role without a link on this reservation → 409 RECIPIENT_UNAVAILABLE", async () => {
    await a.setBackup(null);
    const r = await a.reserved(2004);
    await a.setBackup(BACKUP_EMAIL);
    const res = await a.resend(r.id, "BACKUP");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "RECIPIENT_UNAVAILABLE" });
  });

  it("ADR-0011 §3 the approver's address changed → the new link goes to the new address", async () => {
    const r = await a.reserved(2005);
    await h.conn.db
      .update(departments)
      .set({ approverEmail: "new-approver@test.local" })
      .where(eq(departments.id, h.departmentId));
    const { link } = await a.resendOk(r.id, "PRIMARY");
    expect(link.recipient).toBe("new-approver@test.local");
    const tokens = await a.tokensOf(r.id);
    expect(
      tokens.find((t) => t.consumedAt === null && t.approverRole === "PRIMARY")?.approverEmail,
    ).toBe("new-approver@test.local");
  });

  it("ADR-0011 §3 an archived department still renews (200)", async () => {
    const r = await a.reserved(2006);
    await h.conn.db
      .update(departments)
      .set({ archivedAt: new Date() })
      .where(eq(departments.id, h.departmentId));
    await a.resendOk(r.id, "PRIMARY");
  });

  it("AC18.2 only OPERATOR; FINANCE 403; not RESERVED → 409; unknown → 404", async () => {
    const r = await a.reserved(2007);
    expect((await a.resend(r.id, "PRIMARY", h.financeCookie)).status).toBe(403);
    await a.approval().approve.$post({ param: { token: r.tokens.PRIMARY as string } });
    const posted = await a.resend(r.id, "PRIMARY");
    expect(posted.status).toBe(409);
    expect(await posted.json()).toEqual({ error: "INVALID_TRANSITION" });
    expect((await a.resend("00000000-0000-4000-8000-000000000000", "PRIMARY")).status).toBe(404);
  });

  it(`AC18.2 rate limit: ${RESEND_RULE.limit} resends per IP and minute, then 429; approvals count apart`, async () => {
    const same = { cookie: h.operatorCookie, "x-forwarded-for": "10.99.0.1" };
    const unknown = "00000000-0000-4000-8000-000000000000";
    const send = () =>
      h.client.documents[":id"].resend.$post(
        { param: { id: unknown }, json: { role: "PRIMARY" } },
        { headers: same },
      );
    for (let i = 0; i < RESEND_RULE.limit; i += 1) expect((await send()).status).toBe(404);
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    const click = await s
      .approval()
      .$get({ param: { token: "x".repeat(43) } }, { headers: { "x-forwarded-for": "10.99.0.1" } });
    expect(click.status).not.toBe(429);
  });

  it("ADR-0011 §5 audit: actor, role, address, time; never the token or the link", async () => {
    const r = await a.reserved(2008);
    const { token } = await a.resendOk(r.id, "BACKUP");
    const row = (await auditOf(r.id)).find((e) => e.event === "APPROVAL_RESENT");
    expect(row?.actorId).toBe(h.operatorId);
    expect(row?.after).toMatchObject({ role: "BACKUP", recipient: BACKUP_EMAIL });
    expect(typeof (row?.after as { at?: unknown } | undefined)?.at).toBe("string");
    const all = JSON.stringify(await auditOf(r.id));
    expect(all).not.toMatch(RAW_LINK);
    expect(all).not.toContain(token);
    expect(all).not.toContain(r.tokens.BACKUP as string);
  });
});

describe("AC18.3 the new raw link is shown once, in the response that issued it", () => {
  it("no read endpoint returns it; the outbox body loses it once sent", async () => {
    const r = await a.reserved(2010);
    const { token } = await a.resendOk(r.id, "PRIMARY");

    const desk = await h.client.desk.$get({}, { headers: { cookie: h.operatorCookie } });
    const detail = await h.client.documents[":id"].$get(
      { param: { id: r.id } },
      { headers: { cookie: h.operatorCookie } },
    );
    for (const text of [JSON.stringify(await desk.json()), JSON.stringify(await detail.json())]) {
      expect(text).not.toContain(token);
      expect(text).not.toMatch(RAW_LINK);
    }

    // The worker takes 20 rows a turn; earlier tests left more than that due.
    for (;;) {
      const turn = await deliverOutbox(
        h.conn.db,
        new CapturingEmailSender(),
        TEST_ORIGIN,
        new Date(),
      );
      if (turn.sent + turn.failed + turn.closed === 0) break;
    }
    for (const row of await a.outboxOf(r.id)) expect(row.body).not.toMatch(RAW_LINK);
  });
});

describe("ADR-0011 resend ∥ APPROVE on the same role's old link", () => {
  it("20 rounds → {APPROVE 200, resend 409} or {resend 200, APPROVE 410}; ledger ≤ 1", async () => {
    for (let round = 0; round < 20; round += 1) {
      const r = await a.reserved(2020);
      const [approve, resend] = await Promise.all([
        a.approval().approve.$post({ param: { token: r.tokens.PRIMARY as string } }),
        a.resend(r.id, "PRIMARY"),
      ]);
      const pair = [approve.status, resend.status];
      expect([
        [200, 409],
        [410, 200],
      ]).toContainEqual(pair);
      expect(await ledgerOf(r.id)).toHaveLength(approve.status === 200 ? 1 : 0);
      if (resend.status === 409) {
        expect(await resend.json()).toEqual({ error: "INVALID_TRANSITION" });
      }
    }
  });
});
