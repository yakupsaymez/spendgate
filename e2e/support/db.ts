import { eq, inArray, notInArray, sql } from "drizzle-orm";
import { E2E_DATABASE_URL, E2E_FINANCE, E2E_OPERATOR } from "../../playwright.config";
import { createDb, type Db } from "../../src/db/client";
import { budgetEnvelopes, departments, users } from "../../src/db/schema";
import { assertTestDatabaseName, truncateTestTables } from "../../tests/db-guard";

/** Direct access to spendgate_test only (AC6.4): the URL guard and the truncate guard both apply. */
async function withTestDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  assertTestDatabaseName(E2E_DATABASE_URL);
  const { db, close } = createDb(E2E_DATABASE_URL);
  try {
    return await fn(db);
  } finally {
    await close();
  }
}

/** Fixed demo invoice keys (D1) must never collide across specs. */
export const resetDocuments = () =>
  withTestDb((db) => truncateTestTables(db, ["documents", "budget_envelopes"]));

/**
 * Users and departments outlive E2E runs, and the seed never re-enables an account. Before the
 * admin spec: only the seed accounts are active (so the seed FINANCE is the last active FINANCE)
 * and only "Operations" is open, whatever earlier runs created.
 */
export const isolateAdminFixtures = () =>
  withTestDb(async (db) => {
    const seedEmails = [E2E_OPERATOR.email, E2E_FINANCE.email];
    await db.update(users).set({ disabledAt: null }).where(inArray(users.email, seedEmails));
    await db
      .update(users)
      .set({ disabledAt: new Date() })
      .where(notInArray(users.email, seedEmails));
    await db.update(departments).set({
      archivedAt: sql`CASE WHEN ${departments.name} = 'Operations' THEN NULL ELSE now() END`,
    });
  });

/** An active department besides the seed's "Operations" (the admin spec may have archived it). */
export const openDepartment = (name: string, approverEmail: string) =>
  withTestDb(async (db) => {
    await db
      .insert(departments)
      .values({ name, approverEmail })
      .onConflictDoUpdate({ target: departments.name, set: { archivedAt: null } });
  });

/** AC27.6: a department archived while one of its documents waits for approval. */
export const archiveDepartment = (name: string) =>
  withTestDb((db) =>
    db.update(departments).set({ archivedAt: new Date() }).where(eq(departments.name, name)),
  );

export const openEnvelope = (departmentName: string, period: string, limitMinor: number) =>
  withTestDb(async (db) => {
    const [dept] = await db
      .select({ id: departments.id })
      .from(departments)
      .where(eq(departments.name, departmentName));
    if (!dept) throw new Error(`no department ${departmentName}`);
    await db
      .insert(budgetEnvelopes)
      .values({ departmentId: dept.id, period, limitMinor })
      .onConflictDoUpdate({
        target: [budgetEnvelopes.departmentId, budgetEnvelopes.period],
        set: { limitMinor },
      });
  });

/** A closed period, as FINANCE leaves it; the closing itself has its own specs. */
export const closeEnvelope = (departmentName: string, period: string) =>
  withTestDb((db) =>
    db.execute(sql`UPDATE budget_envelopes SET closed_at = now(),
        closed_by = (SELECT id FROM users WHERE email = ${E2E_FINANCE.email})
      WHERE period = ${period}
        AND department_id = (SELECT id FROM departments WHERE name = ${departmentName})`),
  );

/**
 * The E2E server runs on the real clock, so the 72-hour deadline (A1) is moved into the past
 * instead; the click-time check (A3) then expires the reservation exactly as it would at T + 72h.
 */
export const expirePendingApproval = (documentId: string) =>
  withTestDb((db) =>
    db.execute(sql`UPDATE approval_tokens SET expires_at = now() - interval '1 second'
      WHERE consumed_at IS NULL AND reservation_id IN (
        SELECT id FROM reservations WHERE document_id = ${documentId} AND released_at IS NULL)`),
  );

