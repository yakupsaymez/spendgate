import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { ApproverRole } from "../contracts/budget";
import type { Db } from "../db/client";
import {
  auditEvents,
  budgetEnvelopes,
  departments,
  documents,
  ledgerEntries,
  reservations,
} from "../db/schema";
import {
  approvalExpiresAt,
  availableOf,
  canSubmit,
  checkClose,
  checkLimitChange,
  checkOpen,
  checkReserve,
  periodOf,
  toSafeMinor,
} from "../domain/budget";
import { type IssuedLink, issueApprovalLink } from "./approval-link";
import { lockDepartment } from "./department-guard";
import type { Tx } from "./document-store";
import { lockDocument } from "./sla-store";

type Envelope = typeof budgetEnvelopes.$inferSelect;

/** E3/ADR-0002 §4: every balance-affecting transaction takes this row lock first. */
async function lockEnvelope(tx: Tx, departmentId: string, period: string) {
  const [row] = await tx
    .select()
    .from(budgetEnvelopes)
    .where(and(eq(budgetEnvelopes.departmentId, departmentId), eq(budgetEnvelopes.period, period)))
    .for("update");
  return row;
}

const reservedSum = sql<string>`coalesce(sum(${reservations.amountMinor}), 0)::bigint`;
const ledgerSum = sql<string>`coalesce(sum(${ledgerEntries.amountMinor}), 0)::bigint`;

/** E2 inputs; must be read while holding the envelope lock. */
async function balanceOf(tx: Tx, env: Envelope) {
  const [r] = await tx
    .select({ sum: reservedSum })
    .from(reservations)
    .where(and(eq(reservations.envelopeId, env.id), isNull(reservations.releasedAt)));
  const [l] = await tx
    .select({ sum: ledgerSum })
    .from(ledgerEntries)
    .where(eq(ledgerEntries.envelopeId, env.id));
  return {
    limitMinor: env.limitMinor,
    reservedMinor: toSafeMinor(r?.sum),
    ledgerMinor: toSafeMinor(l?.sum),
  };
}

/** Read-only overview; `available` is informational, decisions recompute it under lock. */
export async function listEnvelopes(db: Db | Tx) {
  const rows = await db
    .select({
      id: budgetEnvelopes.id,
      departmentId: budgetEnvelopes.departmentId,
      departmentName: departments.name,
      departmentArchivedAt: departments.archivedAt,
      period: budgetEnvelopes.period,
      limitMinor: budgetEnvelopes.limitMinor,
      closedAt: budgetEnvelopes.closedAt,
      reserved: sql<string>`(SELECT coalesce(sum(r.amount_minor), 0)::bigint FROM reservations r
        WHERE r.envelope_id = ${budgetEnvelopes.id} AND r.released_at IS NULL)`,
      ledger: sql<string>`(SELECT coalesce(sum(l.amount_minor), 0)::bigint FROM ledger_entries l
        WHERE l.envelope_id = ${budgetEnvelopes.id})`,
    })
    .from(budgetEnvelopes)
    .innerJoin(departments, eq(departments.id, budgetEnvelopes.departmentId))
    .orderBy(desc(budgetEnvelopes.period), asc(departments.name));
  return rows.map(({ reserved, ledger, departmentArchivedAt, ...env }) => {
    const balance = {
      limitMinor: env.limitMinor,
      reservedMinor: toSafeMinor(reserved),
      ledgerMinor: toSafeMinor(ledger),
    };
    return {
      ...env,
      departmentArchived: departmentArchivedAt !== null,
      ...balance,
      availableMinor: availableOf(balance),
    };
  });
}

type LimitInput = { departmentId: string; period: string; limitMinor: number };

/** E5: creates the envelope or changes its limit, never below what is committed; never archived (AC8.4). */
export function setLimit(db: Db, input: LimitInput) {
  return db.transaction(async (tx) => {
    const department = await lockDepartment(tx, input.departmentId);
    if (department !== "OK") return department;
    await tx
      .insert(budgetEnvelopes)
      .values(input)
      .onConflictDoNothing({ target: [budgetEnvelopes.departmentId, budgetEnvelopes.period] });
    const env = await lockEnvelope(tx, input.departmentId, input.period);
    if (!env) throw new Error("envelope vanished after upsert");
    const closed = checkOpen(env);
    if (closed) return closed;
    const verdict = checkLimitChange(await balanceOf(tx, env), input.limitMinor);
    if (verdict) return verdict;
    await tx
      .update(budgetEnvelopes)
      .set({ limitMinor: input.limitMinor })
      .where(eq(budgetEnvelopes.id, env.id));
    return "OK" as const;
  });
}

type SubmitError =
  | "NOT_FOUND"
  | "INVALID_TRANSITION"
  | "DEPARTMENT_ARCHIVED"
  | "ENVELOPE_NOT_FOUND"
  | "PERIOD_CLOSED"
  | "INSUFFICIENT_BUDGET";
