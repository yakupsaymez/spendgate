import type { UploadMime } from "../contracts/documents";

// AC9.1/AC9.2: leading bytes of each accepted type. The client's Content-Type and extension never count.
const SIGNATURES: readonly (readonly [UploadMime, readonly number[]])[] = [
  ["application/pdf", [0x25, 0x50, 0x44, 0x46, 0x2d]], // %PDF-
  ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ["image/jpeg", [0xff, 0xd8, 0xff]],
];

const UTF8_BOM = [0xef, 0xbb, 0xbf] as const;
const XML_SPACE = new Set([0x20, 0x09, 0x0a, 0x0d]);
const XML_SNIFF_BYTES = 1024;

/**
 * ADR-0010 §2–§3: an optional UTF-8 BOM, then only XML whitespace within the first KiB before a
 * `<`. Only a candidate: the safe parser decides (root, namespace, encoding). A UTF-16/32 BOM, a
 * zip header or any other first byte is not a candidate (→ 415).
 */
export function isXmlCandidate(bytes: Uint8Array): boolean {
  const start = UTF8_BOM.every((b, i) => bytes[i] === b) ? UTF8_BOM.length : 0;
  const end = Math.min(bytes.length, start + XML_SNIFF_BYTES);
  for (let i = start; i < end; i += 1) {
    const byte = bytes[i] ?? 0;
    if (byte === 0x3c) return true;
    if (!XML_SPACE.has(byte)) return false;
  }
  return false;
}

/** The type the bytes really are, or null (empty, truncated or anything else → 415). */
export function sniffUploadMime(bytes: Uint8Array): UploadMime | null {
  for (const [mime, sig] of SIGNATURES) {
    if (bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b)) return mime;
  }
  return null;
}
