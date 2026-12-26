import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DeskRow } from "../src/contracts/desk";
import { DESK_LIMIT } from "../src/contracts/desk";
import { documents, outboxMessages } from "../src/db/schema";
import { OUTBOX_MAX_ATTEMPTS, OUTBOX_TOKEN_INACTIVE } from "../src/domain/outbox";
import type { EmailSenderPort } from "../src/server/email";
import { deliverOutbox } from "../src/server/outbox-store";
import { expireDueReservations } from "../src/server/sla-store";
import { approvers, BACKUP_EMAIL, PRIMARY_EMAIL } from "./approvers";
import { setupDocumentsSuite, TEST_ORIGIN } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const a = approvers(s);

beforeAll(() => a.setBackup(BACKUP_EMAIL));
afterAll(() => a.setBackup(null));

const deskRows = async (): Promise<DeskRow[]> => {
  const res = await h.client.desk.$get({}, { headers: { cookie: h.operatorCookie } });
  expect(res.status).toBe(200);
  return (await res.json()) as DeskRow[];
};
const rowOf = async (id: string) => (await deskRows()).find((r) => r.id === id);

/** A sender that fails every message after `gate` opens (immediately when not gated). */
function failing(error = "Connection timeout") {
  let open: () => void = () => {};
  const gate = new Promise<void>((r) => {
    open = r;
  });
  let gated = false;
  const sender: EmailSenderPort = {
    send: async () => {
      if (gated) await gate;
      return { ok: false, error };
    },
  };
  return {
    sender,
    hold: () => {
      gated = true;
    },
    open,
  };
}

const outboxRow = async (documentId: string, recipient: string) => {
  const rows = await a.outboxOf(documentId);
  const row = rows.find((r) => r.recipient === recipient && r.nextAttemptAt !== null) ?? rows[0];
  if (!row) throw new Error("no outbox row");
  return row;
};

/** Closes the row of `recipient` as a dead letter without the worker (the fixture route). */
const kill = (documentId: string, recipient: string, lastError: string) =>
  h.conn.db
    .update(outboxMessages)
    .set({ attemptCount: OUTBOX_MAX_ATTEMPTS, nextAttemptAt: null, lastError })
    .where(eq(outboxMessages.documentId, documentId))
    .then(async () => {
      // Only `recipient`'s row stays dead: re-open the other one.
      const rows = await a.outboxOf(documentId);
      for (const r of rows.filter((x) => x.recipient !== recipient)) {
        await h.conn.db
          .update(outboxMessages)
          .set({
            attemptCount: 0,
            nextAttemptAt: new Date(Date.now() + 3_600_000),
            lastError: null,
          })
          .where(eq(outboxMessages.id, r.id));
      }
    });

