import { and, eq, inArray, ne } from "drizzle-orm";
import { LIVE_STATUSES } from "../contracts/documents";
import type { Db } from "../db/client";
import { documents } from "../db/schema";

type Querier = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

const DUPLICATE_KEY_INDEX = "documents_duplicate_key_idx";
/** Slice 9: a file (SHA-256) is held by at most one live document. */
export const FILE_SHA_INDEX = "documents_file_sha256_live_idx";

/** D2: is the key held by another live document? `excludeId` skips the document being revalidated. */
export async function keyTaken(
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

/** A PostgreSQL unique violation (23505) on one of `constraintNames`, found anywhere in the cause chain. */
export function isUniqueViolation(err: unknown, constraintNames: readonly string[]): boolean {
  for (let e = err; e !== null && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const pg = e as { code?: unknown; constraint_name?: unknown };
    if (pg.code === "23505" && constraintNames.includes(pg.constraint_name as string)) return true;
  }
  return false;
}

/**
 * The pre-check misses keys held by still-uncommitted transactions; the partial unique index is the
 * real guarantee (AC2.5). A loser of that race reruns its whole transaction as DUPLICATE_CONFLICT.
 * A correction also passes the file index, so a live twin of its file quarantines it the same way.
 */
export async function withDuplicateFallback<T>(
  attempt: (forceDuplicate: boolean) => Promise<T>,
  indexes: readonly string[] = [DUPLICATE_KEY_INDEX],
) {
  try {
    return await attempt(false);
  } catch (err) {
    if (!isUniqueViolation(err, indexes)) throw err;
    return attempt(true);
  }
}

export const KEY_AND_FILE_INDEXES = [DUPLICATE_KEY_INDEX, FILE_SHA_INDEX] as const;
