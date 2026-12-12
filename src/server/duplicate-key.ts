import { and, eq, inArray, ne } from "drizzle-orm";
import { LIVE_STATUSES } from "../contracts/documents";
import type { Db } from "../db/client";
import { documents } from "../db/schema";

type Querier = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

const DUPLICATE_KEY_INDEX = "documents_duplicate_key_idx";
/** Slice 9: a file (SHA-256) is held by at most one live document. */
export const FILE_SHA_INDEX = "documents_file_sha256_live_idx";
/** AC16.1: an e-Fatura's ETTN is held by at most one live document. */
const ETTN_INDEX = "documents_ettn_live_idx";

/** E9 (Slice 16): which key a DUPLICATE_CONFLICT collided on, written to its audit `after`. */
export type DuplicateKey = "D1" | "ETTN" | "FILE";
const KEY_OF_INDEX: Record<string, DuplicateKey> = {
  [DUPLICATE_KEY_INDEX]: "D1",
  [ETTN_INDEX]: "ETTN",
  [FILE_SHA_INDEX]: "FILE",
};

/** AC16.1: is the ETTN held by another live document? */
async function ettnTaken(q: Querier, ettn: string, excludeId?: string): Promise<boolean> {
  const [row] = await q
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.ettn, ettn),
        inArray(documents.status, LIVE_STATUSES),
        excludeId ? ne(documents.id, excludeId) : undefined,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * The first live key another document holds (D1, then ETTN, then the file), or `null`. The order
 * only names the key in the audit; any held key is a DUPLICATE_CONFLICT.
 */
export async function takenKey(
  q: Querier,
  doc: {
    supplierTaxId: string;
    invoiceNoNormalized: string;
    ettn?: string | null;
    fileSha256?: string | null;
  },
  excludeId?: string,
): Promise<DuplicateKey | null> {
  if (await keyTaken(q, doc.supplierTaxId, doc.invoiceNoNormalized, excludeId)) return "D1";
  if (doc.ettn && (await ettnTaken(q, doc.ettn, excludeId))) return "ETTN";
  if (doc.fileSha256 && (await fileHolder(q, doc.fileSha256, excludeId)) !== null) return "FILE";
  return null;
}

/** D2: is the key held by another live document? `excludeId` skips the document being revalidated. */
async function keyTaken(
  q: Querier,
  supplierTaxId: string,
  invoiceNoNormalized: string,
  excludeId?: string,
): Promise<boolean> {
  const [row] = await q
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.supplierTaxId, supplierTaxId),
        eq(documents.invoiceNoNormalized, invoiceNoNormalized),
        inArray(documents.status, LIVE_STATUSES),
        excludeId ? ne(documents.id, excludeId) : undefined,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** AC9.3: the live document holding this file, if any. `excludeId` skips the one being revalidated. */
export async function fileHolder(
  q: Querier,
  sha256: string,
  excludeId?: string,
): Promise<string | null> {
  const [row] = await q
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.fileSha256, sha256),
        inArray(documents.status, LIVE_STATUSES),
        excludeId ? ne(documents.id, excludeId) : undefined,
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

/** The index of a PostgreSQL unique violation (23505) among `constraintNames`, anywhere in the cause chain. */
function violatedIndex(err: unknown, constraintNames: readonly string[]): string | null {
  for (let e = err; e !== null && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const pg = e as { code?: unknown; constraint_name?: unknown };
    if (pg.code === "23505" && constraintNames.includes(pg.constraint_name as string)) {
      return pg.constraint_name as string;
    }
  }
  return null;
}

export const isUniqueViolation = (err: unknown, constraintNames: readonly string[]): boolean =>
  violatedIndex(err, constraintNames) !== null;

/** Upload: the duplicate keys (D1, ETTN). The file index answers 409 DUPLICATE_FILE instead. */
export const KEY_INDEXES = [DUPLICATE_KEY_INDEX, ETTN_INDEX] as const;
/** Correction: a live twin of the document's file quarantines it like a key does. */
export const KEY_AND_FILE_INDEXES = [DUPLICATE_KEY_INDEX, ETTN_INDEX, FILE_SHA_INDEX] as const;

/**
 * The pre-check misses keys held by still-uncommitted transactions; the partial unique indexes are
 * the real guarantee (AC2.5, AC16.1). A loser of that race reruns its whole transaction as
 * DUPLICATE_CONFLICT, told which key it lost on (E9).
 */
export async function withDuplicateFallback<T>(
  attempt: (forced: DuplicateKey | null) => Promise<T>,
  indexes: readonly string[],
) {
  try {
    return await attempt(null);
  } catch (err) {
    const index = violatedIndex(err, indexes);
    if (index === null) throw err;
    return attempt(KEY_OF_INDEX[index] ?? "D1");
  }
}
