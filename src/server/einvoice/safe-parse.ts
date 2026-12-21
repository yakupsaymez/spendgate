// ADR-0010 §2–§5: the only way e-Fatura XML bytes become a tree. Pure and in memory: no DTD,
// no entity beyond the five predefined ones, no I/O. A reject here is a 413/415 with no row,
// no stored file and no LLM call.
import { SaxesParser } from "saxes";
import { MAX_EINVOICE_XML_BYTES } from "../../contracts/documents";
import { isXmlCandidate } from "../../domain/file-signature";

const UBL_INVOICE_NS = "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2";
const MAX_XML_DEPTH = 32;
// ADR-0010 §4 width limits: largest GİB Invoice 291 elements, densest line 48 elements (500 lines
// ≈ 24k), most attributes on one element 12. Counted before the element object is built.
const MAX_XML_ELEMENTS = 50_000;
const MAX_XML_ATTRIBUTES = 256;
// Embedded payloads (GİB puts the base64 XSLT here) are neither stored nor decoded (ADR-0010 §5).
const SKIPPED_TEXT = "EmbeddedDocumentBinaryObject";

export type XmlElement = {
  local: string;
  uri: string;
  /** Attributes by qualified name as written (UBL's own attributes carry no prefix). */
  attrs: Readonly<Record<string, string>>;
  /** Direct text and CDATA of this element, untrimmed. */
  text: string;
  children: XmlElement[];
};

export type XmlRejectReason =
  | "TOO_LARGE"
  | "NOT_XML"
  | "NOT_UTF8"
  | "ENCODING_DECLARED"
  | "DOCTYPE"
  | "MALFORMED"
  | "TOO_DEEP"
  | "TOO_MANY_NODES"
  | "TOO_MANY_ATTRS"
  | "NOT_UBL_INVOICE";

export type SafeParse =
  | { ok: true; root: XmlElement }
  | { ok: false; status: 413 | 415; reason: XmlRejectReason };

class Reject extends Error {
  constructor(readonly reason: XmlRejectReason) {
    super(reason);
  }
}

const decoder = new TextDecoder("utf-8", { fatal: true });

function decodeUtf8(bytes: Uint8Array): string {
  try {
    return decoder.decode(bytes); // also drops a leading UTF-8 BOM
  } catch {
    throw new Reject("NOT_UTF8");
  }
}

function buildTree(xml: string): XmlElement {
  const parser = new SaxesParser({ xmlns: true });
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;
  let elements = 0;
  let attributes = 0;

  parser.on("xmldecl", (decl) => {
    if (decl.encoding !== undefined && decl.encoding.toUpperCase() !== "UTF-8") {
      throw new Reject("ENCODING_DECLARED");
    }
  });
  // saxes emits this once the whole declaration is read (saxes.js:813-821): the internal subset
  // is held as raw text (≤ 5 MiB) but never processed, so no entity is defined or expanded.
  parser.on("doctype", () => {
    throw new Reject("DOCTYPE");
  });
  parser.on("opentagstart", () => {
    if (stack.length + 1 > MAX_XML_DEPTH) throw new Reject("TOO_DEEP");
    if (++elements > MAX_XML_ELEMENTS) throw new Reject("TOO_MANY_NODES");
    attributes = 0;
  });
  parser.on("attribute", () => {
    if (++attributes > MAX_XML_ATTRIBUTES) throw new Reject("TOO_MANY_ATTRS");
  });
  parser.on("opentag", (tag) => {
    const attrs: Record<string, string> = {};
    for (const attr of Object.values(tag.attributes)) attrs[attr.name] = attr.value;
    const element: XmlElement = { local: tag.local, uri: tag.uri, attrs, text: "", children: [] };
    const parent = stack.at(-1);
    if (parent) parent.children.push(element);
    else root = element;
    stack.push(element);
  });
  const addText = (text: string) => {
    const current = stack.at(-1);
    if (current && current.local !== SKIPPED_TEXT) current.text += text;
  };
  parser.on("text", addText);
  parser.on("cdata", addText);
  parser.on("closetag", () => {
    stack.pop();
  });
  // Processing instructions (xml-stylesheet included) and comments have no handler: ignored.
  parser.on("error", () => {
    throw new Reject("MALFORMED");
  });

  parser.write(xml).close();
  if (root === null) throw new Reject("MALFORMED");
  return root;
}

/** ADR-0010 §2–§5, in order: size → candidate → UTF-8 → parse (encoding, DOCTYPE, depth) → root. */
export function safeParseXml(bytes: Uint8Array): SafeParse {
  if (bytes.length > MAX_EINVOICE_XML_BYTES) return { ok: false, status: 413, reason: "TOO_LARGE" };
  try {
    if (!isXmlCandidate(bytes)) throw new Reject("NOT_XML");
    const root = buildTree(decodeUtf8(bytes));
    if (root.local !== "Invoice" || root.uri !== UBL_INVOICE_NS)
      throw new Reject("NOT_UBL_INVOICE");
    return { ok: true, root };
  } catch (error) {
    if (error instanceof Reject) return { ok: false, status: 415, reason: error.reason };
    throw error;
  }
}
