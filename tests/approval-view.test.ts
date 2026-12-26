import { randomUUID } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  approvalTokens,
  auditEvents,
  departments,
  documents,
  reservations,
} from "../src/db/schema";
import { twoLineInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

/** Uploads a VAT-misread invoice, corrects line 2 VAT, submits it and returns id + raw token. */
async function correctedAndReserved() {
  const quarantined = await s.uploadOk(output(twoLineInvoice(5_002)));
  expect(quarantined.quarantineReason).toBe("ARITHMETIC_MISMATCH");
  const fields = quarantined.fields;
  if (!fields) throw new Error("quarantined document has no fields");
  const lines = fields.lines.map((l, i) => (i === 1 ? { ...l, vatMinor: 5_000 } : l));
  expect((await s.correct(quarantined.id, { ...fields, lines })).status).toBe(200);
  await s.setEnvelope(10_000_000, "2026-11");
  return { id: quarantined.id, token: await s.submitOk(quarantined.id) };
}

/** Like `correctedAndReserved`, with the department moved from Operations to Facilities as well. */
async function movedAndReserved() {
  const quarantined = await s.uploadOk(output(twoLineInvoice(5_002)));
  const fields = quarantined.fields;
  if (!fields) throw new Error("quarantined document has no fields");
  const lines = fields.lines.map((l, i) => (i === 1 ? { ...l, vatMinor: 5_000 } : l));
  const moved = { ...fields, departmentId: h.otherDepartmentId, lines };
  expect((await s.correct(quarantined.id, moved)).status).toBe(200);
  const envelope = await h.client.envelopes.$put(
    { json: { departmentId: h.otherDepartmentId, period: "2026-11", limitMinor: 10_000_000 } },
    { headers: { cookie: h.financeCookie } },
  );
  expect(envelope.status).toBe(200);
  return { id: quarantined.id, token: await s.submitOk(quarantined.id) };
}

/** The approver's raw answer and its department corrections. */
async function departmentCorrections(token: string) {
  const res = await s.approval().$get({ param: { token } });
  expect(res.status).toBe(200);
  const raw = await res.text();
  const view = JSON.parse(raw) as { corrections: Record<string, unknown>[] };
  const departmentRows = view.corrections.filter((c) => c.field === "departmentId");
  return { raw, all: view.corrections, departmentRows };
}

const auditCount = async (documentId: string) =>
  (
    await h.conn.db
      .select({ n: count() })
      .from(auditEvents)
      .where(eq(auditEvents.documentId, documentId))
  )[0]?.n;

describe("APPROVER view (Q1, Q2)", () => {
  it("returns the validated lines and field corrections with actor role and time, never an email", async () => {
    const { token } = await correctedAndReserved();
    const res = await s.approval().$get({ param: { token } });
    expect(res.status).toBe(200);
    const view = await res.json();
    if (!("lines" in view)) throw new Error("expected the approval view body");

    expect(view.manuallyCorrected).toBe(true);
    expect(view.lines).toEqual([
      {
        description: "Item",
        quantityMilli: 2_000,
        unitPriceMinor: 150_000,
        discountMinor: 0,
        vatRate: 20,
        withholdingTenths: 0,
        netMinor: 300_000,
        vatMinor: 60_000,
      },
      {
        description: "Item",
        quantityMilli: 1_500,
        unitPriceMinor: 33_333,
        discountMinor: 0,
        vatRate: 10,
        withholdingTenths: 0,
        netMinor: 50_000,
        vatMinor: 5_000,
      },
    ]);
    expect(view.corrections).toHaveLength(1);
    const [c] = view.corrections;
    expect(c).toMatchObject({
      field: "lines.1.vatMinor",
      before: 5_002,
      after: 5_000,
      actorRole: "OPERATOR",
    });
    expect(Number.isNaN(Date.parse(String(c?.at)))).toBe(false);

    // Internal staff identity never reaches the account-less link holder.
    const raw = JSON.stringify(view);
    expect(raw).not.toContain("@");
    expect(raw).not.toMatch(/email|actorId/i);
  });

  it("AC23D.1: a department correction shows names; neither its before nor its after id is in the raw JSON", async () => {
    const { token } = await movedAndReserved();
    const { raw, all, departmentRows } = await departmentCorrections(token);
    expect(departmentRows).toHaveLength(1);
    expect(departmentRows[0]).toMatchObject({
      before: null,
      after: null,
      department: {
        before: { name: "Operations", archived: false },
        after: { name: "Facilities", archived: false },
      },
    });
    // The other correction of the same save is unchanged.
    expect(all.find((c) => c.field === "lines.1.vatMinor")).toMatchObject({
      before: 5_002,
      after: 5_000,
      department: null,
    });
    expect(raw).not.toContain(h.departmentId);
    expect(raw).not.toContain(h.otherDepartmentId);
  });

  it("AC23D.1: archived is flagged, an unknown department is null", async () => {
    const { id, token } = await movedAndReserved();
    // No department row is ever deleted, so an unknown id can only come from the audit payload.
    const unknownId = randomUUID();
    await h.conn.db.insert(auditEvents).values({
      documentId: id,
      actorId: h.operatorId,
      event: "FIELD_CORRECTED",
      before: { field: "departmentId", value: unknownId },
      after: { field: "departmentId", value: h.otherDepartmentId },
    });
    const archive = (archivedAt: Date | null) =>
      h.conn.db.update(departments).set({ archivedAt }).where(eq(departments.id, h.departmentId));
    await archive(new Date());
    try {
      const { raw, departmentRows } = await departmentCorrections(token);
      const facilities = { name: "Facilities", archived: false };
      expect(departmentRows.map((c) => c.department)).toEqual([
        { before: { name: "Operations", archived: true }, after: facilities },
        { before: null, after: facilities },
      ]);
      expect(raw).not.toContain(unknownId);
    } finally {
      await archive(null);
    }
  });

  it("GET before the deadline has no side effects: token unconsumed, still RESERVED, no audit row", async () => {
    const { id, token } = await correctedAndReserved();
    const before = await auditCount(id);

    for (let i = 0; i < 3; i += 1) {
      expect((await s.approval().$get({ param: { token } })).status).toBe(200);
    }

    expect((await s.detail(id)).status).toBe("RESERVED");
    expect(await auditCount(id)).toBe(before);
    const [res] = await h.conn.db
      .select()
      .from(reservations)
      .where(eq(reservations.documentId, id));
    expect(res?.releasedAt).toBeNull();
    const [tok] = await h.conn.db
      .select()
      .from(approvalTokens)
      .where(eq(approvalTokens.reservationId, res?.id as string));
    expect(tok?.consumedAt).toBeNull();
  });

  it("R7 GET and HEAD leave the token, document and reservation rows byte-for-byte unchanged", async () => {
    const { id, token } = await correctedAndReserved();
    const snapshot = async () => {
      const [doc] = await h.conn.db.select().from(documents).where(eq(documents.id, id));
      const [res] = await h.conn.db
        .select()
        .from(reservations)
        .where(eq(reservations.documentId, id));
      const [tok] = await h.conn.db
        .select()
        .from(approvalTokens)
        .where(eq(approvalTokens.reservationId, res?.id as string));
      return { doc, res, tok, audit: await auditCount(id) };
    };
    const before = await snapshot();

    expect((await s.approval().$get({ param: { token } })).status).toBe(200);
    const head = await h.app.request(`/approvals/${token}`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");

    expect(await snapshot()).toEqual(before);
  });
});

describe("AC26.4 role, period and times for the approver (ADR-0026 §4)", () => {
  const SUBMITTED = new Date("2026-12-01T09:00:00Z");
  const DECIDED = new Date("2026-12-02T10:30:00Z");
  afterEach(() => s.setNow(null));

  /** A clean invoice of Operations, submitted without any correction. */
  async function plainAndReserved() {
    const doc = await s.uploadOk(output(twoLineInvoice()));
    await s.setEnvelope(10_000_000, "2026-11");
    return { id: doc.id, token: await s.submitOk(doc.id) };
  }
  const reservationOf = async (documentId: string) =>
    (await h.conn.db.select().from(reservations).where(eq(reservations.documentId, documentId)))[0];

  /** Neither department's id (old or new) nor any address reaches the link holder. */
  function expectNothingInternal(raw: string) {
    expect(raw).not.toContain(h.departmentId);
    expect(raw).not.toContain(h.otherDepartmentId);
    expect(raw).not.toContain("@");
  }

  it.each([
    ["a plain document", "approve", "POSTED", plainAndReserved],
    ["a plain document", "reject", "REJECTED", plainAndReserved],
    ["a document moved to another department", "approve", "POSTED", movedAndReserved],
    ["a document moved to another department", "reject", "REJECTED", movedAndReserved],
  ] as const)("%s, %s → %s", async (_name, decision, status, reserve) => {
    s.setNow(SUBMITTED);
    const { id, token } = await reserve();
    const [gate] = await h.conn.db
      .select({ at: auditEvents.createdAt })
      .from(auditEvents)
      .where(and(eq(auditEvents.documentId, id), eq(auditEvents.event, "EXTRACTED")));

    const opened = await s.approval().$get({ param: { token } });
    expect(opened.status).toBe(200);
    const view = await opened.text();
    expect(JSON.parse(view)).toMatchObject({
      approverRole: "PRIMARY",
      period: "2026-11",
      submittedAt: SUBMITTED.toISOString(),
      gatePassedAt: gate?.at.toISOString(),
    });
    // The decision time belongs to the decision's own answer; an open link has none to show.
    expect(JSON.parse(view)).not.toHaveProperty("decidedAt");
    expectNothingInternal(view);

    s.setNow(DECIDED);
    const decided = await s.approval()[decision].$post({ param: { token } });
    expect(decided.status).toBe(200);
    const answer = await decided.text();
    expect(JSON.parse(answer)).toEqual({ status, decidedAt: DECIDED.toISOString() });
    // The same instant the database keeps, not a second reading of the clock.
    const stored = (await reservationOf(id))?.releasedAt;
    expect(JSON.parse(answer).decidedAt).toBe(stored?.toISOString());
    expectNothingInternal(answer);
  });
});
