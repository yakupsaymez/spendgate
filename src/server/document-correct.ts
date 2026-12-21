import { and, eq } from "drizzle-orm";
import { type DocumentFields, normalizeInvoiceNo } from "../contracts/documents";
import type { Db } from "../db/client";
import { auditEvents, documents } from "../db/schema";
import {
  applyDuplicateGate,
  canCorrect,
  diffFields,
  lockedFields,
  validateExtraction,
} from "../domain/document";
import { lockDepartment } from "./department-guard";
import { linesOf, toFields } from "./document-read";
import { headerOf, statusEvent, writeLines } from "./document-rows";
import type { Tx } from "./document-store";
import { KEY_AND_FILE_INDEXES, takenKey, withDuplicateFallback } from "./duplicate-key";

async function hasFieldCorrections(tx: Tx, documentId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: auditEvents.id })
    .from(auditEvents)
    .where(and(eq(auditEvents.documentId, documentId), eq(auditEvents.event, "FIELD_CORRECTED")))
    .limit(1);
  return row !== undefined;
}

type CorrectOutcome =
  | "OK"
  | "NOT_FOUND"
  | "INVALID_TRANSITION"
  | "FIELDS_LOCKED"
  | "UNKNOWN_DEPARTMENT"
  | "DEPARTMENT_ARCHIVED";

/**
 * State table rows 6–7: field-level audit, then the full gate runs again (Q1, D3). The target
 * department is always checked (AC8.4): a quarantined document of an archived department is
 * rescued only by moving it, since an EXTRACTED document's department is frozen.
 * Lock order: department → document.
 */
export function correctDocument(
  db: Db,
  id: string,
  input: DocumentFields,
  actorId: string,
): Promise<CorrectOutcome> {
  return withDuplicateFallback(
    (forced) =>
      db.transaction(async (tx): Promise<CorrectOutcome> => {
        const department = await lockDepartment(tx, input.departmentId);
        const [doc] = await tx.select().from(documents).where(eq(documents.id, id)).for("update");
        if (!doc) return "NOT_FOUND";
        if (!canCorrect(doc)) return "INVALID_TRANSITION";
        if (department !== "OK") return department;

        const changes = diffFields(toFields(doc, await linesOf(tx, id)), input);
        if (lockedFields(doc.source, changes).length > 0) return "FIELDS_LOCKED";
        if (changes.length > 0) {
          await tx.insert(auditEvents).values(
            changes.map((ch) => ({
              documentId: id,
              actorId,
              event: "FIELD_CORRECTED" as const,
              before: { field: ch.field, value: ch.before },
              after: { field: ch.field, value: ch.after },
            })),
          );
        }
        // Correctable documents always passed the currency check, so their stored currency is TRY.
        const { reason: contentReason, lines: computed } = validateExtraction({
          ...input,
          currency: doc.currency ?? "",
        });
        const invoiceNoNormalized = normalizeInvoiceNo(input.invoiceNo);
        // Item 13 (Slice 16): every key re-runs, the ETTN too, even for a department-only move.
        const keys = {
          supplierTaxId: input.supplierTaxId,
          invoiceNoNormalized,
          ettn: doc.ettn,
          fileSha256: doc.fileSha256,
        };
        const taken = forced ?? (contentReason === null ? await takenKey(tx, keys, id) : null);
        const reason = applyDuplicateGate(contentReason, taken !== null);
        // Q2: the manual flag reflects real field corrections, not a mere revalidation. An e-Fatura's
        // fields are never corrected by hand: its only change is the department (#72, AC16.5, E2).
        const corrected =
          doc.source === "LLM" && (changes.length > 0 || (await hasFieldCorrections(tx, id)));
        await tx
          .update(documents)
          .set({
            status: reason ? "QUARANTINED" : "EXTRACTED",
            quarantineReason: reason,
            departmentId: input.departmentId,
            supplierTaxId: input.supplierTaxId,
            invoiceNo: input.invoiceNo,
            invoiceNoNormalized,
            invoiceDate: input.invoiceDate,
            ...headerOf(input),
            manuallyCorrected: doc.manuallyCorrected || (reason === null && corrected),
          })
          .where(eq(documents.id, id));
        await writeLines(tx, id, input.lines, computed);
        const before = { status: doc.status, quarantineReason: doc.quarantineReason };
        await tx.insert(auditEvents).values(statusEvent(id, actorId, before, reason, taken));
        return "OK";
      }),
    KEY_AND_FILE_INDEXES,
  );
}
