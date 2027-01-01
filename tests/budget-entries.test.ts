import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ApproverRole } from "../src/contracts/budget";
import { auditEvents, budgetEnvelopes, documents, ledgerEntries } from "../src/db/schema";
import { approvers, BACKUP_EMAIL } from "./approvers";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const a = approvers(s);
const PERIOD = "2034-03";
/** A period whose one approval was recorded before the approver's role was (before Slice 18). */
const OLD_PERIOD = "2034-04";
const SUPPLIER = "Toros Güvenlik A.Ş.";

async function page(q: Record<string, string>) {
  const res = await h.client.budget.entries.$get(
    { query: q },
    { headers: { cookie: h.financeCookie } },
  );
  expect(res.status).toBe(200);
  const body = await res.json();
  if (!("rows" in body)) throw new Error("expected a ledger page");
  return body;
}

/** Uploads, submits and approves one invoice through the link of `role`. */
async function posted(netMinor: number, role: ApproverRole = "PRIMARY", period = PERIOD) {
  const doc = await s.uploadOk(output(netInvoice(netMinor, `${period}-05`)));
  const res = await s.submit(doc.id);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { links: { role: ApproverRole; approvalLink: string }[] };
  const link = body.links.find((l) => l.role === role)?.approvalLink as string;
  const approved = await a.approval().approve.$post({ param: { token: a.tokenOf(link) } });
  expect(approved.status).toBe(200);
  return doc.id;
}

const filter = () => ({ period: PERIOD, departmentId: h.departmentId });
/** Nine entries, oldest first: six postings, then three reversals. */
const ids: string[] = [];

beforeAll(async () => {
  await a.setBackup(BACKUP_EMAIL);
  expect((await s.setEnvelope(10_000_000, PERIOD)).status).toBe(200);
  ids.push(await posted(100_000, "PRIMARY"), await posted(200_000, "BACKUP"));
  for (const net of [300_000, 400_000, 500_000, 600_000]) ids.push(await posted(net));
  for (const i of [0, 2, 4]) {
    expect((await s.reverse(ids[i] as string, "wrong supplier")).status).toBe(200);
  }
  // The name is stored from an e-Fatura only; one document gets one directly.
  await h.conn.db
    .update(documents)
    .set({ supplierName: SUPPLIER })
    .where(eq(documents.id, ids[1] as string));
});
afterAll(() => a.setBackup(null));

describe("AC34.2 the ledger answer names the approver's role and the stored supplier", () => {
  it("POSTING rows carry PRIMARY or BACKUP, REVERSAL rows null, and no address leaves", async () => {
    const body = await page(filter());
    const postingOf = (id: string | undefined) =>
      body.rows.find((r) => r.documentId === id && r.kind === "POSTING");

    expect(postingOf(ids[0])).toMatchObject({
      approverRole: "PRIMARY",
      supplierName: null,
      invoiceDate: `${PERIOD}-05`,
      reversed: true,
      actorRole: null,
    });
    expect(postingOf(ids[1])).toMatchObject({
      approverRole: "BACKUP",
      supplierName: SUPPLIER,
      reversed: false,
    });
    const reversals = body.rows.filter((r) => r.kind === "REVERSAL");
    expect(reversals).toHaveLength(3);
    for (const r of reversals) {
      expect(r).toMatchObject({ approverRole: null, actorRole: "FINANCE", reversed: false });
    }
    expect(JSON.stringify(body)).not.toContain("@");
  });

  it("an approval recorded without a role answers null", async () => {
    await s.setEnvelope(10_000_000, OLD_PERIOD);
    const doc = await s.uploadOk(output(netInvoice(100_000, `${OLD_PERIOD}-05`)));
    const [env] = await h.conn.db
      .select()
      .from(budgetEnvelopes)
      .where(eq(budgetEnvelopes.period, OLD_PERIOD));
    await h.conn.db.insert(ledgerEntries).values({
      envelopeId: env?.id as string,
      documentId: doc.id,
      amountMinor: 100_000,
      kind: "POSTING",
    });
    await h.conn.db
      .insert(auditEvents)
      .values({ documentId: doc.id, event: "APPROVED", after: { status: "POSTED" } });
    const body = await page({ period: OLD_PERIOD });
    expect(body.rows.map((r) => r.approverRole)).toEqual([null]);
  });
});

describe("AC34.3 newest first, with a running total from the server", () => {
  it("stays consistent across pages of four, the page boundaries included", async () => {
    const pages = [];
    for (const n of [1, 2, 3]) {
      pages.push(await page({ ...filter(), page: String(n), pageSize: "4" }));
    }
    const rows = pages.flatMap((p) => p.rows);
    expect(rows).toHaveLength(9);
    expect(rows.map((r) => r.amountMinor)).toEqual([
      -500_000, -300_000, -100_000, 600_000, 500_000, 400_000, 300_000, 200_000, 100_000,
    ]);
    const times = rows.map((r) => r.createdAt);
    expect(times).toEqual([...times].sort().reverse());

    expect(rows[0]?.runningMinor).toBe(pages[0]?.totalMinor);
    expect(pages[0]?.totalMinor).toBe(1_200_000);
    for (const [i, row] of rows.entries()) {
      const older = rows[i + 1]?.runningMinor ?? 0;
      expect((row.runningMinor as number) - older).toBe(row.amountMinor);
    }
  });

  it("has no running total when only one kind is listed", async () => {
    for (const kind of ["POSTING", "REVERSAL"]) {
      const body = await page({ ...filter(), kind });
      expect(body.rows.length).toBeGreaterThan(0);
      expect(body.rows.every((r) => r.runningMinor === null)).toBe(true);
    }
  });
});
