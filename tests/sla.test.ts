import { asc, eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { ledgerEntries, reservations } from "../src/db/schema";
import { expireDueReservations } from "../src/server/sla-store";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

// T is pinned in the past so a sweep at T + 72h can never reach reservations made at real time.
const T = new Date("2020-01-01T09:00:00Z");
const at = (hours: number, seconds = 0) =>
  new Date(T.getTime() + hours * 3_600_000 + seconds * 1000);
const LIMIT = 1_000_000;

afterEach(() => s.setNow(null));

/** Submits a fresh invoice at T into its own month; returns document id, invoice and raw token. */
async function reservedAtT(netMinor: number, period: string) {
  await s.setEnvelope(LIMIT, period);
  const invoice = netInvoice(netMinor, `${period}-15`);
  const doc = await s.uploadOk(output(invoice));
  s.setNow(T);
  const token = await s.submitOk(doc.id);
  return { id: doc.id, invoice, token };
}

async function postedAtT(netMinor: number, period: string) {
  const r = await reservedAtT(netMinor, period);
  s.setNow(at(1));
  expect((await s.approval().approve.$post({ param: { token: r.token } })).status).toBe(200);
  return r;
}

const sweep = (now: Date) => expireDueReservations(h.conn.db, now);
const ledgerOf = (documentId: string) =>
  h.conn.db
    .select()
    .from(ledgerEntries)
    .where(eq(ledgerEntries.documentId, documentId))
    .orderBy(asc(ledgerEntries.createdAt));
const reservationsOf = (documentId: string) =>
  h.conn.db.select().from(reservations).where(eq(reservations.documentId, documentId));
const events = async (id: string) => (await s.detail(id)).audit.map((a) => a.event);

describe("SLA expiry (rows 14–15, A3, A4)", () => {
  it("AC5.1 the sweep at T + 72h expires the reservation and refunds available", async () => {
    const { id } = await reservedAtT(300_000, "2028-01");
    expect(await s.availableIn("2028-01")).toBe(700_000);

    expect(await sweep(at(71, 3599))).not.toContain(id);
    expect(await sweep(at(72))).toContain(id);
    expect((await s.detail(id)).status).toBe("EXPIRED");
    const [res] = await reservationsOf(id);
    expect(res?.releaseReason).toBe("EXPIRED");
    expect(await s.availableIn("2028-01")).toBe(LIMIT);
    expect(await ledgerOf(id)).toHaveLength(0);
    expect(await events(id)).toEqual(["EXTRACTED", "SUBMITTED", "EXPIRED"]);
  });

  it("AC5.2 APPROVE at T + 72h + 1s before any sweep → 410, EXPIRED in the same transaction", async () => {
    const { id, token } = await reservedAtT(200_000, "2028-02");
    s.setNow(at(72, 1));
    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(410);
    expect((await s.detail(id)).status).toBe("EXPIRED");
    expect(await ledgerOf(id)).toHaveLength(0);
    expect(await s.availableIn("2028-02")).toBe(LIMIT);
  });

  it("AC5.2 opening the link (GET) or REJECT after expiry also expires and refunds", async () => {
    const viewed = await reservedAtT(100_000, "2028-03");
    const rejected = await reservedAtT(150_000, "2028-03");
    expect(await s.availableIn("2028-03")).toBe(750_000);
    s.setNow(at(72, 1));

    expect((await s.approval().$get({ param: { token: viewed.token } })).status).toBe(410);
    expect((await s.detail(viewed.id)).status).toBe("EXPIRED");
    expect((await s.approval().reject.$post({ param: { token: rejected.token } })).status).toBe(
      410,
    );
    expect((await s.detail(rejected.id)).status).toBe("EXPIRED");
    expect(await s.availableIn("2028-03")).toBe(LIMIT);
  });

  it("AC5.2 a link decided in time stays decided when reopened after 72 hours", async () => {
    const posted = await postedAtT(100_000, "2028-04");
    const rejected = await reservedAtT(50_000, "2028-04");
    s.setNow(at(2));
    expect((await s.approval().reject.$post({ param: { token: rejected.token } })).status).toBe(
      200,
    );
    s.setNow(at(73));

    for (const { token } of [posted, rejected]) {
      expect((await s.approval().$get({ param: { token } })).status).toBe(410);
      expect((await s.approval().approve.$post({ param: { token } })).status).toBe(410);
    }
    expect(await sweep(at(73))).toEqual([]);
    expect((await s.detail(posted.id)).status).toBe("POSTED");
    expect((await s.detail(rejected.id)).status).toBe("REJECTED");
    expect((await reservationsOf(posted.id))[0]?.releaseReason).toBe("APPROVED");
    expect((await reservationsOf(rejected.id))[0]?.releaseReason).toBe("REJECTED");
    expect(await ledgerOf(posted.id)).toHaveLength(1);
    expect(await s.availableIn("2028-04")).toBe(900_000);
  });

  it("AC5.3 APPROVE at T + 71h 59m → POSTED", async () => {
    const { id, token } = await reservedAtT(80_000, "2028-05");
    s.setNow(at(71, 59 * 60));
    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
    expect((await s.detail(id)).status).toBe("POSTED");
    expect(await ledgerOf(id)).toHaveLength(1);
  });

  it("AC5.4 EXPIRED resubmits with a new token; the old token stays 410 and changes nothing", async () => {
    const { id, token: oldToken } = await reservedAtT(400_000, "2028-06");
    expect(await sweep(at(72))).toContain(id);

    s.setNow(at(80));
    const newToken = await s.submitOk(id);
    expect(newToken).not.toBe(oldToken);
    expect((await s.detail(id)).status).toBe("RESERVED");
    expect(await s.availableIn("2028-06")).toBe(600_000);

    expect((await s.approval().approve.$post({ param: { token: oldToken } })).status).toBe(410);
    expect((await s.detail(id)).status).toBe("RESERVED");
    expect((await s.approval().approve.$post({ param: { token: newToken } })).status).toBe(200);
    expect((await s.detail(id)).status).toBe("POSTED");
    expect(await reservationsOf(id)).toHaveLength(2);
    expect(await s.availableIn("2028-06")).toBe(600_000);
  });

  it("row 16 / D2: EXPIRED holds the duplicate key until the operator discards it", async () => {
    const { id, invoice } = await reservedAtT(70_000, "2028-07");
    expect(await sweep(at(72))).toContain(id);

    const dup = await s.uploadOk(output({ ...invoice }));
    expect(dup).toMatchObject({ status: "QUARANTINED", quarantineReason: "DUPLICATE_CONFLICT" });
    expect((await s.discard(id)).status).toBe(200);
    expect((await s.detail(id)).status).toBe("DISCARDED");
    expect((await s.uploadOk(output({ ...invoice }))).status).toBe("EXTRACTED");
  });

  it("AC5.7 a second sweep over the same document changes nothing", async () => {
    const { id } = await reservedAtT(60_000, "2028-08");
    expect(await sweep(at(100))).toContain(id);
    expect(await sweep(at(100))).toEqual([]);
    expect(await reservationsOf(id)).toHaveLength(1);
    expect((await events(id)).filter((e) => e === "EXPIRED")).toHaveLength(1);
    expect(await s.availableIn("2028-08")).toBe(LIMIT);
  });
});

describe("REVERSE (row 17, L2–L4)", () => {
  it("AC5.5 FINANCE reverses a POSTED document into its original month's envelope", async () => {
    const { id, invoice } = await postedAtT(250_000, "2028-09");
    expect(await s.availableIn("2028-09")).toBe(750_000);

    const res = await s.reverse(id, "Hatalı tedarikçi faturası");
    expect(res.status).toBe(200);
    expect((await s.detail(id)).status).toBe("REVERSED");
    const [posting, reversal] = await ledgerOf(id);
    expect(reversal).toMatchObject({
      kind: "REVERSAL",
      amountMinor: -250_000,
      envelopeId: posting?.envelopeId,
      reversesEntryId: posting?.id,
      reason: "Hatalı tedarikçi faturası",
    });
    expect(reversal?.actorId).not.toBeNull();
    expect(await s.availableIn("2028-09")).toBe(LIMIT);
    expect((await events(id)).at(-1)).toBe("REVERSED");
    expect((await s.uploadOk(output({ ...invoice }))).status).toBe("EXTRACTED");
  });

  it("AC5.6 OPERATOR → 403, blank reason → 422, second reversal → 409", async () => {
    const { id } = await postedAtT(30_000, "2028-10");
    expect((await s.reverse(id, "Gerekçe", h.operatorCookie)).status).toBe(403);
    expect((await s.reverse(id, "")).status).toBe(422);
    expect((await s.reverse(id, "   ")).status).toBe(422);
    expect((await s.detail(id)).status).toBe("POSTED");

    expect((await s.reverse(id, "Gerekçe")).status).toBe(200);
    expect((await s.reverse(id, "Gerekçe")).status).toBe(409);
    expect(await ledgerOf(id)).toHaveLength(2);
    expect((await s.reverse(crypto.randomUUID(), "Gerekçe")).status).toBe(404);
  });

  it("concurrent double REVERSE → exactly one reversal", async () => {
    const { id } = await postedAtT(40_000, "2028-11");
    const results = await Promise.all([s.reverse(id, "A"), s.reverse(id, "B")]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await ledgerOf(id)).filter((e) => e.kind === "REVERSAL")).toHaveLength(1);
    expect(await s.availableIn("2028-11")).toBe(LIMIT);
  });

  it("L3 the database rejects a second reversal of the same entry", async () => {
    const { id } = await postedAtT(20_000, "2028-12");
    await s.reverse(id, "İlk ters kayıt");
    const [posting] = await ledgerOf(id);
    await expect(
      h.conn.db.execute(sql`INSERT INTO ledger_entries
        (envelope_id, document_id, amount_minor, kind, reverses_entry_id)
        VALUES (${posting?.envelopeId}, ${id}, ${-20_000}, 'REVERSAL', ${posting?.id})`),
    ).rejects.toMatchObject({ cause: { code: "23505" } });
  });
});
