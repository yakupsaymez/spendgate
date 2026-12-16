import { sql } from "drizzle-orm";
import type { Tx } from "./document-store";

/**
 * ADR-0013 §6: the one lock that serializes everything touching a stored file. Upload takes it
 * before it writes the file and holds it until the row that points at the file commits; the
 * cleanup job takes it before it re-checks the references and deletes. Transaction-scoped
 * (`pg_advisory_xact_lock`), so it is released only by COMMIT or ROLLBACK.
 */
const fileLockKey = (sha256: string) => `doc_sha:${sha256}`;

export async function lockStoredFile(tx: Pick<Tx, "execute">, sha256: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${fileLockKey(sha256)}, 0))`);
}
