// Test-only XAdES-BES signer in GİB's shape (ADR-0016 §9; docs/discovery/slice-23.md K23.1):
// enveloped, Signature in the first ext:ExtensionContent, C14N 1.0 #WithComments over SignedInfo,
// two references (URI="" + enveloped, and #SignedProperties). Options produce the broken variants
// the verifier must refuse. Never imported by src/ (the image has no tests/).
import { createHash, sign, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { C14nCanonicalization, findAncestorNs } from "xml-crypto";

const SIGNING_DIR = join(process.cwd(), "tests/fixtures/einvoice/signing");

const DS = "http://www.w3.org/2000/09/xmldsig#";
const XADES = "http://uri.etsi.org/01903/v1.3.2#";
const EXT = "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2";
const MORE = "http://www.w3.org/2001/04/xmldsig-more#";
const SHA256 = "http://www.w3.org/2001/04/xmlenc#sha256";
export const SHA1_DIGEST = "http://www.w3.org/2000/09/xmldsig#sha1";
export const RSA_SHA1 = "http://www.w3.org/2000/09/xmldsig#rsa-sha1";
const ECDSA_SHA384 = `${MORE}ecdsa-sha384`;
const RSA_SHA256 = `${MORE}rsa-sha256`;
const C14N_WITH_COMMENTS = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315#WithComments";
const ENVELOPED = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";

export type SignOptions = {
  key?: "rsa" | "ec";
  /** A certificate file in SIGNING_DIR; defaults to the key's own test leaf. */
  cert?: string;
  /** null leaves SigningTime out. */
  signingTime?: string | null;
  signatureMethod?: string;
  digestMethod?: string;
  docRefUri?: string;
  extraReference?: boolean;
};

/** ADR-0016 §9: the file SIGNATURE_TEST_ROOT_FILE names; its digest is test-root.sha256. */
export const TEST_ROOT_FILE = join(SIGNING_DIR, "test-root.pem");

export const fixtureFile = (name: string) => readFileSync(join(SIGNING_DIR, name));
const fixtureCert = (name: string) => new X509Certificate(fixtureFile(name));

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const hashOf = (uri: string) => /sha(1|256|384|512)$/.exec(uri)?.[0] ?? "sha256";

function digest(uri: string, data: string | Buffer): string {
  return createHash(hashOf(uri)).update(data).digest("base64");
}

function signatureXml(o: Required<Omit<SignOptions, "cert" | "key">>, cert: X509Certificate) {
  const ref = (attrs: string, transforms: string) =>
    `<ds:Reference ${attrs}>${transforms}<ds:DigestMethod Algorithm="${o.digestMethod}"/><ds:DigestValue></ds:DigestValue></ds:Reference>`;
  const env = `<ds:Transforms><ds:Transform Algorithm="${ENVELOPED}"/></ds:Transforms>`;
  const extra = o.extraReference ? ref('URI="#SignedProperties_1"', "") : "";
  const time =
    o.signingTime === null ? "" : `<xades:SigningTime>${o.signingTime}</xades:SigningTime>`;
  const issuer = cert.issuer.split("\n").reverse().join(", ");
  return (
    `<ds:Signature xmlns:ds="${DS}" Id="Signature_1"><ds:SignedInfo>` +
    `<ds:CanonicalizationMethod Algorithm="${C14N_WITH_COMMENTS}"/>` +
    `<ds:SignatureMethod Algorithm="${o.signatureMethod}"/>` +
    ref(`URI="${o.docRefUri}"`, env) +
    ref('Type="http://uri.etsi.org/01903#SignedProperties" URI="#SignedProperties_1"', "") +
    `${extra}</ds:SignedInfo><ds:SignatureValue></ds:SignatureValue>` +
    `<ds:KeyInfo><ds:X509Data><ds:X509Certificate>${cert.raw.toString("base64")}</ds:X509Certificate></ds:X509Data></ds:KeyInfo>` +
    `<ds:Object><xades:QualifyingProperties xmlns:xades="${XADES}" Target="#Signature_1">` +
    `<xades:SignedProperties Id="SignedProperties_1"><xades:SignedSignatureProperties>${time}` +
    `<xades:SigningCertificate><xades:Cert><xades:CertDigest><ds:DigestMethod Algorithm="${SHA256}"/>` +
    `<ds:DigestValue>${digest(SHA256, cert.raw)}</ds:DigestValue></xades:CertDigest>` +
    `<xades:IssuerSerial><ds:X509IssuerName>${esc(issuer)}</ds:X509IssuerName>` +
    `<ds:X509SerialNumber>${BigInt(`0x${cert.serialNumber}`).toString()}</ds:X509SerialNumber>` +
    `</xades:IssuerSerial></xades:Cert></xades:SigningCertificate>` +
    `</xades:SignedSignatureProperties></xades:SignedProperties></xades:QualifyingProperties></ds:Object></ds:Signature>`
  );
}

function setText(el: Element, value: string): void {
  el.appendChild(el.ownerDocument.createTextNode(value));
}

/** Signs `xml` (a UBL Invoice with an ext:ExtensionContent) and returns the signed text. */
export function signInvoice(xml: string, opts: SignOptions = {}): string {
  const doc = signedDocument(xml, opts);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(doc.documentElement)}`;
}

const SLOT = /(<ext:ExtensionContent>)[\s\S]*?(<\/ext:ExtensionContent>)/;

/**
 * Signs like `signInvoice` but keeps every byte outside the first ext:ExtensionContent, so a test's
 * own bytes (declaration, trailing newline) survive. SigningTime defaults to the invoice's
 * IssueDate at 10:20 Istanbul time, inside ADR-0016 §1's range. Throws without that slot.
 */
export function signInPlace(xml: string, opts: SignOptions = {}): string {
  if (!SLOT.test(xml)) throw new Error("signInPlace: no <ext:ExtensionContent> slot");
  const issued = /<cbc:IssueDate>(\d{4}-\d{2}-\d{2})<\/cbc:IssueDate>/.exec(xml)?.[1];
  const signingTime = issued === undefined ? undefined : `${issued}T10:20:00+03:00`;
  const doc = signedDocument(xml, { signingTime, ...opts });
  const signature = doc.getElementsByTagNameNS(DS, "Signature")[0];
  if (!signature) throw new Error("signInPlace: no signature built");
  const text = new XMLSerializer().serializeToString(signature);
  return xml.replace(SLOT, (_, open: string, close: string) => `${open}${text}${close}`);
}

function signedDocument(xml: string, opts: SignOptions): Document {
  const key = opts.key ?? "rsa";
  const cert = fixtureCert(opts.cert ?? `test-leaf-${key}.pem`);
  const o = {
    signingTime: opts.signingTime === undefined ? "2026-11-20T10:20:00+03:00" : opts.signingTime,
    signatureMethod: opts.signatureMethod ?? (key === "ec" ? ECDSA_SHA384 : RSA_SHA256),
    digestMethod: opts.digestMethod ?? SHA256,
    docRefUri: opts.docRefUri ?? "",
    extraReference: opts.extraReference ?? false,
  };
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const slot = doc.getElementsByTagNameNS(EXT, "ExtensionContent")[0];
  if (!slot) throw new Error("signInvoice: no ext:ExtensionContent");
  while (slot.firstChild) slot.removeChild(slot.firstChild);

  // Enveloped transform: the document digest is taken with the Signature absent.
  const c14n = new C14nCanonicalization();
  // URI="" is the whole document: a processing instruction outside the root is covered too.
  const docDigest = digest(o.digestMethod, c14n.process(doc, {}));
  const sigDoc = new DOMParser().parseFromString(signatureXml(o, cert), "text/xml");
  const signature = doc.importNode(sigDoc.documentElement, true) as Element;
  slot.appendChild(signature);

  const props = doc.getElementsByTagNameNS(XADES, "SignedProperties")[0] as Element;
  const propsCanon = c14n.process(props, {
    ancestorNamespaces: findAncestorNs(doc, "//*[@Id='SignedProperties_1']"),
  });
  const digestValues = Array.from(signature.getElementsByTagNameNS(DS, "DigestValue"));
  const [docValue, propsValue, extraValue] = digestValues;
  setText(docValue as Element, docDigest);
  setText(propsValue as Element, digest(o.digestMethod, propsCanon));
  if (o.extraReference) setText(extraValue as Element, digest(o.digestMethod, propsCanon));

  const signedInfo = signature.getElementsByTagNameNS(DS, "SignedInfo")[0] as Element;
  const infoCanon = c14n.process(signedInfo, {
    ancestorNamespaces: findAncestorNs(doc, "//*[local-name(.)='SignedInfo']"),
  });
  const privateKey = fixtureFile(`test-leaf-${key}.key`);
  const value = sign(
    hashOf(o.signatureMethod),
    Buffer.from(infoCanon, "utf8"),
    key === "ec" ? { key: privateKey, dsaEncoding: "ieee-p1363" } : privateKey,
  );
  const signatureValue = signature.getElementsByTagNameNS(DS, "SignatureValue")[0] as Element;
  setText(signatureValue, value.toString("base64"));
  return doc;
}
