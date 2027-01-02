import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { budgetEnvelopes, departments, documents } from "../src/db/schema";
import { istanbulPeriod } from "../src/domain/budget";
import { expireDueReservations } from "../src/server/sla-store";
import { approvers, BACKUP_EMAIL } from "./approvers";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const a = approvers(s);
const PERIOD = "2035-03";
const CLOSED_PERIOD = "2020-05";
const SUPPLIER = "Toros Güvenlik A.Ş.";
const TCKN = "12345678950";

async function month(query: { period?: string }) {
  const res = await h.client.budget.month.$get({ query }, { headers: { cookie: h.financeCookie } });
  expect(res.status).toBe(200);
  const body = await res.json();
  if (!("departments" in body)) throw new Error("expected a budget month");
  return body;
}

const departmentOf = async (period: string, departmentId: string) =>
  (await month({ period })).departments.find((d) => d.departmentId === departmentId);

async function addDepartment(name: string) {
  const [row] = await h.conn.db
    .insert(departments)
    .values({ name, approverEmail: "someone@test.local" })
    .returning();
  return row?.id as string;
}

/** Uploads one invoice (into Operations) and moves it to `departmentId`. */
async function extracted(netMinor: number, period: string, departmentId = h.departmentId) {
  const doc = await s.uploadOk(output(netInvoice(netMinor, `${period}-05`)));
  await h.conn.db.update(documents).set({ departmentId }).where(eq(documents.id, doc.id));
  return doc.id;
}

const envelope = (departmentId: string, period: string) =>
  h.conn.db.insert(budgetEnvelopes).values({ departmentId, period, limitMinor: 1_000_000 });

const ids = { first: "", second: "", expired: "", short: "", fits: "", none: "", gone: "" };
let archived = "";
let archivedBare = "";

beforeAll(async () => {
  archived = await addDepartment("Archive With Budget");
  archivedBare = await addDepartment("Archive Without Budget");
  await envelope(h.departmentId, PERIOD);
  await envelope(h.departmentId, CLOSED_PERIOD);
  await envelope(archived, PERIOD);

  // Submitted four days ago while the whole budget was free, then left to expire.
  ids.expired = await extracted(700_000, PERIOD);
  s.setNow(new Date(Date.now() - 4 * 24 * 60 * 60 * 1000));
  await s.submitOk(ids.expired);
  s.setNow(null);
  await expireDueReservations(h.conn.db, new Date());

  // With a backup approver each reservation below has two links; the month lists it once.
  await a.setBackup(BACKUP_EMAIL);
  ids.first = await extracted(100_000, PERIOD);
  await s.submitOk(ids.first);
  ids.second = await extracted(200_000, PERIOD);
  await s.submitOk(ids.second);
  const posted = await extracted(50_000, PERIOD);
  const token = await s.submitOk(posted);
  expect((await a.approval().approve.$post({ param: { token } })).status).toBe(200);
  await h.conn.db
    .update(documents)
    .set({ supplierName: SUPPLIER, supplierTaxId: TCKN })
    .where(eq(documents.id, ids.first));

  ids.short = await extracted(900_000, PERIOD);
  ids.fits = await extracted(1_000, PERIOD);
  ids.none = await extracted(2_000, PERIOD, h.otherDepartmentId);
  ids.gone = await extracted(3_000, PERIOD, archived);
  await extracted(4_000, PERIOD, archivedBare);
  await extracted(5_000, CLOSED_PERIOD);

  const [closing] = (
    await h.conn.db.select().from(budgetEnvelopes).where(eq(budgetEnvelopes.period, CLOSED_PERIOD))
  ).map((e) => e.id);
  const closed = await h.client.envelopes[":id"].close.$post(
    { param: { id: closing as string } },
    { headers: { cookie: h.financeCookie } },
  );
  expect(closed.status).toBe(200);
  await h.conn.db
    .update(departments)
    .set({ archivedAt: new Date() })
    .where(eq(departments.name, "Archive With Budget"));
  await h.conn.db
    .update(departments)
    .set({ archivedAt: new Date() })
    .where(eq(departments.name, "Archive Without Budget"));
});

