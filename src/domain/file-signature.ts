import type { UploadMime } from "../contracts/documents";

// AC9.1/AC9.2: leading bytes of each accepted type. The client's Content-Type and extension never count.
const SIGNATURES: readonly (readonly [UploadMime, readonly number[]])[] = [
  ["application/pdf", [0x25, 0x50, 0x44, 0x46, 0x2d]], // %PDF-
  ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ["image/jpeg", [0xff, 0xd8, 0xff]],
];

/** The type the bytes really are, or null (empty, truncated or anything else → 415). */
export function sniffUploadMime(bytes: Uint8Array): UploadMime | null {
  for (const [mime, sig] of SIGNATURES) {
    if (bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b)) return mime;
  }
  return null;
}
