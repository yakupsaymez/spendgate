import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { outboxMessages } from "../src/db/schema";
import { OUTBOX_MAX_ATTEMPTS } from "../src/domain/outbox";
import { CapturingEmailSender, type EmailMessage, type EmailSenderPort } from "../src/server/email";
import { deliverOutbox } from "../src/server/outbox-store";
import { createWorker } from "../src/server/worker";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite, TEST_ORIGIN } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

const RAW_TOKEN = /\/approve\/[A-Za-z0-9_-]{43}/;
const LIMIT = 10_000_000;
let period = 0;

afterEach(() => s.setNow(null));

/** Submits a fresh invoice into its own month (at the pinned clock, if any). */
async function submitted(at: Date | null = null) {
  period += 1;
  const month = `2030-${String(period).padStart(2, "0")}`;
  await s.setEnvelope(LIMIT, month);
  const doc = await s.uploadOk(output(netInvoice(10_000, `${month}-10`)));
  s.setNow(at);
  const token = await s.submitOk(doc.id);
  s.setNow(null);
  return { id: doc.id, token };
}

const rowOf = async (documentId: string) => {
  const [row] = await h.conn.db
    .select()
    .from(outboxMessages)
    .where(eq(outboxMessages.documentId, documentId));
  if (!row) throw new Error("no outbox row");
  return row;
};

const deliver = (sender: EmailSenderPort, now = new Date()) =>
  deliverOutbox(h.conn.db, sender, TEST_ORIGIN, now);

/** Records messages, but only answers once `open()` is called, so two workers overlap. */
function gatedSender() {
  const sent: EmailMessage[] = [];
  let open!: () => void;
  const gate = new Promise<void>((r) => {
    open = r;
  });
  const sender: EmailSenderPort = {
    send: async (m) => {
      sent.push(m);
      await gate;
      return { ok: true };
    },
  };
  return { sent, sender, open };
}

