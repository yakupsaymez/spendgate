// ADR-0016 §1–§5: one enveloped XAdES-BES signature, checked against GİB's profile, verified with
// only the SigningCertificate leaf as key, then chained to the store at SigningTime. Any document
// type: the e-Fatura specifics (location, signed root) are in verify.ts.
import { createHash, X509Certificate } from "node:crypto";
import { SignedXml } from "xml-crypto";
import {
  C14N_METHODS,
  DIGEST_METHODS,
  ENVELOPED,
  judge,
  restrictAlgorithms,
  SIGNATURE_METHODS,
} from "./algorithms";
import { certFacts } from "./asn1";
import { type Trust, type TrustStore, type UntrustedCode, validatePath } from "./chain";
import { childElements, DS_NS, idCount, XADES_NS } from "./dom";

type InvalidCode =
  | "PARSER"
  | "PROFILE"
  | "WRAPPING"
  | "SIGNING_TIME"
  | "SIGNING_CERTIFICATE"
  | "WEAK_ALGORITHM"
  | "DIGEST_MISMATCH"
  | "SIGNATURE_MISMATCH";

type Signer = { name: string | null; id: string | null; certSerial: string };

export type SignatureVerdict =
  | { status: "MISSING" }
  | { status: "INVALID"; code: InvalidCode }
  | ({ status: "UNTRUSTED"; code: UntrustedCode; signer: Signer } & SignedAt)
  | ({ status: "VALID"; trust: Trust; signer: Signer } & SignedAt);

/** `signingTimeNoOffset`: SigningTime carried no offset and was read as Istanbul time (§1). */
type SignedAt = { signingTime: Date; signingTimeNoOffset: boolean };

export type VerifyOptions = { store: TrustStore; receivedAt: Date };

const SIGNED_PROPERTIES_TYPE = "http://uri.etsi.org/01903#SignedProperties";
const MAX_FUTURE_MS = 5 * 60 * 1000; // §1: clock skew allowed past the receive time
// xsd:dateTime; the offset is optional (§1: without one, Europe/Istanbul local time).
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;

class Refusal extends Error {
  constructor(readonly code: InvalidCode) {
    super(code);
  }
}

function only(parent: Element, ns: string, local: string, code: InvalidCode = "PROFILE"): Element {
  const found = childElements(parent, ns, local);
  if (found.length !== 1) throw new Refusal(code);
  return found[0] as Element;
}

function algorithm(el: Element, allowed: Readonly<Record<string, unknown>>): string {
  const uri = el.getAttribute("Algorithm");
  const verdict = judge(uri, allowed);
  if (verdict !== "OK") throw new Refusal(verdict);
  return uri as string;
}

function transforms(ref: Element): string[] {
  const wrappers = childElements(ref, DS_NS, "Transforms");
  if (wrappers.length > 1) throw new Refusal("PROFILE");
  if (wrappers.length === 0) return [];
  const list = childElements(wrappers[0] as Element, DS_NS, "Transform");
  if (list.length === 0) throw new Refusal("PROFILE");
  return list.map((t) => t.getAttribute("Algorithm") ?? "");
}

const ISTANBUL = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Istanbul",
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

/** Istanbul's UTC offset in ms at `utcMs` (from tz data: +02:00/+03:00 before 2016-09-07). */
function istanbulOffsetMs(utcMs: number): number {
  const p = Object.fromEntries(ISTANBUL.formatToParts(utcMs).map((x) => [x.type, Number(x.value)]));
  const wall = Date.UTC(p.year ?? 0, (p.month ?? 1) - 1, p.day, p.hour, p.minute, p.second);
  return wall - (utcMs - (((utcMs % 1000) + 1000) % 1000));
}

type SigningTime = { at: Date; noOffset: boolean };

/**
 * xsd:dateTime. Without an offset the time is read as Europe/Istanbul local time and flagged
 * (§1). Fractions past milliseconds are truncated; parsing never goes through `Date(string)`.
 */