type SubmitOutcome =
  | { ok: true; approvalLink: string; links: IssuedLink[] }
  | { ok: false; error: SubmitError };

/**
 * State table rows 9–10. Canonical lock order: department (share) → envelope → document. The
 * unlocked peek only finds the department and the envelope; EXTRACTED fields are frozen, so
 * re-checking the status and the department under lock is sufficient. An archived department is
 * refused before the envelope is even looked up (AC8.4).
 */
export async function submitDocument(
  db: Db,
  id: string,
  actorId: string,
  now: Date,
): Promise<SubmitOutcome> {
  const [peek] = await db.select().from(documents).where(eq(documents.id, id));
  if (!peek) return { ok: false, error: "NOT_FOUND" };
  if (!canSubmit(peek) || peek.invoiceDate === null) {
    return { ok: false, error: "INVALID_TRANSITION" };
  }
  const period = periodOf(peek.invoiceDate);
  return db.transaction(async (tx): Promise<SubmitOutcome> => {
    const department = await lockDepartment(tx, peek.departmentId);
    if (department === "DEPARTMENT_ARCHIVED") return { ok: false, error: department };
    const env = await lockEnvelope(tx, peek.departmentId, period);
    if (!env) return { ok: false, error: "ENVELOPE_NOT_FOUND" };
    // AC10.4: checked under the envelope lock, so it serializes with closePeriod.
    const closed = checkOpen(env);
    if (closed) return { ok: false, error: closed };
    const doc = await lockDocument(tx, id);
    const sameDepartment = doc?.departmentId === peek.departmentId;
    if (!doc || !sameDepartment || !canSubmit(doc) || doc.netMinor === null) {
      return { ok: false, error: "INVALID_TRANSITION" };
    }
    // M4/M5: the validated header net is the only amount that touches the budget.
    const verdict = checkReserve(await balanceOf(tx, env), doc.netMinor);
    if (verdict) return { ok: false, error: verdict };

    const [reservation] = await tx
      .insert(reservations)
      .values({ documentId: id, envelopeId: env.id, amountMinor: doc.netMinor, submittedAt: now })
      .returning({ id: reservations.id });
    if (!reservation) throw new Error("reservation insert returned no row");
    const [dept] = await tx
      .select({
        approverEmail: departments.approverEmail,
        backupApproverEmail: departments.backupApproverEmail,
      })
      .from(departments)
      .where(eq(departments.id, doc.departmentId));
    if (!dept) throw new Error("department vanished under its share lock");
    // ADR-0008 §7 (AC18.4): one reservation, one link per approver; both share the deadline.
    const recipients: [ApproverRole, string | null][] = [
      ["PRIMARY", dept.approverEmail],
      ["BACKUP", dept.backupApproverEmail],
    ];
    const links: IssuedLink[] = [];
    for (const [role, recipient] of recipients) {
      if (recipient === null) continue;
      links.push(
        await issueApprovalLink(tx, {
          reservationId: reservation.id,
          documentId: id,
          invoiceNo: doc.invoiceNo,
          expiresAt: new Date(approvalExpiresAt(now)),
          role,
          recipient,
        }),
      );
    }
    await tx.update(documents).set({ status: "RESERVED" }).where(eq(documents.id, id));
    await tx.insert(auditEvents).values({
      documentId: id,
      actorId,
      event: "SUBMITTED",
      before: { status: doc.status },
      // AC26.5: the roles the links went to, never an address. Older events have no such key.
      after: {
        status: "RESERVED",
        period,
        amountMinor: doc.netMinor,
        recipients: links.map((l) => l.role),
      },
    });
    const primary = links.find((l) => l.role === "PRIMARY");
    if (!primary) throw new Error("submit issued no primary link");
    return { ok: true, approvalLink: primary.approvalLink, links };
  });
}

/**
 * AC10.3: FINANCE closes one envelope's period. Under the envelope lock, so a concurrent SUBMIT
 * either commits its reservation first (→ OPEN_RESERVATIONS_EXIST) or sees the period closed.
 */
export function closePeriod(db: Db, envelopeId: string, actorId: string, now: Date) {
  return db.transaction(async (tx) => {
    const [env] = await tx
      .select()
      .from(budgetEnvelopes)
      .where(eq(budgetEnvelopes.id, envelopeId))
      .for("update");
    if (!env) return "NOT_FOUND" as const;
    const verdict = checkClose(await balanceOf(tx, env), env.closedAt, env.period, now);
    if (verdict) return verdict;
    await tx
      .update(budgetEnvelopes)
      .set({ closedAt: now, closedBy: actorId })
      .where(eq(budgetEnvelopes.id, env.id));
    return "OK" as const;
  });
}