describe("outbox worker (AC11.2, R3, R4)", () => {
  it("R3 SUBMIT links the outbox row to its approval token", async () => {
    const { id } = await submitted();
    const row = await rowOf(id);
    expect(row.approvalTokenId).not.toBeNull();
    expect(row).toMatchObject({ sentAt: null, attemptCount: 0, lastError: null });
    // Drain so later tests only see their own rows.
    await deliver(new CapturingEmailSender());
  });

  it("AC11.2 two parallel workers send the approval email exactly once (SKIP LOCKED + lease)", async () => {
    const { id, token } = await submitted();
    const { sent, sender, open } = gatedSender();
    const first = deliver(sender);
    const second = deliver(sender);
    await new Promise((r) => setTimeout(r, 200));
    open();
    await Promise.all([first, second]);

    const row = await rowOf(id);
    expect(sent).toHaveLength(1);
    expect(row.sentAt).not.toBeNull();
    expect(row.attemptCount).toBe(1);
    expect(sent[0]?.messageId).toBe(`<${row.id}@spendgate>`);
    expect(sent[0]?.to).toBe(row.recipient);
    // AC27.11: the subject is added at send time, so a row queued before the rename carries it too.
    expect(sent[0]?.subject).toBe("Savak: onay bekleyen fatura");
    expect(sent[0]?.text).toContain(`${TEST_ORIGIN}/approve/${token}`);
    // R4: once sent, the raw link no longer sits in the database.
    expect(row.body).not.toMatch(RAW_TOKEN);
    expect(row.body).not.toContain(token);

    // A later round does not send it again.
    const again = new CapturingEmailSender();
    await deliver(again);
    expect(again.sent).toHaveLength(0);
  });

  it("a failed send keeps the link, records the error and backs off; MAX attempts closes it", async () => {
    const { id } = await submitted();
    const failing: EmailSenderPort = { send: async () => ({ ok: false, error: "SMTP down" }) };
    let now = new Date();
    await deliver(failing, now);
    let row = await rowOf(id);
    expect(row).toMatchObject({ sentAt: null, attemptCount: 1, lastError: "SMTP down" });
    expect(row.nextAttemptAt?.getTime()).toBeGreaterThan(now.getTime());
    expect(row.body).toMatch(RAW_TOKEN);

    // Not due yet: nothing happens.
    await deliver(failing, now);
    expect((await rowOf(id)).attemptCount).toBe(1);

    for (let attempt = 2; attempt <= OUTBOX_MAX_ATTEMPTS; attempt += 1) {
      now = (await rowOf(id)).nextAttemptAt as Date;
      await deliver(failing, now);
    }
    row = await rowOf(id);
    expect(row).toMatchObject({
      sentAt: null,
      attemptCount: OUTBOX_MAX_ATTEMPTS,
      nextAttemptAt: null,
    });
    expect(row.body).not.toMatch(RAW_TOKEN);
    const late = new CapturingEmailSender();
    await deliver(late, new Date(now.getTime() + 3_600_000));
    expect(late.sent).toHaveLength(0);
  });

  it("R3 a consumed token closes the row unsent (TOKEN_INACTIVE) and redacts it", async () => {
    const { id, token } = await submitted();
    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
    const sender = new CapturingEmailSender();
    await deliver(sender);
    const row = await rowOf(id);
    expect(sender.sent).toHaveLength(0);
    expect(row).toMatchObject({ sentAt: null, lastError: "TOKEN_INACTIVE", nextAttemptAt: null });
    expect(row.body).not.toContain(token);
  });

  it("R3 an expired token closes the row unsent (TOKEN_INACTIVE)", async () => {
    const { id, token } = await submitted(new Date("2020-01-01T09:00:00Z"));
    // The row is due at once: its default next_attempt_at is the insert time.
    const sender = new CapturingEmailSender();
    await deliver(sender);
    const row = await rowOf(id);
    expect(sender.sent).toHaveLength(0);
    expect(row.lastError).toBe("TOKEN_INACTIVE");
    expect(row.body).not.toContain(token);
  });

  it("a fresh SUBMIT row is due at once (DEFAULT now()) and goes out on the first worker tick", async () => {
    const { id, token } = await submitted();
    const fresh = await rowOf(id);
    expect(fresh.nextAttemptAt).not.toBeNull();
    const sender = new CapturingEmailSender();
    const worker = createWorker({ db: h.conn.db, sender, appOrigin: TEST_ORIGIN });
    const report = await worker.tick();
    expect(report?.delivery?.sent).toBe(1);
    expect(sender.sent.map((m) => m.messageId)).toEqual([`<${fresh.id}@spendgate>`]);
    expect(sender.sent[0]?.text).toContain(`${TEST_ORIGIN}/approve/${token}`);
    expect((await rowOf(id)).sentAt).not.toBeNull();
  });

  it("the DB refuses an open row that is never scheduled (no next_attempt_at, not sent, no error)", async () => {
    const { id } = await submitted();
    const row = await rowOf(id);
    let code: string | undefined;
    try {
      await h.conn.db.execute(sql`INSERT INTO outbox_messages
        (kind, document_id, approval_token_id, recipient, body, next_attempt_at)
        VALUES ('APPROVAL_LINK', ${id}, ${row.approvalTokenId}, 'a@test.local', 'x', NULL)`);
    } catch (err) {
      for (let e: unknown = err; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
        const c = (e as { code?: unknown }).code;
        if (typeof c === "string") code = c;
      }
    }
    expect(code).toBe("23514");
    await deliver(new CapturingEmailSender());
  });

  it("R4 after processing, no outbox body holds a raw token", async () => {
    await submitted();
    await deliver(new CapturingEmailSender());
    const rows = await h.conn.db.execute<{ body: string }>(sql`SELECT body FROM outbox_messages`);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.body).not.toMatch(RAW_TOKEN);
  });
});
