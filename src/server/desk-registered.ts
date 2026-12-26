import { and, asc, eq, exists, inArray, or, sql } from "drizzle-orm";
import { CLOSED_STATUSES, DUPLICATE_KEYS, type RegisteredDocument } from "../contracts/desk";
import { LIVE_STATUSES } from "../contracts/documents";
import type { Db } from "../db/client";
import { auditEvents, documents } from "../db/schema";
import { closings } from "./desk-closing";
import type { DuplicateKey } from "./duplicate-key";

type KeyFields = Pick<
  typeof documents.$inferSelect,
  "supplierTaxId" | "invoiceNoNormalized" | "ettn" | "fileSha256"
>;
type Duplicate = KeyFields & Pick<typeof documents.$inferSelect, "id" | "quarantineReason">;

/** The document's value under `key`, or null when it has none. */
function keyValue(d: KeyFields, key: DuplicateKey): string | null {
  if (key === "ETTN") return d.ettn;
  if (key === "FILE") return d.fileSha256;
  if (d.supplierTaxId === null || d.invoiceNoNormalized === null) return null;
  return `${d.supplierTaxId}\u0000${d.invoiceNoNormalized}`;
}

/**
 * E9 (Slice 16): the key each document last collided on, as its QUARANTINED event names it. Events
 * from before Slice 16 name none; only D1 is looked up for them (ADR-0026 §3). "Last" is the
 * table's own order, its id: `created_at` is when the transaction began.
 */
async function collidedKeys(db: Db, ids: string[]): Promise<Map<string, DuplicateKey>> {
  const events = await db
    .select({ documentId: auditEvents.documentId, after: auditEvents.after })
    .from(auditEvents)
    .where(and(inArray(auditEvents.documentId, ids), eq(auditEvents.event, "QUARANTINED")))
    .orderBy(asc(auditEvents.id));
  return new Map(
    events.map((e) => {
      const named = (e.after as { duplicateKey?: unknown } | null)?.duplicateKey;
      return [e.documentId, DUPLICATE_KEYS.find((k) => k === named) ?? "D1"];
    }),
  );
}

const present = (values: (string | null)[]) => [
  ...new Set(values.filter((v): v is string => v !== null)),
];

/**
 * AC26.2 / ADR-0026 §3: the registered document of every DUPLICATE_CONFLICT in `docs`: the live
 * holder of the key it collided on, else the last closed document that held that key (it passed the
 * gate once, so it has an EXTRACTED event). Nothing under that key means no entry; another key is
 * never tried. The closed one may differ from the document it first collided with.
 */
export async function registeredDocuments(
  db: Db,
  docs: readonly Duplicate[],
): Promise<Map<string, RegisteredDocument>> {
  const map = new Map<string, RegisteredDocument>();
  const wanted = docs.filter((d) => d.quarantineReason === "DUPLICATE_CONFLICT");
  if (wanted.length === 0) return map;
  const keys = await collidedKeys(
    db,
    wanted.map((d) => d.id),
  );
  const keyOf = (d: Duplicate) => keys.get(d.id) ?? "D1";
  const under = (key: DuplicateKey) => wanted.filter((d) => keyOf(d) === key);

  const passedGate = db
    .select({ id: auditEvents.id })
    .from(auditEvents)
    .where(and(eq(auditEvents.documentId, documents.id), eq(auditEvents.event, "EXTRACTED")));
  const found = await db
    .select({
      id: documents.id,
      status: documents.status,
      invoiceDate: documents.invoiceDate,
      createdAt: documents.createdAt,
      supplierTaxId: documents.supplierTaxId,
      invoiceNoNormalized: documents.invoiceNoNormalized,
      ettn: documents.ettn,
      fileSha256: documents.fileSha256,
    })
    .from(documents)
    .where(
      and(
        or(
          and(
            inArray(documents.supplierTaxId, present(under("D1").map((d) => d.supplierTaxId))),
            inArray(
              sql`${documents.invoiceNoNormalized} COLLATE "C"`,
              present(under("D1").map((d) => d.invoiceNoNormalized)),
            ),
          ),
          inArray(documents.ettn, present(under("ETTN").map((d) => d.ettn))),
          inArray(documents.fileSha256, present(under("FILE").map((d) => d.fileSha256))),
        ),
        or(
          inArray(documents.status, LIVE_STATUSES),
          and(inArray(documents.status, CLOSED_STATUSES), exists(passedGate)),
        ),
      ),
    );

  const closed = await closings(db, found);
  const closedAt = (id: string) => closed.get(id)?.closedAt?.getTime() ?? 0;
  // At most one live document holds a key (partial unique indexes). An open one comes first. A
  // POSTED one has a closing, and it is the latest: the others gave the key up before it.
  const ranked = [...found].sort(
    (a, b) =>
      Number(closed.has(a.id)) - Number(closed.has(b.id)) ||
      closedAt(b.id) - closedAt(a.id) ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );
  for (const d of wanted) {
    const key = keyOf(d);
    const value = keyValue(d, key);
    const hit = ranked.find((r) => value !== null && r.id !== d.id && keyValue(r, key) === value);
    if (hit) map.set(d.id, { id: hit.id, status: hit.status, invoiceDate: hit.invoiceDate, key });
  }
  return map;
}