export function parseSigningTime(text: string): SigningTime | null {
  const m = DATE_TIME.exec(text.trim());
  if (!m) return null;
  const [y = 0, mo = 0, d = 0, h = 0, mi = 0, s = 0] = m.slice(1, 7).map(Number);
  if (h > 23 || mi > 59 || s > 59) return null;
  // Date.UTC would roll 2013-02-30 over to March; the written day must exist.
  const day = new Date(Date.UTC(y, mo - 1, d));
  if (day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d) return null;
  const ms = Number((m[7] ?? ".").slice(1).padEnd(3, "0").slice(0, 3));
  const wall = Date.UTC(y, mo - 1, d, h, mi, s, ms);
  const zone = m[8];
  if (zone === undefined) {
    // Two passes settle the offset in force at that wall time.
    let at = wall - istanbulOffsetMs(wall);
    at = wall - istanbulOffsetMs(at);
    return { at: new Date(at), noOffset: true };
  }
  let offsetMin = 0;
  if (zone !== "Z") {
    const oh = Number(zone.slice(1, 3));
    const om = Number(zone.slice(4, 6));
    if (om > 59 || oh * 60 + om > 14 * 60) return null; // xsd: −14:00…+14:00
    offsetMin = (zone[0] === "-" ? -1 : 1) * (oh * 60 + om);
  }
  return { at: new Date(wall - offsetMin * 60_000), noOffset: false };
}

type Profile = { docRef: Element; signedProps: Element };

function checkProfile(signature: Element): Profile {
  const signedInfo = only(signature, DS_NS, "SignedInfo");
  const c14n = only(signedInfo, DS_NS, "CanonicalizationMethod").getAttribute("Algorithm");
  if (c14n === null || !C14N_METHODS.has(c14n)) throw new Refusal("PROFILE");
  algorithm(only(signedInfo, DS_NS, "SignatureMethod"), SIGNATURE_METHODS);
  const refs = childElements(signedInfo, DS_NS, "Reference");
  if (refs.length !== 2) throw new Refusal("PROFILE");
  for (const ref of refs) algorithm(only(ref, DS_NS, "DigestMethod"), DIGEST_METHODS);
  const docRefs = refs.filter((r) => r.getAttribute("URI") === "" && !r.hasAttribute("Type"));
  const propRefs = refs.filter(
    (r) =>
      r.getAttribute("Type") === SIGNED_PROPERTIES_TYPE &&
      (r.getAttribute("URI") ?? "").startsWith("#"),
  );
  const docRef = docRefs[0];
  const propRef = propRefs[0];
  if (docRefs.length !== 1 || propRefs.length !== 1 || !docRef || !propRef) {
    throw new Refusal("PROFILE");
  }
  const dt = transforms(docRef);
  const docOk =
    dt[0] === ENVELOPED &&
    (dt.length === 1 || (dt.length === 2 && C14N_METHODS.has(dt[1] as string)));
  const pt = transforms(propRef);
  const propOk = pt.length === 0 || (pt.length === 1 && C14N_METHODS.has(pt[0] as string));
  if (!docOk || !propOk) throw new Refusal("PROFILE");

  const qualifying = childElements(signature, DS_NS, "Object").flatMap((o) =>
    childElements(o, XADES_NS, "QualifyingProperties"),
  );
  if (qualifying.length !== 1) throw new Refusal("PROFILE");
  const qp = qualifying[0] as Element;
  const target = qp.getAttribute("Target");
  if (target !== null && target !== `#${signature.getAttribute("Id") ?? ""}`) {
    throw new Refusal("PROFILE");
  }
  const signedProps = only(qp, XADES_NS, "SignedProperties");
  const id = (propRef.getAttribute("URI") as string).slice(1);
  if (id === "" || signedProps.getAttribute("Id") !== id) throw new Refusal("PROFILE");
  if (idCount(signature.ownerDocument, id) !== 1) throw new Refusal("PROFILE");
  return { docRef, signedProps };
}