describe("AC18.1 an undelivered approval email shows on the desk", () => {
  it("worker gives up after the last attempt → recipient, role and error class on the row; the 5th attempt in flight is not flagged", async () => {
    const r = await a.reserved(2000);
    expect((await rowOf(r.id))?.deliveryFailures).toEqual([]);

    const f = failing("Greeting never received");
    let now = new Date();
    for (let attempt = 1; attempt < OUTBOX_MAX_ATTEMPTS; attempt += 1) {
      await deliverOutbox(h.conn.db, f.sender, TEST_ORIGIN, now);
      now = (await outboxRow(r.id, PRIMARY_EMAIL)).nextAttemptAt as Date;
    }
    // Fifth attempt leased and in flight: attempt_count is already 5, but it is not dead.
    f.hold();
    const inFlight = deliverOutbox(h.conn.db, f.sender, TEST_ORIGIN, now);
    await expect
      .poll(async () =>
        (await a.outboxOf(r.id)).every((o) => o.attemptCount === OUTBOX_MAX_ATTEMPTS),
      )
      .toBe(true);
    expect((await rowOf(r.id))?.deliveryFailures).toEqual([]);
    f.open();
    await inFlight;

    expect((await rowOf(r.id))?.deliveryFailures).toEqual([
      { role: "PRIMARY", recipient: PRIMARY_EMAIL, errorClass: "TIMEOUT" },
      { role: "BACKUP", recipient: BACKUP_EMAIL, errorClass: "TIMEOUT" },
    ]);
  });

  it("a resend clears the role's warning; the other role's stays", async () => {
    const r = await a.reserved(2001);
    await kill(r.id, BACKUP_EMAIL, "Can't send mail - all recipients were rejected: 550 5.1.1");
    expect((await rowOf(r.id))?.deliveryFailures).toEqual([
      { role: "BACKUP", recipient: BACKUP_EMAIL, errorClass: "RECIPIENT_REJECTED" },
    ]);
    await a.resendOk(r.id, "BACKUP");
    expect((await rowOf(r.id))?.deliveryFailures).toEqual([]);
  });

  it("ADR-0011 §3 resend targets: current addresses; a removed backup stays listed but unusable", async () => {
    const r = await a.reserved(2018);
    const link = { usable: true, hasLink: true, resendCount: 0 };
    expect((await rowOf(r.id))?.resendTargets).toEqual([
      { role: "PRIMARY", recipient: PRIMARY_EMAIL, ...link },
      { role: "BACKUP", recipient: BACKUP_EMAIL, ...link },
    ]);
    await a.setBackup(null);
    try {
      expect((await rowOf(r.id))?.resendTargets).toEqual([
        { role: "PRIMARY", recipient: PRIMARY_EMAIL, ...link },
        { role: "BACKUP", recipient: BACKUP_EMAIL, ...link, usable: false },
      ]);
    } finally {
      await a.setBackup(BACKUP_EMAIL);
    }
    await a.approval().approve.$post({ param: { token: r.tokens.PRIMARY as string } });
    expect((await rowOf(r.id))?.resendTargets).toEqual([]);
  });

  it("AC26.6 counts resends per role on the active reservation; a backup added later has no link", async () => {
    const counts = async (id: string) =>
      (await rowOf(id))?.resendTargets.map((t) => [t.role, t.resendCount, t.hasLink]);
    s.setNow(new Date("2020-01-01T09:00:00Z"));
    const r = await a.reserved(2019);
    await a.resendOk(r.id, "PRIMARY");
    await a.resendOk(r.id, "PRIMARY");
    await a.resendOk(r.id, "BACKUP");
    s.setNow(null);
    expect(await counts(r.id)).toEqual([
      ["PRIMARY", 2, true],
      ["BACKUP", 1, true],
    ]);

    // Submitted again: a new reservation starts its own count (ADR-0011 §6).
    await expireDueReservations(h.conn.db, new Date());
    await a.setBackup(null);
    try {
      await s.submitOk(r.id);
    } finally {
      await a.setBackup(BACKUP_EMAIL);
    }
    expect(await counts(r.id)).toEqual([
      ["PRIMARY", 0, true],
      ["BACKUP", 0, false],
    ]);
    expect((await rowOf(r.id))?.resendTargets[1]).toMatchObject({
      recipient: BACKUP_EMAIL,
      usable: false,
    });
  });

  it("not flagged: TOKEN_INACTIVE, a sent row, a decided document", async () => {
    const r = await a.reserved(2002);
    await kill(r.id, PRIMARY_EMAIL, OUTBOX_TOKEN_INACTIVE);
    expect((await rowOf(r.id))?.deliveryFailures).toEqual([]);

    const sent = await a.reserved(2003);
    await h.conn.db
      .update(outboxMessages)
      .set({ sentAt: new Date(), nextAttemptAt: null, attemptCount: 1 })
      .where(eq(outboxMessages.documentId, sent.id));
    expect((await rowOf(sent.id))?.deliveryFailures).toEqual([]);

    const decided = await a.reserved(2004);
    await kill(decided.id, PRIMARY_EMAIL, "connect ECONNREFUSED 127.0.0.1:25");
    expect((await rowOf(decided.id))?.deliveryFailures).toEqual([
      { role: "PRIMARY", recipient: PRIMARY_EMAIL, errorClass: "CONNECTION" },
    ]);
    await a.approval().approve.$post({ param: { token: decided.tokens.BACKUP as string } });
    expect((await rowOf(decided.id))?.deliveryFailures).toEqual([]);
  });

  it(`an old RESERVED document with a dead email stays listed past ${DESK_LIMIT} newer closed documents`, async () => {
    const r = await a.reserved(2005);
    await kill(r.id, PRIMARY_EMAIL, "Connection timeout");
    const filler = Array.from({ length: DESK_LIMIT + 1 }, (_, i) => ({
      status: "DISCARDED" as const,
      departmentId: h.departmentId,
      uploadedBy: h.operatorId,
      fileName: `filler-${i}.pdf`,
      source: "LLM" as const,
    }));
    await h.conn.db.insert(documents).values(filler);

    const rows = await deskRows();
    expect(rows.length).toBeGreaterThan(DESK_LIMIT);
    const row = rows.find((x) => x.id === r.id);
    expect(row?.deliveryFailures).toEqual([
      { role: "PRIMARY", recipient: PRIMARY_EMAIL, errorClass: "TIMEOUT" },
    ]);
    // Newest first still holds across open work and the newest closed documents (ADR-0024 §4).
    const times = rows.map((x) => Date.parse(x.createdAt));
    expect(times).toEqual([...times].sort((p, q) => q - p));
    expect(rows.filter((x) => x.fileName.startsWith("filler-"))).toHaveLength(DESK_LIMIT);
  });
});
