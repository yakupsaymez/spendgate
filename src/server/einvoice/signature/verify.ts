// ADR-0016 §5: the e-Fatura signature check. The same bytes pass the Slice 15 safe parser first;
// then exactly one top-level ds:Signature must sit in GİB's fixed slot, and the reference that
// verified must be the whole UBL Invoice the application reads. No network, no clock (§1, §11).
import { safeParseXml } from "../safe-parse";
import { parseStrict, topLevelSignatures } from "./dom";
import { type SignatureVerdict, type VerifyOptions, verifyEnvelopedXades } from "./xades";

const UBL_INVOICE_NS = "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2";
const UBL_EXT_NS = "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2";
// Invoice/UBLExtensions/UBLExtension/ExtensionContent/Signature, innermost first.
const SLOT: readonly (readonly [string, string])[] = [
  [UBL_EXT_NS, "ExtensionContent"],
  [UBL_EXT_NS, "UBLExtension"],
  [UBL_EXT_NS, "UBLExtensions"],
  [UBL_INVOICE_NS, "Invoice"],
];

const utf8 = new TextDecoder("utf-8", { fatal: true });

function inSlot(signature: Element, doc: Document): boolean {
  let node: Node | null = signature.parentNode;
  for (const [ns, local] of SLOT) {
    if (node?.nodeType !== 1) return false;
    const el = node as Element;
    if (el.namespaceURI !== ns || el.localName !== local) return false;
    node = el.parentNode;
  }
  return node === doc;
}

/** The verified URI="" reference must re-parse to a UBL Invoice root (AC23.5). */
export function isUblInvoice(canonical: string): boolean {
  const root = parseStrict(canonical)?.documentElement;
  return root?.namespaceURI === UBL_INVOICE_NS && root.localName === "Invoice";
}

export function verifyInvoiceSignature(bytes: Uint8Array, opts: VerifyOptions): SignatureVerdict {
  if (!safeParseXml(bytes).ok) return { status: "INVALID", code: "PARSER" };
  let xml: string;
  try {
    xml = utf8.decode(bytes);
  } catch {
    return { status: "INVALID", code: "PARSER" };
  }
  const doc = parseStrict(xml);
  if (!doc) return { status: "INVALID", code: "PARSER" };
  const signatures = topLevelSignatures(doc);
  if (signatures.length === 0) return { status: "MISSING" };
  const [signature] = signatures;
  if (signatures.length > 1 || !signature || !inSlot(signature, doc)) {
    return { status: "INVALID", code: "PROFILE" };
  }
  return verifyEnvelopedXades(xml, signature, opts, isUblInvoice);
}
