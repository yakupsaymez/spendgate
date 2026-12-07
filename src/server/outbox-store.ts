import { and, asc, eq, isNotNull, isNull, lte } from "drizzle-orm";
import type { Db } from "../db/client";
import { approvalTokens, outboxMessages } from "../db/schema";
import {
  absoluteApprovalText,
  afterFailure,
  messageIdOf,
  OUTBOX_LEASE_MS,
  OUTBOX_TOKEN_INACTIVE,
  redactApprovalLink,
} from "../domain/outbox";
import type { EmailSenderPort, SendResult } from "./email";

export type DeliveryReport = { sent: number; failed: number; closed: number };

type Lease = { id: string; recipient: string; body: string; attemptCount: number };

const SUBJECT = "SpendGate: onay bekleyen fatura";
const BATCH = 20;

/**
 * TX1 (ADR-0005): claims due rows with `FOR UPDATE SKIP LOCKED`, so parallel workers never pick
 * the same row. A row whose token is no longer live closes unsent and loses its raw link (R3, R4);
 * every other row is leased (`attempt_count + 1`, `next_attempt_at = now + lease`) and committed
 * before any SMTP call.
 */
function claimDue(db: Db, now: Date): Promise<{ leases: Lease[]; closed: number }> {
  return db.transaction(async (tx) => {
    const due = await tx
      .select({
        id: outboxMessages.id,
        recipient: outboxMessages.recipient,
        body: outboxMessages.body,
        attemptCount: outboxMessages.attemptCount,
        consumedAt: approvalTokens.consumedAt,
        expiresAt: approvalTokens.expiresAt,
      })
      .from(outboxMessages)
      .leftJoin(approvalTokens, eq(approvalTokens.id, outboxMessages.approvalTokenId))
      .where(
        and(
          isNull(outboxMessages.sentAt),
          isNotNull(outboxMessages.nextAttemptAt),
          lte(outboxMessages.nextAttemptAt, now),
        ),
      )
      .orderBy(asc(outboxMessages.nextAttemptAt))
      .limit(BATCH)
      .for("update", { of: outboxMessages, skipLocked: true });

    const leases: Lease[] = [];
    let closed = 0;
    for (const row of due) {
      const live = row.expiresAt !== null && row.consumedAt === null && now < row.expiresAt;
      if (!live) {
        await tx
          .update(outboxMessages)
          .set({
            lastError: OUTBOX_TOKEN_INACTIVE,
            nextAttemptAt: null,
            body: redactApprovalLink(row.body),
          })
          .where(eq(outboxMessages.id, row.id));
        closed += 1;
        continue;
      }
      const attemptCount = row.attemptCount + 1;
      await tx
        .update(outboxMessages)
        .set({ attemptCount, nextAttemptAt: new Date(now.getTime() + OUTBOX_LEASE_MS) })
        .where(eq(outboxMessages.id, row.id));
      leases.push({ id: row.id, recipient: row.recipient, body: row.body, attemptCount });
    }
    return { leases, closed };
  });
}

/** Outside any transaction. A port that breaks its no-throw contract fails only its own row. */
async function sendLeased(
  sender: EmailSenderPort,
  lease: Lease,
  appOrigin: string,
): Promise<SendResult> {
  try {
    return await sender.send({
      to: lease.recipient,
      subject: SUBJECT,
      text: absoluteApprovalText(lease.body, appOrigin),
      messageId: messageIdOf(lease.id),
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * TX2: records the outcome. Fenced on the attempt this worker leased, so a worker whose lease
 * already ran out never overwrites a newer attempt.
 */
async function settle(db: Db, lease: Lease, result: SendResult, now: Date): Promise<void> {
  const fence = and(
    eq(outboxMessages.id, lease.id),
    isNull(outboxMessages.sentAt),
    eq(outboxMessages.attemptCount, lease.attemptCount),
  );
  if (result.ok) {
    await db
      .update(outboxMessages)
      .set({
        sentAt: now,
        nextAttemptAt: null,
        lastError: null,
        body: redactApprovalLink(lease.body),
      })
      .where(fence);
    return;
  }
  const next = afterFailure(lease.attemptCount, now);
  await db
    .update(outboxMessages)
    .set({
      lastError: result.error.slice(0, 500),
      nextAttemptAt: next.nextAttemptAtMs === null ? null : new Date(next.nextAttemptAtMs),
      ...(next.redact ? { body: redactApprovalLink(lease.body) } : {}),
    })
    .where(fence);
}

/** AC11.2: one delivery round; at most once per lease, at least once across crashes. */
export async function deliverOutbox(
  db: Db,
  sender: EmailSenderPort,
  appOrigin: string,
  now: Date,
): Promise<DeliveryReport> {
  const { leases, closed } = await claimDue(db, now);
  const report: DeliveryReport = { sent: 0, failed: 0, closed };
  for (const lease of leases) {
    const result = await sendLeased(sender, lease, appOrigin);
    await settle(db, lease, result, now);
    if (result.ok) report.sent += 1;
    else report.failed += 1;
  }
  return report;
}
