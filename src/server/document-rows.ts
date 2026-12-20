// Row helpers shared by the first persist (document-store.ts) and CORRECT (document-correct.ts):
// the document's lines, its header amounts and the status audit event.
import { eq } from "drizzle-orm";
import type { DocumentFields, QuarantineReason } from "../contracts/documents";
import { documentLines } from "../db/schema";
import type { Tx } from "./document-store";
import type { DuplicateKey } from "./duplicate-key";

type LineInput = DocumentFields["lines"][number];

/** Replaces the document's lines with the read values plus the domain-computed values. */
export async function writeLines(
  tx: Tx,
  documentId: string,
  lines: readonly LineInput[],
  computed: readonly { netMinor: number; vatMinor: number }[],
): Promise<void> {
  await tx.delete(documentLines).where(eq(documentLines.documentId, documentId));
  await tx.insert(documentLines).values(
    lines.map((l, position) => ({
      documentId,
      position,
      description: l.description,
      quantityMilli: l.quantityMilli,
      unitPriceMinor: l.unitPriceMinor,
      discountMinor: l.discountMinor,
      vatRate: l.vatRate,
      withholdingTenths: l.withholdingTenths,
      netMinorRead: l.netMinor,
      vatMinorRead: l.vatMinor,
      netMinor: computed[position]?.netMinor ?? 0,
      vatMinor: computed[position]?.vatMinor ?? 0,
    })),
  );
}

/** Header amounts as read (M4: `netMinor` stays the only budget amount). */
export const headerOf = (f: Omit<DocumentFields, "departmentId">) => ({
  documentDiscountMinor: f.documentDiscountMinor,
  netMinor: f.netMinor,
  vatMinor: f.vatMinor,
  grossMinor: f.grossMinor,
  withheldVatMinor: f.withheldVatMinor,
  payableMinor: f.payableMinor,
});

export function statusEvent(
  documentId: string,
  actorId: string | null,
  before: { status: string; quarantineReason: QuarantineReason | null },
  reason: QuarantineReason | null,
  duplicateKey: DuplicateKey | null = null,
) {
  // E9 (Slice 16): a DUPLICATE_CONFLICT names the key it collided on.
  const key = reason === "DUPLICATE_CONFLICT" && duplicateKey ? { duplicateKey } : {};
  return {
    documentId,
    actorId,
    event: reason ? ("QUARANTINED" as const) : ("EXTRACTED" as const),
    before,
    after: { status: reason ? "QUARANTINED" : "EXTRACTED", quarantineReason: reason, ...key },
  };
}
