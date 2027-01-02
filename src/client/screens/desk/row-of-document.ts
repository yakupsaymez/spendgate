/**
 * ADR-0026 §2: a document the Desk answer does not carry is read by id. The document view needs a
 * row; it is built here from that response and the departments. What the response does not carry
 * (closing, checks, recorded document, pre-check, recipients) stays empty, never guessed.
 */
import type { DeskRow } from "../../../contracts/desk";
import { periodOf } from "../../../domain/budget";
import { maskTaxIdOrNull } from "../../../domain/tax-id";
import type { DocumentDetail } from "../../api";

type Department = { id: string; name: string; archivedAt: string | null };

export function rowOfDocument(doc: DocumentDetail, departments: readonly Department[]): DeskRow {
  const { fields } = doc;
  const department = departments.find((d) => d.id === fields?.departmentId);
  return {
    id: doc.id,
    fileName: doc.fileName,
    status: doc.status,
    quarantineReason: doc.quarantineReason,
    manuallyCorrected: doc.manuallyCorrected,
    createdAt: doc.createdAt,
    source: doc.source,
    invoiceNo: fields?.invoiceNo ?? null,
    supplierTaxId: maskTaxIdOrNull(fields?.supplierTaxId ?? null),
    supplierName: doc.supplierName,
    einvoiceProfile: doc.einvoiceProfile,
    invoiceDate: fields?.invoiceDate ?? null,
    period: fields ? periodOf(fields.invoiceDate) : null,
    currency: doc.currency,
    // The response names the department only inside the stored fields.
    departmentId: fields?.departmentId ?? "",
    departmentName: department?.name ?? "—",
    departmentArchived: Boolean(department?.archivedAt),
    netMinor: fields?.netMinor ?? null,
    grossMinor: fields?.grossMinor ?? null,
    expiresAt: null,
    closing: null,
    failingCheck: null,
    failingCount: 0,
    checkCount: 0,
    duplicateOf: null,
    registeredDocument: null,
    precheck: null,
    deliveryFailures: [],
    resendTargets: [],
  };
}