describe("AC34.1 the month lists what is waiting and what cannot be submitted", () => {
  it("counts a document once though both approvers hold a link to it", async () => {
    expect(await a.tokensOf(ids.first)).toHaveLength(2);
    const dept = await departmentOf(PERIOD, h.departmentId);
    expect(dept?.pending.filter((p) => p.documentId === ids.first)).toHaveLength(1);
    expect(dept?.pending.reduce((sum, p) => sum + p.amountMinor, 0)).toBe(300_000);
  });

  it("has the same waiting total as the desk and the envelope", async () => {
    const dept = await departmentOf(PERIOD, h.departmentId);
    const listed = dept?.pending.reduce((sum, p) => sum + p.amountMinor, 0);

    const res = await h.client.desk.$get({}, { headers: { cookie: h.operatorCookie } });
    const desk = (await res.json()) as {
      status: string;
      departmentId: string;
      period: string | null;
      netMinor: number;
    }[];
    const onDesk = desk
      .filter(
        (r) => r.status === "RESERVED" && r.departmentId === h.departmentId && r.period === PERIOD,
      )
      .reduce((sum, r) => sum + r.netMinor, 0);

    expect(listed).toBe(300_000);
    expect(onDesk).toBe(listed);
    expect(dept?.envelope).toMatchObject({
      limitMinor: 1_000_000,
      reservedMinor: listed,
      ledgerMinor: 50_000,
      availableMinor: 650_000,
      closedAt: null,
    });
  });

  it("lists the waiting documents, earliest deadline first, with no address or full TCKN", async () => {
    const body = await month({ period: PERIOD });
    const dept = body.departments.find((d) => d.departmentId === h.departmentId);
    expect(dept?.pending.map((p) => p.documentId)).toEqual([ids.first, ids.second]);
    expect(dept?.pending[0]).toMatchObject({
      supplierName: SUPPLIER,
      supplierTaxId: "123******50",
      invoiceDate: `${PERIOD}-05`,
      amountMinor: 100_000,
    });
    const first = dept?.pending[0];
    expect(Date.parse(first?.expiresAt ?? "") - Date.parse(first?.submittedAt ?? "")).toBe(
      72 * 60 * 60 * 1000,
    );
    expect(first?.invoiceNo).toEqual(expect.any(String));
    expect(first?.fileName).toEqual(expect.any(String));
    const text = JSON.stringify(body);
    expect(text).not.toContain("@");
    expect(text).not.toContain(TCKN);
  });

  it("gives each blocked document its reason, newest first; one that fits is not listed", async () => {
    const dept = await departmentOf(PERIOD, h.departmentId);
    expect(dept?.unsubmittable.map((u) => [u.documentId, u.reason, u.shortMinor])).toEqual([
      [ids.short, "SHORT", 250_000],
      [ids.expired, "SHORT", 50_000],
    ]);
    const bare = await departmentOf(PERIOD, h.otherDepartmentId);
    expect(bare).toMatchObject({ envelope: null, departmentArchived: false, pending: [] });
    expect(bare?.unsubmittable.map((u) => [u.documentId, u.reason])).toEqual([
      [ids.none, "NO_ENVELOPE"],
    ]);
  });
});

describe("AC34.4 the archive and the closing are in the answer", () => {
  it("marks an archived department that has a budget that month", async () => {
    const dept = await departmentOf(PERIOD, archived);
    expect(dept?.departmentArchived).toBe(true);
    expect(dept?.unsubmittable.map((u) => [u.documentId, u.reason])).toEqual([
      [ids.gone, "DEPARTMENT_ARCHIVED"],
    ]);
  });

  it("leaves out an archived department without a budget that month", async () => {
    expect(await departmentOf(PERIOD, archivedBare)).toBeUndefined();
    expect(await departmentOf(CLOSED_PERIOD, archived)).toBeUndefined();
  });

  it("says when a closed period was closed", async () => {
    const dept = await departmentOf(CLOSED_PERIOD, h.departmentId);
    const [env] = await h.conn.db
      .select()
      .from(budgetEnvelopes)
      .where(eq(budgetEnvelopes.period, CLOSED_PERIOD));
    expect(dept?.envelope?.closedAt).toBe(env?.closedAt?.toISOString());
    expect(dept?.unsubmittable.map((u) => u.reason)).toEqual(["PERIOD_CLOSED"]);
  });
});

describe("GET /budget/month", () => {
  it("answers the current Istanbul month when none is named", async () => {
    expect((await month({})).period).toBe(istanbulPeriod(new Date()));
  });

  it("refuses a malformed period", async () => {
    const res = await h.client.budget.month.$get(
      { query: { period: "2035-13" } },
      { headers: { cookie: h.financeCookie } },
    );
    expect(res.status).toBe(400);
  });

  it("is FINANCE's only", async () => {
    const res = await h.client.budget.month.$get(
      { query: {} },
      { headers: { cookie: h.operatorCookie } },
    );
    expect(res.status).toBe(403);
  });
});
