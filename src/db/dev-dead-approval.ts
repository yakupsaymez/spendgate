import { and, eq, inArray, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import { OUTBOX_MAX_ATTEMPTS } from "../domain/outbox";
import type { EmailSenderPort } from "../server/email";
import { deliverOutbox } from "../server/outbox-store";
import { createDb, type Db, databaseUrl } from "./client";
import { outboxMessages } from "./schema";
import { assertDemoDatabase } from "./seed-demo-set";

/** Every attempt fails like an unreachable SMTP server would; nothing leaves the machine. */
const unreachable: EmailSenderPort = {
  send: async () => ({ ok: false, error: "Connection timeout (dev:dead-approval)" }),
};

const pendingOf = (db: Db, documentId: string) =>
  db
    .select()
    .from(outboxMessages)
    .where(
      and(
        eq(outboxMessages.documentId, documentId),
        isNull(outboxMessages.sentAt),
        isNotNull(outboxMessages.nextAttemptAt),
      ),
    );

/**
 * Slice 18 live check (AC18.1): drives one RESERVED document's pending approval emails through
 * the real outbox worker code until it gives up, with a sender that always fails and a clock
 * moved to each retry time — instead of waiting 1 + 2 + 4 + 8 minutes. The race with the running
 * API's worker is closed three ways (docs/discovery/slice-18.md): the API runs with
 * `WORKER_ENABLED=false`; no other document may have a pending email (the failing sender would
 * touch it), checked before anything is written; and the rows are verified closed at the end.
 */
export async function killApprovalEmails(db: Db, documentId: string, startAt: Date) {
  const mine = await pendingOf(db, documentId);
  if (mine.length === 0) throw new Error(`document ${documentId} has no pending approval email`);
  const [others] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(outboxMessages)
    .where(
      and(
        isNull(outboxMessages.sentAt),
        isNotNull(outboxMessages.nextAttemptAt),
        notInArray(
          outboxMessages.id,
          mine.map((r) => r.id),
        ),
      ),
    );
  if ((others?.n ?? 0) > 0) {
    throw new Error(
      `refusing: ${others?.n} other pending outbox row(s) would be failed too; deliver them first`,
    );
  }

  let now = startAt;
  for (let attempt = 1; attempt <= OUTBOX_MAX_ATTEMPTS; attempt += 1) {
    await deliverOutbox(db, unreachable, "http://dev-dead-approval.invalid", now);
    const open = await pendingOf(db, documentId);
    const next = open.map((r) => r.nextAttemptAt?.getTime() ?? 0);
    if (next.length > 0) now = new Date(Math.max(now.getTime(), ...next));
  }

  const rows = await db
    .select()
    .from(outboxMessages)
    .where(
      inArray(
        outboxMessages.id,
        mine.map((r) => r.id),
      ),
    );
  const dead = rows.filter(
    (r) => r.attemptCount === OUTBOX_MAX_ATTEMPTS && r.nextAttemptAt === null && r.sentAt === null,
  );
  if (dead.length !== mine.length) {
    throw new Error(
      `expected ${mine.length} dead row(s), found ${dead.length}: was the API's worker running?`,
    );
  }
  return dead.map((r) => r.recipient);
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("dev:dead-approval never runs with NODE_ENV=production");
  }
  const documentId = process.argv[2] ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(documentId)) {
    throw new Error("usage: npm run dev:dead-approval -- <documentId of a RESERVED document>");
  }
  assertDemoDatabase(decodeURIComponent(new URL(databaseUrl()).pathname.slice(1)));
  const { db, close } = createDb();
  try {
    const [row] = await db.execute<{ name: string }>(sql`SELECT current_database() AS name`);
    assertDemoDatabase(row?.name ?? "");
    const recipients = await killApprovalEmails(db, documentId, new Date());
    console.log(`approval email(s) of ${documentId} closed undelivered: ${recipients.join(", ")}`);
    console.log("open the desk: the document shows the undelivered-email warning (AC18.1)");
  } finally {
    await close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    await main();
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  }
}
