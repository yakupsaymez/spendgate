// ADR-0016 §5: the verifier's own DOM (xmldom), parsed strictly: any warning or error from the
// second parser is a refusal, so input it would silently "repair" is never verified.
import { DOMParser } from "@xmldom/xmldom";

export const DS_NS = "http://www.w3.org/2000/09/xmldsig#";
export const XADES_NS = "http://uri.etsi.org/01903/v1.3.2#";

/** null when xmldom reports anything at all, or produces no document element. */
export function parseStrict(xml: string): Document | null {
  let reported = false;
  try {
    const doc = new DOMParser({
      errorHandler: () => {
        reported = true;
      },
    }).parseFromString(xml, "text/xml");
    return reported || doc.documentElement == null ? null : doc;
  } catch {
    return null;
  }
}

export function childElements(parent: Element, ns: string, local: string): Element[] {
  const out: Element[] = [];
  for (let node = parent.firstChild; node; node = node.nextSibling) {
    if (node.nodeType !== 1) continue;
    const el = node as Element;
    if (el.namespaceURI === ns && el.localName === local) out.push(el);
  }
  return out;
}

/** ds:Signature elements not nested in another ds:Signature (counter-signatures are nested). */
export function topLevelSignatures(doc: Document): Element[] {
  const all = Array.from(doc.getElementsByTagNameNS(DS_NS, "Signature"));
  return all.filter((sig) => {
    for (let p = sig.parentNode; p && p.nodeType === 1; p = p.parentNode) {
      const el = p as Element;
      if (el.namespaceURI === DS_NS && el.localName === "Signature") return false;
    }
    return true;
  });
}

/** How many elements carry `value` in an Id, ID or id attribute (xml-crypto's id attributes). */
export function idCount(doc: Document, value: string): number {
  let count = 0;
  const all = doc.getElementsByTagName("*");
  for (let i = 0; i < all.length; i++) {
    const el = all.item(i) as Element;
    for (let j = 0; j < el.attributes.length; j++) {
      const attr = el.attributes.item(j) as Attr;
      const local = attr.localName ?? attr.name;
      if ((local === "Id" || local === "ID" || local === "id") && attr.value === value) count++;
    }
  }
  return count;
}
