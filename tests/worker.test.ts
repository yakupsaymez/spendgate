import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { reservations } from "../src/db/schema";
import { CapturingEmailSender, type EmailSenderPort } from "../src/server/email";
import { createWorker } from "../src/server/worker";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite, TEST_ORIGIN } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

const T = new Date("2020-01-01T09:00:00Z");
const at = (hours: number) => new Date(T.getTime() + hours * 3_600_000);
const LIMIT = 1_000_000;

afterEach(() => s.setNow(null));

async function reservedAtT(netMinor: number, period: string) {
  await s.setEnvelope(LIMIT, period);
  const doc = await s.uploadOk(output(netInvoice(netMinor, `${period}-15`)));
  s.setNow(T);
  await s.submitOk(doc.id);
  s.setNow(null);
  const [res] = await h.conn.db
    .select()
    .from(reservations)
    .where(eq(reservations.documentId, doc.id));
  return { id: doc.id, envelopeId: res?.envelopeId as string };
}

const workerAt = (now: Date, sender: EmailSenderPort = new CapturingEmailSender()) =>
  createWorker({ db: h.conn.db, sender, appOrigin: TEST_ORIGIN, now: () => now });

/** Holds the envelope row `FOR UPDATE` in another connection until `release()` is called. */
async function holdEnvelope(envelopeId: string) {
  const other = createDb();
  let release!: () => void;
  const held = new Promise<void>((r) => {
    release = r;
  });
  let locked!: () => void;
  const isLocked = new Promise<void>((r) => {
    locked = r;
  });
  const tx = other.db.transaction(async (t) => {
    await t.execute(sql`SELECT id FROM budget_envelopes WHERE id = ${envelopeId} FOR UPDATE`);
    locked();
    await held;
  });
  await isLocked;
  return async () => {
    release();
    await tx;
    await other.close();
  };
}

const withinMs = <T>(p: Promise<T>, ms: number) =>
  Promise.race([
    p,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`blocked > ${ms}ms`)), ms)),
  ]);

describe("background worker (AC11.1, R5, R6)", () => {
  it("AC11.1 a due RESERVED document expires on its own and the budget is refunded", async () => {
    const { id } = await reservedAtT(250_000, "2029-01");
    expect(await s.availableIn("2029-01")).toBe(LIMIT - 250_000);

    const report = await workerAt(at(72)).tick();
    expect(report?.expired).toContain(id);
    expect(report?.errors).toEqual([]);
    expect((await s.detail(id)).status).toBe("EXPIRED");
    expect(await s.availableIn("2029-01")).toBe(LIMIT);

    // Idempotent: a second round finds nothing to do.
    expect((await workerAt(at(73)).tick())?.expired).not.toContain(id);
  });

  it("R6 skips (never waits for) a row whose envelope is locked elsewhere; the next tick expires it", async () => {
    const { id, envelopeId } = await reservedAtT(100_000, "2029-02");
    const release = await holdEnvelope(envelopeId);
    try {
      const report = await withinMs(workerAt(at(72)).tick(), 2_000);
      expect(report?.expired).not.toContain(id);
      expect((await s.detail(id)).status).toBe("RESERVED");
    } finally {
      await release();
    }
    expect((await workerAt(at(72)).tick())?.expired).toContain(id);
    expect((await s.detail(id)).status).toBe("EXPIRED");
  });

  it("R5 a tick that is still running is not re-entered", async () => {
    let unblock!: () => void;
    const gate = new Promise<void>((r) => {
      unblock = r;
    });
    const slow: EmailSenderPort = {
      send: async () => {
        await gate;
        return { ok: true };
      },
    };
    const doc = await s.uploadOk(output(netInvoice(10_000, "2029-03-15")));
    await s.setEnvelope(LIMIT, "2029-03");
    await s.submitOk(doc.id);

    const worker = workerAt(new Date(), slow);
    const first = worker.tick();
    // Let the first tick reach the (blocked) send.
    await new Promise((r) => setTimeout(r, 200));
    expect(await worker.tick()).toBeNull();
    unblock();
    expect((await first)?.delivery?.sent).toBeGreaterThanOrEqual(1);
  });

  it("R5 failing steps are caught and reported one by one; the tick still resolves", async () => {
    const dead = createDb();
    await dead.close();
    const worker = createWorker({
      db: dead.db,
      sender: new CapturingEmailSender(),
      appOrigin: TEST_ORIGIN,
      now: () => new Date(),
    });
    const report = await worker.tick();
    expect(report?.errors).toEqual(["expire", "deliver", "purge"]);
    // The guard was released: the next round runs again instead of returning null.
    expect(await worker.tick()).not.toBeNull();
  });

  it("AC22.6 counts consecutive failed rounds and resets on a clean one (ADR-0015 §5)", async () => {
    const dead = createDb();
    await dead.close();
    const deps = { db: dead.db, sender: new CapturingEmailSender(), appOrigin: TEST_ORIGIN };
    const worker = createWorker(deps);
    expect(worker.failedTours()).toBe(0);
    await worker.tick();
    await worker.tick();
    expect(worker.failedTours()).toBe(2);
    // The worker reads `deps.db` on every round: the database comes back.
    deps.db = h.conn.db;
    await worker.tick();
    expect(worker.failedTours()).toBe(0);
  });

  it("a port that breaks its no-throw contract only fails its own message", async () => {
    const doc = await s.uploadOk(output(netInvoice(10_000, "2029-04-15")));
    await s.setEnvelope(LIMIT, "2029-04");
    await s.submitOk(doc.id);
    const broken: EmailSenderPort = {
      send: () => Promise.reject(new Error("transport exploded")),
    };
    const report = await workerAt(new Date(), broken).tick();
    expect(report?.errors).toEqual([]);
    expect(report?.delivery?.failed).toBeGreaterThanOrEqual(1);
  });
});