function signingLeaf(signature: Element, ssp: Element): X509Certificate {
  const signingCert = only(ssp, XADES_NS, "SigningCertificate", "SIGNING_CERTIFICATE");
  const cert = childElements(signingCert, XADES_NS, "Cert")[0];
  if (!cert) throw new Refusal("SIGNING_CERTIFICATE");
  const certDigest = only(cert, XADES_NS, "CertDigest", "SIGNING_CERTIFICATE");
  const hash = DIGEST_METHODS[algorithm(only(certDigest, DS_NS, "DigestMethod"), DIGEST_METHODS)];
  const expected = (only(certDigest, DS_NS, "DigestValue").textContent ?? "").replace(/\s+/g, "");
  const serialText = only(
    only(cert, XADES_NS, "IssuerSerial", "SIGNING_CERTIFICATE"),
    DS_NS,
    "X509SerialNumber",
    "SIGNING_CERTIFICATE",
  ).textContent?.trim();

  const keyInfo = only(signature, DS_NS, "KeyInfo");
  const embedded = childElements(keyInfo, DS_NS, "X509Data").flatMap((d) =>
    childElements(d, DS_NS, "X509Certificate"),
  );
  for (const el of embedded) {
    const der = Buffer.from((el.textContent ?? "").replace(/\s+/g, ""), "base64");
    const actual = createHash(hash as string).update(der);
    if (actual.digest("base64") !== expected) continue;
    let leaf: X509Certificate;
    try {
      leaf = new X509Certificate(der);
    } catch {
      throw new Refusal("PROFILE");
    }
    // The CertDigest binds the leaf byte for byte; of IssuerSerial only the serial is compared,
    // since issuer names are written in several DN string forms (GİB: "CN=…, C=TR").
    if (!serialText || !/^\d+$/.test(serialText)) throw new Refusal("SIGNING_CERTIFICATE");
    if (BigInt(serialText) !== BigInt(`0x${leaf.serialNumber}`)) {
      throw new Refusal("SIGNING_CERTIFICATE");
    }
    return leaf;
  }
  throw new Refusal("SIGNING_CERTIFICATE");
}

/** Runs the library on the whole text; returns the canonical form of the URI="" reference. */
function verifyCrypto(
  xml: string,
  signature: Element,
  leaf: X509Certificate,
  docRef: Element,
): string {
  const signedInfo = only(signature, DS_NS, "SignedInfo");
  const method = only(signedInfo, DS_NS, "SignatureMethod").getAttribute("Algorithm") ?? "";
  if (leaf.publicKey.asymmetricKeyType !== SIGNATURE_METHODS[method]?.key) {
    throw new Refusal("PROFILE");
  }
  const sig = new SignedXml({ publicCert: leaf.publicKey, getCertFromKeyInfo: () => null });
  restrictAlgorithms(sig);
  let ok: boolean;
  try {
    sig.loadSignature(signature);
    ok = sig.checkSignature(xml);
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    const wrongValue = message.startsWith("invalid signature: the signature value");
    throw new Refusal(wrongValue ? "SIGNATURE_MISMATCH" : "PROFILE");
  }
  if (!ok) throw new Refusal("DIGEST_MISMATCH");
  const index = childElements(signedInfo, DS_NS, "Reference").indexOf(docRef);
  const canon = sig.getSignedReferences()[index];
  if (canon === undefined) throw new Refusal("PROFILE");
  return canon;
}

function signerOf(leaf: X509Certificate): Signer {
  const facts = certFacts(leaf.raw);
  return { name: facts.commonName, id: facts.subjectSerialNumber, certSerial: leaf.serialNumber };
}

/**
 * `xml` is the exact text `signature`'s document was parsed from. `coversDocument` sees the
 * canonical signed form of the URI="" reference before the path is built.
 */
export function verifyEnvelopedXades(
  xml: string,
  signature: Element,
  opts: VerifyOptions,
  coversDocument: (canonical: string) => boolean = () => true,
): SignatureVerdict {
  try {
    const { docRef, signedProps } = checkProfile(signature);
    const ssp = only(signedProps, XADES_NS, "SignedSignatureProperties");
    const timeEl = only(ssp, XADES_NS, "SigningTime", "SIGNING_TIME");
    const parsed = parseSigningTime(timeEl.textContent ?? "");
    if (!parsed) throw new Refusal("SIGNING_TIME");
    const { at: signingTime, noOffset: signingTimeNoOffset } = parsed;
    if (signingTime.getTime() > opts.receivedAt.getTime() + MAX_FUTURE_MS) {
      throw new Refusal("SIGNING_TIME");
    }
    const leaf = signingLeaf(signature, ssp);
    const canonical = verifyCrypto(xml, signature, leaf, docRef);
    if (!coversDocument(canonical)) throw new Refusal("WRAPPING");
    const signer = signerOf(leaf);
    const path = validatePath(leaf, signingTime, opts.store);
    const time = { signingTime, signingTimeNoOffset };
    if (!path.ok) return { status: "UNTRUSTED", code: path.code, signer, ...time };
    return { status: "VALID", trust: path.trust, signer, ...time };
  } catch (err) {
    // Fail closed: anything unexpected from the library or a certificate is a refusal, not a 500.
    return { status: "INVALID", code: err instanceof Refusal ? err.code : "PROFILE" };
  }
}
