import { createHash } from "node:crypto";
import { MAX_BYTES_BY_MIME, MAX_UPLOAD_BYTES } from "../contracts/documents";
import { sniffUploadMime } from "../domain/file-signature";
import { storageKeyOf } from "./blob-store";
import type { StoredFile } from "./document-store";

export type Intake =
  | { ok: true; bytes: Uint8Array; file: StoredFile }
  | { ok: false; status: 413; error: "FILE_TOO_LARGE" }
  | { ok: false; status: 415; error: "UNSUPPORTED_FILE_TYPE" };

const TOO_LARGE = { ok: false, status: 413, error: "FILE_TOO_LARGE" } as const;
const UNSUPPORTED = { ok: false, status: 415, error: "UNSUPPORTED_FILE_TYPE" } as const;

/**
 * AC9.2: the bytes alone decide, in a fixed order, before any AI, row or stored file:
 * over 10 MiB → 413; empty or no known signature → 415; over the type's own limit → 413.
 * The client's Content-Type and file extension are never read.
 */
export async function inspectUpload(upload: File): Promise<Intake> {
  if (upload.size > MAX_UPLOAD_BYTES) return TOO_LARGE;
  const bytes = new Uint8Array(await upload.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) return TOO_LARGE;
  const mime = bytes.length === 0 ? null : sniffUploadMime(bytes);
  if (mime === null) return UNSUPPORTED;
  if (bytes.length > MAX_BYTES_BY_MIME[mime]) return TOO_LARGE;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    ok: true,
    bytes,
    file: { sha256, mime, sizeBytes: bytes.length, storageKey: storageKeyOf(sha256) },
  };
}
