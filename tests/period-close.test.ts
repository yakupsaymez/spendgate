import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { budgetEnvelopes, ledgerEntries } from "../src/db/schema";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const LIMIT = 1_000_000;
// A5: every 2032 period below has ended by this request-time clock.
const AFTER_2032 = new Date("2033-01-15T09:00:00Z");
beforeEach(() => s.setNow(AFTER_2032));
afterEach(() => s.setNow(null));

async function envelopeOf(period: string) {
  const res = await h.client.envelopes.$get({}, { headers: { cookie: h.financeCookie } });
  const rows = await res.json();
  const env = rows.find((r) => r.departmentId === h.departmentId && r.period === period);
  if (!env) throw new Error(`no envelope for ${period}`);
  return env;
}

const close = (envelopeId: string, cookie = h.financeCookie) =>
  h.client.envelopes[":id"].close.$post({ param: { id: envelopeId } }, { headers: { cookie } });

async function extractedIn(period: string, netMinor = 100_000) {
  const invoice = netInvoice(netMinor, `${period}-10`);
  const doc = await s.uploadOk(output(invoice));
  expect(doc.status).toBe("EXTRACTED");
  return { id: doc.id, invoice };
}

async function postedIn(period: string, netMinor = 100_000) {
  const r = await extractedIn(period, netMinor);
  const token = await s.submitOk(r.id);
  expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
  return r;
}

describe("AC10.3 closing a period", () => {
  it("an open reservation refuses the close (409 OPEN_RESERVATIONS_EXIST)", async () => {
    await s.setEnvelope(LIMIT, "2032-01");
    const { id } = await extractedIn("2032-01");
    await s.submitOk(id);
    const env = await envelopeOf("2032-01");
    const res = await close(env.id);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "OPEN_RESERVATIONS_EXIST" });
    expect((await envelopeOf("2032-01")).closedAt).toBeNull();
  });

  it("FINANCE closes a settled period once; OPERATOR gets 403; a second close is 409", async () => {
    await s.setEnvelope(LIMIT, "2032-02");
    await postedIn("2032-02");
    const env = await envelopeOf("2032-02");
    expect((await close(env.id, h.operatorCookie)).status).toBe(403);
    expect((await close(env.id)).status).toBe(200);
    const closed = await envelopeOf("2032-02");
    expect(closed.closedAt).not.toBeNull();
    const [row] = await h.conn.db
      .select()
      .from(budgetEnvelopes)
      .where(eq(budgetEnvelopes.id, env.id));
    expect(row?.closedBy).not.toBeNull();
    const again = await close(env.id);
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "PERIOD_CLOSED" });
  });

  it("an unknown envelope is 404", async () => {
    expect((await close("00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });

  it("concurrent SUBMIT and close serialize on the envelope lock: exactly one wins", async () => {
    await s.setEnvelope(LIMIT, "2032-03");
    const { id } = await extractedIn("2032-03");
    const env = await envelopeOf("2032-03");
    const [submitted, closed] = await Promise.all([s.submit(id), close(env.id)]);
    const pair = [submitted.status, closed.status];
    const bodies = [
      submitted.status === 200 ? null : await submitted.json(),
      closed.status === 200 ? null : await closed.json(),
    ];
    if (submitted.status === 200) {
      expect(pair).toEqual([200, 409]);
      expect(bodies[1]).toEqual({ error: "OPEN_RESERVATIONS_EXIST" });
    } else {
      expect(pair).toEqual([409, 200]);
      expect(bodies[0]).toEqual({ error: "PERIOD_CLOSED" });
    }
  });
});

describe("AC10.4 a closed period", () => {
  it("refuses SUBMIT (document stays EXTRACTED) and limit changes with 409 PERIOD_CLOSED", async () => {
    await s.setEnvelope(LIMIT, "2032-04");
    const env = await envelopeOf("2032-04");
    expect((await close(env.id)).status).toBe(200);
    const { id } = await extractedIn("2032-04");
    const res = await s.submit(id);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "PERIOD_CLOSED" });
    expect((await s.detail(id)).status).toBe("EXTRACTED");
    const limit = await s.setEnvelope(LIMIT + 1, "2032-04");
    expect(limit.status).toBe(409);
    expect(await limit.json()).toEqual({ error: "PERIOD_CLOSED" });
    expect((await envelopeOf("2032-04")).limitMinor).toBe(LIMIT);
  });

  it("still takes a full FINANCE REVERSE into the closed envelope; the re-upload cannot be submitted", async () => {
    await s.setEnvelope(LIMIT, "2032-05");
    const { id, invoice } = await postedIn("2032-05", 250_000);
    const env = await envelopeOf("2032-05");
    expect((await close(env.id)).status).toBe(200);
    const closedAt = (await envelopeOf("2032-05")).closedAt;

    expect((await s.reverse(id, "wrong supplier")).status).toBe(200);
    const entries = await h.conn.db
      .select()
      .from(ledgerEntries)
      .where(eq(ledgerEntries.documentId, id));
    expect(entries.map((e) => [e.kind, e.amountMinor, e.envelopeId])).toEqual(
      expect.arrayContaining([
        ["POSTING", 250_000, env.id],
        ["REVERSAL", -250_000, env.id],
      ]),
    );
    const after = await envelopeOf("2032-05");
    expect(after.closedAt).toBe(closedAt);
    expect(after.availableMinor).toBe(LIMIT);
    expect((await s.reverse(id, "again")).status).toBe(409);

    // REVERSED frees the duplicate key: the same invoice is EXTRACTED again but cannot be submitted.
    const again = await s.uploadOk(output({ ...invoice }));
    expect(again.status).toBe("EXTRACTED");
    const res = await s.submit(again.id);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "PERIOD_CLOSED" });
    expect((await s.detail(again.id)).status).toBe("EXTRACTED");
  });
});

describe("A5 only an ended month closes (Europe/Istanbul)", () => {
  // 2032-07-31 23:30 Istanbul (UTC+3) is still July.
  const lastJulyMinute = new Date("2032-07-31T20:30:00Z");

  async function closeAt(period: string, at: Date) {
    await s.setEnvelope(LIMIT, period);
    const env = await envelopeOf(period);
    s.setNow(at);
    return { env, res: await close(env.id) };
  }

  it("the current month is 409 PERIOD_NOT_ENDED and stays open", async () => {
    const { res } = await closeAt("2032-07", lastJulyMinute);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "PERIOD_NOT_ENDED" });
    expect((await envelopeOf("2032-07")).closedAt).toBeNull();
  });

  it("a future month is 409 PERIOD_NOT_ENDED", async () => {
    const { res } = await closeAt("2032-09", lastJulyMinute);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "PERIOD_NOT_ENDED" });
  });

  it("the same month closes with 200 right after Istanbul midnight, not before", async () => {
    const { env, res } = await closeAt("2032-10", new Date("2032-10-31T20:59:00Z"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "PERIOD_NOT_ENDED" });
    s.setNow(new Date("2032-10-31T21:00:00Z"));
    expect((await close(env.id)).status).toBe(200);
    expect((await envelopeOf("2032-10")).closedAt).not.toBeNull();
  });
});
