import { createHash } from "node:crypto";
import { MAX_BYTES_BY_MIME, MAX_UPLOAD_BYTES } from "../contracts/documents";
import { isXmlCandidate, sniffUploadMime } from "../domain/file-signature";
import { storageKeyOf } from "./blob-store";
import type { StoredFile } from "./document-store";

export type Intake =
  | { ok: true; bytes: Uint8Array; file: StoredFile }
  /** `xmlReason` (AC23C.7): set only when the refused file is an XML candidate. */
  | { ok: false; status: 413; error: "FILE_TOO_LARGE"; xmlReason?: "TOO_LARGE" }
  | { ok: false; status: 415; error: "UNSUPPORTED_FILE_TYPE" };

const TOO_LARGE = { ok: false, status: 413, error: "FILE_TOO_LARGE" } as const;
const UNSUPPORTED = { ok: false, status: 415, error: "UNSUPPORTED_FILE_TYPE" } as const;
const XML = "application/xml";

/**
 * AC9.2: the bytes alone decide, in a fixed order, before any AI, row or stored file:
 * over 10 MiB → 413; empty or no known signature → 415; over the type's own limit → 413.
 * The client's Content-Type and file extension are never read.
 */
export async function inspectUpload(upload: File): Promise<Intake> {
  if (upload.size > MAX_UPLOAD_BYTES) return TOO_LARGE;
  const bytes = new Uint8Array(await upload.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) return TOO_LARGE;
  // ADR-0010 §2: binary signatures first; an XML candidate is only marked, the parser decides.
  const mime =
    bytes.length === 0 ? null : (sniffUploadMime(bytes) ?? (isXmlCandidate(bytes) ? XML : null));
  if (mime === null) return UNSUPPORTED;
  if (bytes.length > MAX_BYTES_BY_MIME[mime]) {
    return mime === XML ? { ...TOO_LARGE, xmlReason: "TOO_LARGE" } : TOO_LARGE;
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    ok: true,
    bytes,
    file: { sha256, mime, sizeBytes: bytes.length, storageKey: storageKeyOf(sha256) },
  };
}