/** ADR-0011: the seed department's optional backup approver (null removes it). */
export const setBackupApprover = (departmentName: string, email: string | null) =>
  withTestDb((db) =>
    db
      .update(departments)
      .set({ backupApproverEmail: email })
      .where(eq(departments.name, departmentName)),
  );

/**
 * AC18.1 without waiting 15 minutes of retries: the role's approval email ends exactly as the
 * worker leaves it after its fifth failed attempt (closed, unsent, raw SMTP text in last_error).
 */
export const failApprovalEmail = (
  documentId: string,
  role: "PRIMARY" | "BACKUP",
  lastError = "Connection timeout",
) =>
  withTestDb((db) =>
    db.execute(sql`UPDATE outbox_messages SET sent_at = NULL, next_attempt_at = NULL,
        attempt_count = 5, last_error = ${lastError}
      WHERE approval_token_id IN (
        SELECT t.id FROM approval_tokens t JOIN reservations r ON r.id = t.reservation_id
        WHERE r.document_id = ${documentId} AND r.released_at IS NULL
          AND t.consumed_at IS NULL AND t.approver_role = ${role})`),
  );

export const pendingApprovalExpiresAt = (documentId: string) =>
  withTestDb(async (db) => {
    const rows = await db.execute<{ expires_at: string }>(sql`SELECT t.expires_at::text
      FROM approval_tokens t JOIN reservations r ON r.id = t.reservation_id
      WHERE r.document_id = ${documentId} AND r.released_at IS NULL`);
    const value = rows[0]?.expires_at;
    if (!value) throw new Error("no pending approval");
    return new Date(value);
  });

/** A second invoice month: every demo invoice is read as November 2026. */
export const setInvoiceDate = (documentId: string, isoDate: string) =>
  withTestDb((db) =>
    db.execute(sql`UPDATE documents SET invoice_date = ${isoDate} WHERE id = ${documentId}`),
  );

/** ADR-0013 §5: what `retention:mark --apply` sets on a due row (the DB CHECK still applies). */
export const markFilePurged = (documentId: string) =>
  withTestDb((db) =>
    db.execute(sql`UPDATE documents SET file_purged_at = now() WHERE id = ${documentId}`),
  );

/** ADR-0016 §8: stands in for an 11-digit (TCKN) signer on a VALID row; no test leaf carries one. */
export const setSignerId = (documentId: string, signerId: string) =>
  withTestDb((db) =>
    db.execute(sql`UPDATE documents SET signer_id = ${signerId} WHERE id = ${documentId}`),
  );

/**
 * AC23D.3: the fields a PDF's quarantine causes are computed from. No demo invoice carries an
 * unsupported VAT rate (line 1) or withholding ratio (line 2), so they are set on a stored row.
 */
export const setStoredContent = (
  documentId: string,
  to: { currency: string; vatRate: number; withholdingTenths: number },
) =>
  withTestDb(async (db) => {
    await db.execute(sql`UPDATE documents SET currency = ${to.currency} WHERE id = ${documentId}`);
    await db.execute(sql`UPDATE document_lines SET vat_rate = ${to.vatRate}
      WHERE document_id = ${documentId} AND position = 0`);
    await db.execute(sql`UPDATE document_lines SET withholding_tenths = ${to.withholdingTenths}
      WHERE document_id = ${documentId} AND position = 1`);
  });

/** A document from before file storage (Slice 9): its four file columns stay NULL. */
export const insertFilelessDocument = (fileName: string) =>
  withTestDb(async (db) => {
    const rows = await db.execute<{ id: string }>(sql`INSERT INTO documents (status,
        quarantine_reason, department_id, uploaded_by, file_name, source)
      SELECT 'QUARANTINED', 'PARSE_FAILED', d.id, u.id, ${fileName}, 'LLM'
      FROM departments d, users u
      WHERE d.name = 'Operations' AND u.email = ${E2E_OPERATOR.email}
      RETURNING id`);
    const id = rows[0]?.id;
    if (!id) throw new Error("fileless document insert failed");
    return id;
  });
