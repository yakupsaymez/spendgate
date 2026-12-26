import { describe, expect, it } from "vitest";
import { CURRENCY } from "../src/contracts/budget";
import { CLOSED_STATUSES, DESK_LIMIT, type DeskRow, deskRowSchema } from "../src/contracts/desk";
import { auditEvents, documents } from "../src/db/schema";
import { arithmeticChecks } from "../src/domain/document";
import { expireDueReservations } from "../src/server/sla-store";
import { invoice, line, netInvoice, twoLineInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

const desk = (cookie: string | null = h.operatorCookie) =>
  h.client.desk.$get({}, cookie ? { headers: { cookie } } : {});

async function rows(): Promise<DeskRow[]> {
  const res = await desk();
  expect(res.status).toBe(200);
  return deskRowSchema.array().parse(await res.json());
}

const isClosed = (r: DeskRow) => CLOSED_STATUSES.some((status) => status === r.status);

const rowOf = async (id: string) => {
  const row = (await rows()).find((r) => r.id === id);
  if (!row) throw new Error(`desk row ${id} missing`);
  return row;
};

describe("GET /desk (Slice 7 read model)", () => {
  it("names the first failing check with difference and tolerance, matching the domain report", async () => {
    const doc = await s.uploadOk(output(twoLineInvoice(5_002)));
    const row = await rowOf(doc.id);
    expect(row.status).toBe("QUARANTINED");
    expect(row.failingCheck).toEqual({
      kind: "lineVat",
      line: 1,
      read: 5_002,
      computed: 5_000,
      difference: 2,
      tolerance: 1,
    });

    const detail = await s.detail(doc.id);
    const res = await h.client.documents[":id"].$get(
      { param: { id: doc.id } },
      { headers: { cookie: h.operatorCookie } },
    );
    const body = (await res.json()) as { computedLines: { netMinor: number; vatMinor: number }[] };
    if (!detail.fields) throw new Error("fields expected");
    const report = arithmeticChecks({ ...detail.fields, currency: CURRENCY }, body.computedLines);
    expect(row.checkCount).toBe(report.length);
    expect(row.failingCount).toBe(report.filter((c) => !c.ok).length);
    expect(row.precheck).toBeNull();
  });

  it("shows invoice number, tax id, department name and the calendar month of the invoice date", async () => {
    const end = await s.uploadOk(output(netInvoice(10_000, "2026-11-30")));
    const start = await s.uploadOk(output(netInvoice(10_000, "2026-12-01")));
    const a = await rowOf(end.id);
    const b = await rowOf(start.id);
    expect(a.period).toBe("2026-11");
    expect(b.period).toBe("2026-12");
    expect(a.departmentName).toBe("Operations");
    expect(a.supplierTaxId).toBe("1234567890");
    expect(a.invoiceNo).toMatch(/^FIX/);
    expect(a.netMinor).toBe(10_000);
  });

  it("leaves extraction fields null for a PARSE_FAILED document", async () => {
    const doc = await s.uploadOk({ kind: "fail", reason: "TIMEOUT" });
    const row = await rowOf(doc.id);
    expect(row.quarantineReason).toBe("PARSE_FAILED");
    expect(row.invoiceNo).toBeNull();
    expect(row.period).toBeNull();
    expect(row.netMinor).toBeNull();
    expect(row.failingCheck).toBeNull();
    expect(row.checkCount).toBe(0);
  });

  it("points a duplicate at the live holder of its key, read from the database", async () => {
    const original = invoice([line()], {
      netMinor: 100_000,
      vatMinor: 20_000,
      grossMinor: 120_000,
    });
    const held = await s.uploadOk(output(original));
    const variant = `${original.invoiceNo.toLowerCase().replace("-", " - ")}`;
    const dup = await s.uploadOk(output({ ...original, invoiceNo: variant }));
    expect(dup.quarantineReason).toBe("DUPLICATE_CONFLICT");
    expect((await rowOf(dup.id)).duplicateOf).toEqual({ id: held.id, invoiceDate: "2026-11-15" });

    expect((await s.discard(held.id)).status).toBe(200);
    expect((await rowOf(dup.id)).duplicateOf).toBeNull();
  });

  it("AC26.2 the last QUARANTINED event is the one written last, not the one with the latest time", async () => {
    const original = netInvoice(10_000, "2026-11-20");
    const held = await s.uploadOk(output(original));
    const dup = await s.uploadOk(output(original));
    // created_at is when the transaction began, so a later event can carry an earlier time.
    const event = { documentId: dup.id, event: "QUARANTINED" as const };
    await h.conn.db.insert(auditEvents).values([
      { ...event, after: { duplicateKey: "FILE" }, createdAt: new Date(Date.now() + 60_000) },
      { ...event, after: { duplicateKey: "D1" }, createdAt: new Date("2020-01-01T00:00:00Z") },
    ]);
    expect((await rowOf(dup.id)).registeredDocument).toMatchObject({ id: held.id, key: "D1" });
  });

  it("AC10.4 previews a closed period as PERIOD_CLOSED, never as covered", async () => {
    await s.setEnvelope(1_000_000, "2034-02");
    const doc = await s.uploadOk(output(netInvoice(10_000, "2034-02-10")));
    expect((await rowOf(doc.id)).precheck?.kind).toBe("OK");
    const envs = await (
      await h.client.envelopes.$get({}, { headers: { cookie: h.financeCookie } })
    ).json();
    const env = envs.find((e) => e.period === "2034-02" && e.departmentId === h.departmentId);
    // A5: only an ended month closes, so the close request runs after 2034-02.
    s.setNow(new Date("2034-03-15T09:00:00Z"));
    const closed = await h.client.envelopes[":id"].close.$post(
      { param: { id: env?.id as string } },
      { headers: { cookie: h.financeCookie } },
    );
    s.setNow(null);
    expect(closed.status).toBe(200);
    expect((await rowOf(doc.id)).precheck).toMatchObject({
      kind: "PERIOD_CLOSED",
      availableMinor: 1_000_000,
      shortMinor: null,
    });
  });

  it("previews the budget for EXTRACTED documents: no envelope, short, enough", async () => {
    const none = await s.uploadOk(output(netInvoice(50_000, "2026-03-10")));
    expect((await rowOf(none.id)).precheck?.kind).toBe("NO_ENVELOPE");

    await s.setEnvelope(40_000, "2026-03");
    const short = (await rowOf(none.id)).precheck;
    expect(short).toMatchObject({ kind: "SHORT", availableMinor: 40_000, shortMinor: 10_000 });

    await s.setEnvelope(60_000, "2026-03");
    expect((await rowOf(none.id)).precheck).toEqual({
      kind: "OK",
      limitMinor: 60_000,
      reservedMinor: 0,
      ledgerMinor: 0,
      availableMinor: 60_000,
      shortMinor: null,
    });
  });

  it("gives RESERVED documents their deadline and no preview; EXPIRED documents get a preview again", async () => {
    await s.setEnvelope(1_000_000, "2026-04");
    const doc = await s.uploadOk(output(netInvoice(70_000, "2026-04-10")));
    const T = new Date("2020-01-01T09:00:00Z");
    s.setNow(T);
    await s.submitOk(doc.id);
    s.setNow(null);
    const reserved = await rowOf(doc.id);
    expect(reserved.status).toBe("RESERVED");
    expect(reserved.expiresAt).toBe("2020-01-04T09:00:00.000Z");
    expect(reserved.precheck).toBeNull();

    await expireDueReservations(h.conn.db, new Date("2020-01-04T09:00:00Z"));
    const expired = await rowOf(doc.id);
    expect(expired.status).toBe("EXPIRED");
    expect(expired.expiresAt).toBeNull();
    expect(expired.precheck).toMatchObject({ kind: "OK", availableMinor: 1_000_000 });
  });

  it("requires a session, serves both roles and never carries an e-mail address", async () => {
    expect((await desk(null)).status).toBe(401);
    expect((await desk(h.financeCookie)).status).toBe(200);
    const res = await desk();
    expect(await res.text()).not.toContain("@");
  });

  // ADR-0024 §4: the limit is for closed documents only; AC26.3 (tests/desk-read-fields.test.ts)
  // measures what it must not cut.
  it(`lists at most ${DESK_LIMIT} closed documents from before this month, newest first`, async () => {
    const open = (await rows()).filter((r) => !isClosed(r));
    const values = Array.from({ length: DESK_LIMIT + 1 }, (_, i) => ({
      status: "DISCARDED" as const,
      departmentId: h.departmentId,
      uploadedBy: h.operatorId,
      fileName: `bulk-${i}.pdf`,
      source: "LLM" as const,
      createdAt: new Date(Date.UTC(2019, 0, 1, 0, 0, i)),
    }));
    await h.conn.db.insert(documents).values(values);
    const all = await rows();
    // This suite's own closed document is newer than the bulk, so it is one of the 200.
    expect(all.filter(isClosed)).toHaveLength(DESK_LIMIT);
    expect(all.filter((r) => !isClosed(r))).toHaveLength(open.length);
    expect(all.some((r) => r.fileName === "bulk-0.pdf")).toBe(false);
    const times = all.map((r) => r.createdAt);
    expect([...times].sort().reverse()).toEqual(times);
  });
});
