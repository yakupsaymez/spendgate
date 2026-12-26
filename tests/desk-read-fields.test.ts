// Slice 26: the fields and the window of GET /desk that the Savak pages read (AC26.1, AC26.3,
// ADR-0024 §4, ADR-0026). Closing times come from the reservation, the ledger or the audit trail.
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLOSED_STATUSES, DESK_LIMIT, type DeskRow, deskRowSchema } from "../src/contracts/desk";
import type { DocumentStatus } from "../src/contracts/documents";
import {
  auditEvents,
  budgetEnvelopes,
  documents,
  ledgerEntries,
  reservations,
} from "../src/db/schema";
import { expireDueReservations } from "../src/server/sla-store";
import { approvers, BACKUP_EMAIL } from "./approvers";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const a = approvers(s);

const OLD = new Date("2019-01-01T00:00:00Z");
let envelopeId = "";

async function rows(): Promise<DeskRow[]> {
  const res = await h.client.desk.$get({}, { headers: { cookie: h.operatorCookie } });
  expect(res.status).toBe(200);
  return deskRowSchema.array().parse(await res.json());
}
async function rowOf(id: string): Promise<DeskRow> {
  const row = (await rows()).find((r) => r.id === id);
  if (!row) throw new Error(`desk row ${id} missing`);
  return row;
}

let seq = 0;
/** A complete document row of any status, written past the routes (no event, no reservation). */
const rawDocument = (status: DocumentStatus, createdAt: Date, label: string) => {
  seq += 1;
  return {
    status,
    quarantineReason: status === "QUARANTINED" ? ("ARITHMETIC_MISMATCH" as const) : null,
    departmentId: h.departmentId,
    uploadedBy: h.operatorId,
    fileName: `${label}-${seq}.pdf`,
    source: "LLM" as const,
    supplierTaxId: "1234567890",
    invoiceNo: `RAW${seq}`,
    invoiceNoNormalized: `RAW${seq}`,
    invoiceDate: "2026-11-15",
    currency: "TRY",
    documentDiscountMinor: 0,
    netMinor: 100,
    vatMinor: 0,
    grossMinor: 100,
    withheldVatMinor: 0,
    payableMinor: 100,
    createdAt,
  };
};
const insertRaw = async (values: ReturnType<typeof rawDocument>[]) =>
  (await h.conn.db.insert(documents).values(values).returning({ id: documents.id })).map(
    (r) => r.id,
  );

const discardedAt = (ids: string[], at: Date) =>
  h.conn.db.insert(auditEvents).values(
    ids.map((documentId) => ({
      documentId,
      event: "DISCARDED" as const,
      after: { status: "DISCARDED" },
      createdAt: at,
    })),
  );
const decidedAt = (documentId: string, at: Date, releaseReason: "APPROVED" | "REJECTED") =>
  h.conn.db.insert(reservations).values({
    documentId,
    envelopeId,
    amountMinor: 100,
    submittedAt: OLD,
    releasedAt: at,
    releaseReason,
  });
async function reversedAt(documentId: string, at: Date) {
  await decidedAt(documentId, OLD, "APPROVED");
  const base = { envelopeId, documentId };
  const [posting] = await h.conn.db
    .insert(ledgerEntries)
    .values({ ...base, amountMinor: 100, kind: "POSTING", createdAt: OLD })
    .returning({ id: ledgerEntries.id });
  await h.conn.db.insert(ledgerEntries).values({
    ...base,
    amountMinor: -100,
    kind: "REVERSAL",
    reversesEntryId: posting?.id,
    reason: "boundary",
    createdAt: at,
  });
}

/** One old document of `status` whose closing time is exactly `at`. */
async function closedAt(status: (typeof CLOSED_STATUSES)[number], at: Date, label: string) {
  const [id] = await insertRaw([rawDocument(status, OLD, label)]);
  if (!id) throw new Error("no document");
  if (status === "DISCARDED") await discardedAt([id], at);
  else if (status === "REVERSED") await reversedAt(id, at);
  else await decidedAt(id, at, status === "POSTED" ? "APPROVED" : "REJECTED");
  return id;
}

beforeAll(async () => {
  await a.setBackup(BACKUP_EMAIL);
  await s.setEnvelope(1_000_000, "2031-01");
  const [env] = await h.conn.db
    .select({ id: budgetEnvelopes.id })
    .from(budgetEnvelopes)
    .where(
      and(eq(budgetEnvelopes.period, "2031-01"), eq(budgetEnvelopes.departmentId, h.departmentId)),
    );
  envelopeId = env?.id as string;
  // A full window of newer documents that closed long ago: an older row is listed only by rule.
  const june = new Date("2026-06-10T09:00:00Z");
  const ids = await insertRaw(
    Array.from({ length: DESK_LIMIT }, () => rawDocument("DISCARDED", june, "filler")),
  );
  await discardedAt(ids, june);
});
afterAll(() => a.setBackup(null));

