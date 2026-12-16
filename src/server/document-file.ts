import { eq } from "drizzle-orm";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { approvalTokenParamSchema } from "../contracts/budget";
import { documentIdParamSchema, type UploadMime } from "../contracts/documents";
import type { ApiErrorCode } from "../contracts/errors";
import type { Db } from "../db/client";
import { documents } from "../db/schema";
import { decideApproval } from "../domain/budget";
import { findToken } from "./approval-store";
import type { BlobStore } from "./blob-store";
import { log } from "./log";
import { findSessionUser, SESSION_COOKIE } from "./session";

export type FileDeps = { db: Db; blobs: BlobStore; now: () => Date };
type Denied = "UNAUTHENTICATED" | "FORBIDDEN" | "TOKEN_GONE";

const STATUS: Record<Denied, 401 | 403 | 410> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  TOKEN_GONE: 410,
};

const COMMON_CSP =
  "style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
/** Chromium's PDF viewer is an object the page embeds: it needs object-src and no sandbox. */
const CSP: Record<UploadMime, string> = {
  "application/pdf": `default-src 'none'; object-src 'self'; ${COMMON_CSP}`,
  "image/png": `default-src 'none'; img-src 'self' data:; ${COMMON_CSP}; sandbox`,
  "image/jpeg": `default-src 'none'; img-src 'self' data:; ${COMMON_CSP}; sandbox`,
  // ADR-0010 §13: raw XML is only ever downloaded, never rendered (no XSLT, no preview).
  "application/xml": "sandbox; default-src 'none'",
};
const EXTENSION: Record<UploadMime, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "application/xml": "xml",
};

/**
 * AC9.5: two credentials, never mixed. With `?approval=` present (even empty) only the token
 * counts and any staff cookie is ignored, so a consumed or foreign link can never be rescued by
 * a session. Without it, only an active OPERATOR/FINANCE session counts. Read-only: an expired
 * token answers 410 without expiring anything (that stays with the approval page and the sweep).
 */
async function denial(deps: FileDeps, id: string, c: Context): Promise<Denied | null> {
  const approval = c.req.query("approval");
  if (approval === undefined) {
    const cookie = getCookie(c, SESSION_COOKIE);
    return cookie && (await findSessionUser(deps.db, cookie)) ? null : "UNAUTHENTICATED";
  }
  if (!approvalTokenParamSchema.safeParse({ token: approval }).success) return "UNAUTHENTICATED";
  const token = await findToken(deps.db, approval);
  if (!token) return "UNAUTHENTICATED";
  if (token.documentId !== id) return "FORBIDDEN";
  const [doc] = await deps.db
    .select({ status: documents.status })
    .from(documents)
    .where(eq(documents.id, id));
  if (!doc) return "TOKEN_GONE";
  const state = {
    ...token,
    reservationActive: token.releasedAt === null,
    documentStatus: doc.status,
  };
  return decideApproval(state, deps.now()) === "OK" ? null : "TOKEN_GONE";
}

/** GET /documents/:id/file — the stored bytes under their sniffed type, never the client's. */
export async function serveDocumentFile(deps: FileDeps, c: Context, id: string) {
  const notFound = () => c.json({ error: "NOT_FOUND" satisfies ApiErrorCode }, 404);
  // A malformed id never reaches PostgreSQL (22P02 would be a 500).
  if (!documentIdParamSchema.safeParse({ id }).success) return notFound();
  const denied = await denial(deps, id, c);
  if (denied) return c.json({ error: denied satisfies ApiErrorCode }, STATUS[denied]);

  const [doc] = await deps.db
    .select({
      key: documents.fileStorageKey,
      mime: documents.fileMime,
      purgedAt: documents.filePurgedAt,
    })
    .from(documents)
    .where(eq(documents.id, id));
  if (!doc?.key || !doc.mime) return notFound();
  // ADR-0013 §7: a marked file is gone for the reader even while the bytes still exist.
  if (doc.purgedAt) return c.json({ error: "FILE_PURGED" satisfies ApiErrorCode }, 410);
  const mime = doc.mime as UploadMime;
  const bytes = await deps.blobs.read(doc.key);
  if (!bytes) {
    log("error", "blob.missing", { documentId: id });
    return c.body(null, 500);
  }
  // ADR-0010 §13: XML is never handed to the browser as XML (no XSLT, no render): download only.
  const xml = mime === "application/xml";
  return c.body(new Uint8Array(bytes), 200, {
    "Content-Type": xml ? "application/octet-stream" : mime,
    "Content-Length": String(bytes.length),
    "X-Content-Type-Options": "nosniff",
    // A generated name: the uploader's file name never reaches a response header.
    "Content-Disposition": `${xml ? "attachment" : "inline"}; filename="${id}.${EXTENSION[mime]}"`,
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Frame-Options": "SAMEORIGIN",
    "Content-Security-Policy": CSP[mime],
  });
}
