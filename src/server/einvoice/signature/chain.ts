// ADR-0016 §1, §2: path validation from the KeyInfo leaf to a pinned self-signed root, at the
// signing time. Intermediates come only from the store, never from the document. Any failure here
// is UNTRUSTED: the signature itself has already been verified.
import { X509Certificate } from "node:crypto";
import { type CertFacts, certFacts } from "./asn1";

export type Trust = "PRODUCTION" | "TEST";

export type UntrustedCode =
  | "NO_PATH"
  | "CERT_TIME"
  | "NOT_CA"
  | "PATH_LENGTH"
  | "KEY_USAGE"
  | "LEAF_IS_CA";

type StoreCert = {
  cert: X509Certificate;
  facts: CertFacts;
  trust: Trust;
  selfSigned: boolean;
};

export type TrustStore = { readonly certs: readonly StoreCert[] };

export type PathResult = { ok: true; trust: Trust } | { ok: false; code: UntrustedCode };

// Longest real path is leaf → sub-root → root; the bound only stops a crafted store loop.
const MAX_INTERMEDIATES = 4;

function isSelfSigned(cert: X509Certificate): boolean {
  try {
    return cert.checkIssued(cert) && cert.verify(cert.publicKey);
  } catch {
    return false;
  }
}

/** Throws on an unreadable certificate: a pinned list that does not parse must stop the start. */
export function createTrustStore(entries: { der: Buffer; trust: Trust }[]): TrustStore {
  return {
    certs: entries.map(({ der, trust }) => {
      const cert = new X509Certificate(der);
      return { cert, facts: certFacts(cert.raw), trust, selfSigned: isSelfSigned(cert) };
    }),
  };
}

function validAt(cert: X509Certificate, at: Date): boolean {
  const t = at.getTime();
  return cert.validFromDate.getTime() <= t && t <= cert.validToDate.getTime();
}

function issuedBy(child: X509Certificate, issuer: X509Certificate): boolean {
  try {
    return child.checkIssued(issuer) && child.verify(issuer.publicKey);
  } catch {
    return false;
  }
}

/** `below` = intermediate CAs between this CA and the leaf (RFC 5280 §4.2.1.9). */
function caProblem(sc: StoreCert, at: Date, below: number): UntrustedCode | null {
  if (!validAt(sc.cert, at)) return "CERT_TIME";
  const bc = sc.facts.basicConstraints;
  if (!bc?.ca) return "NOT_CA";
  if (bc.pathLen !== null && below > bc.pathLen) return "PATH_LENGTH";
  return null;
}

function search(
  child: X509Certificate,
  store: TrustStore,
  at: Date,
  below: number,
  seen: ReadonlySet<StoreCert>,
): PathResult {
  let failure: UntrustedCode = "NO_PATH";
  for (const sc of store.certs) {
    if (seen.has(sc) || !issuedBy(child, sc.cert)) continue;
    const problem = caProblem(sc, at, below);
    if (problem !== null) {
      if (failure === "NO_PATH") failure = problem;
      continue;
    }
    if (sc.selfSigned) return { ok: true, trust: sc.trust };
    if (below >= MAX_INTERMEDIATES) continue;
    const next = search(sc.cert, store, at, below + 1, new Set([...seen, sc]));
    if (next.ok) return next;
    if (failure === "NO_PATH") failure = next.code;
  }
  return { ok: false, code: failure };
}

export function validatePath(leaf: X509Certificate, at: Date, store: TrustStore): PathResult {
  let facts: CertFacts;
  try {
    facts = certFacts(leaf.raw);
  } catch {
    return { ok: false, code: "NO_PATH" };
  }
  if (!validAt(leaf, at)) return { ok: false, code: "CERT_TIME" };
  if (facts.basicConstraints?.ca) return { ok: false, code: "LEAF_IS_CA" };
  const ku = facts.keyUsage;
  if (!ku || !(ku.digitalSignature || ku.nonRepudiation)) return { ok: false, code: "KEY_USAGE" };
  return search(leaf, store, at, 0, new Set());
}