describe("AC26.1 a closed document says when and how it closed", () => {
  const soon = () => new Date(Date.now() + 60_000);

  it("APPROVED: closing and decision time are the decision, with the deciding role", async () => {
    const r = await a.reserved(2071);
    expect((await rowOf(r.id)).closing).toBeNull();
    const at = soon();
    s.setNow(at);
    await a.approval().approve.$post({ param: { token: r.tokens.PRIMARY as string } });
    s.setNow(null);
    expect((await rowOf(r.id)).closing).toEqual({
      closedAt: at.toISOString(),
      decidedAt: at.toISOString(),
      decidedByRole: "PRIMARY",
      reversalReason: null,
    });
  });

  it("REJECTED by the backup names the backup", async () => {
    const r = await a.reserved(2072);
    const at = soon();
    s.setNow(at);
    await a.approval().reject.$post({ param: { token: r.tokens.BACKUP as string } });
    s.setNow(null);
    expect((await rowOf(r.id)).closing).toEqual({
      closedAt: at.toISOString(),
      decidedAt: at.toISOString(),
      decidedByRole: "BACKUP",
      reversalReason: null,
    });
  });

  it("REVERSED closes at the reversal; the decision time stays the approval's", async () => {
    const r = await a.reserved(2073);
    const at = soon();
    s.setNow(at);
    await a.approval().approve.$post({ param: { token: r.tokens.PRIMARY as string } });
    s.setNow(null);
    expect((await s.reverse(r.id, "Yanlış dönem")).status).toBe(200);
    const [reversal] = await h.conn.db
      .select()
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.documentId, r.id), eq(ledgerEntries.kind, "REVERSAL")));
    const { closing } = await rowOf(r.id);
    expect(closing).toEqual({
      closedAt: reversal?.createdAt.toISOString(),
      decidedAt: at.toISOString(),
      decidedByRole: "PRIMARY",
      reversalReason: "Yanlış dönem",
    });
    expect(closing?.closedAt).not.toBe(closing?.decidedAt);
  });

  it("DISCARDED closes at the discard and has no decision, even after an expired submission", async () => {
    await s.setEnvelope(1_000_000, "2075-01");
    const doc = await s.uploadOk(output(netInvoice(10_000, "2075-01-15")));
    s.setNow(new Date("2020-01-01T09:00:00Z"));
    await s.submitOk(doc.id);
    s.setNow(null);
    await expireDueReservations(h.conn.db, new Date());
    const expired = await rowOf(doc.id);
    expect(expired).toMatchObject({ status: "EXPIRED", closing: null });

    expect((await s.discard(doc.id)).status).toBe(200);
    const [event] = await h.conn.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.documentId, doc.id), eq(auditEvents.event, "DISCARDED")));
    expect((await rowOf(doc.id)).closing).toEqual({
      closedAt: event?.createdAt.toISOString(),
      decidedAt: null,
      decidedByRole: null,
      reversalReason: null,
    });
  });

  it("an old decision without a role reads as null; a closing with no source keeps the desk up", async () => {
    const at = new Date();
    const old = await closedAt("POSTED", at, "no-role");
    await h.conn.db
      .insert(auditEvents)
      .values({ documentId: old, event: "APPROVED", after: { status: "POSTED" } });
    expect((await rowOf(old)).closing).toEqual({
      closedAt: at.toISOString(),
      decidedAt: at.toISOString(),
      decidedByRole: null,
      reversalReason: null,
    });
    const [bare] = await insertRaw([rawDocument("DISCARDED", new Date(), "no-source")]);
    expect((await rowOf(bare as string)).closing).toEqual({
      closedAt: null,
      decidedAt: null,
      decidedByRole: null,
      reversalReason: null,
    });
  });
});

describe("AC26.3 open work is never cut; this month's closed documents are complete", () => {
  afterAll(() => s.setNow(null));

  it("only decided, reversed and discarded documents are closed", () => {
    expect([...CLOSED_STATUSES].sort()).toEqual(["DISCARDED", "POSTED", "REJECTED", "REVERSED"]);
  });

  it(`lists more than ${DESK_LIMIT} old open documents and more than ${DESK_LIMIT} closed this month`, async () => {
    const open = ["UPLOADED", "EXTRACTED", "QUARANTINED", "RESERVED", "EXPIRED"] as const;
    const openIds = await insertRaw(
      Array.from({ length: DESK_LIMIT + 1 }, (_, i) =>
        rawDocument(open[i % open.length] as DocumentStatus, OLD, "open"),
      ),
    );
    const closedIds = await insertRaw(
      Array.from({ length: DESK_LIMIT + 1 }, () => rawDocument("DISCARDED", OLD, "month")),
    );
    await discardedAt(closedIds, new Date("2027-01-05T09:00:00Z"));

    s.setNow(new Date("2027-01-20T09:00:00Z"));
    const listed = await rows();
    const ids = new Set(listed.map((r) => r.id));
    expect(openIds.filter((id) => !ids.has(id))).toEqual([]);
    expect(closedIds.filter((id) => !ids.has(id))).toEqual([]);
    expect(ids.size).toBe(listed.length);
    // Newest first still holds across the three sources.
    const times = listed.map((r) => Date.parse(r.createdAt));
    expect(times).toEqual([...times].sort((p, q) => q - p));
  });

  // Both starts are Europe/Istanbul midnights (UTC+3), so a UTC month would put them wrong.
  it.each([
    ["the month", "2027-01-20T09:00:00Z", "2026-12-31T21:00:00Z"],
    ["the week, when it began last month", "2027-01-02T09:00:00Z", "2026-12-27T21:00:00Z"],
  ])("the window starts with %s (ADR-0026 §2)", async (_name, now, start) => {
    const from = new Date(start);
    const before = new Date(from.getTime() - 1000);
    const inside: string[] = [];
    const outside: string[] = [];
    for (const status of CLOSED_STATUSES) {
      inside.push(await closedAt(status, from, "inside"));
      outside.push(await closedAt(status, before, "outside"));
    }
    s.setNow(new Date(now));
    const ids = new Set((await rows()).map((r) => r.id));
    expect(inside.filter((id) => !ids.has(id))).toEqual([]);
    expect(outside.filter((id) => ids.has(id))).toEqual([]);
  });
});
