// ADR-0010 §5–§7: read-only navigation over the safe parser's tree. UBL elements are matched by
// namespace and local name, so a foreign element that borrows a UBL name is never read.
import type { XmlElement } from "./safe-parse";

const CBC = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";
const CAC = "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2";

/** `cac:Name` / `cbc:Name`: a step is a prefix and a local name. */
export type Step = `${"cac" | "cbc"}:${string}`;

function matches(element: XmlElement, step: Step): boolean {
  const [prefix, local] = step.split(":") as ["cac" | "cbc", string];
  return element.local === local && element.uri === (prefix === "cac" ? CAC : CBC);
}

/** Every element reached by following `steps` from `from`, in document order. */
export function all(from: XmlElement, ...steps: Step[]): XmlElement[] {
  return steps.reduce<XmlElement[]>(
    (level, step) => level.flatMap((e) => e.children.filter((c) => matches(c, step))),
    [from],
  );
}

export const first = (from: XmlElement, ...steps: Step[]): XmlElement | undefined =>
  all(from, ...steps)[0];

/** Text of the first match, or undefined when the element is absent. */
export const textAt = (from: XmlElement, ...steps: Step[]): string | undefined =>
  first(from, ...steps)?.text;

/** Every value of an unprefixed attribute anywhere under `from` (e.g. every `currencyID`). */
export function attributeValues(from: XmlElement, name: string): string[] {
  const own = from.attrs[name];
  const below = from.children.flatMap((c) => attributeValues(c, name));
  return own === undefined ? below : [own, ...below];
}

const XML_TRIM = /^[ \t\n\r]+|[ \t\n\r]+$/g;
export const trimXml = (text: string) => text.replace(XML_TRIM, "");

const ID_SCHEMES = ["VKN", "TCKN"];

/** ADR-0010 §6: trimmed `Party/PartyIdentification/ID` values whose `schemeID` is VKN or TCKN. */
export function taxIdCandidates(party: XmlElement | undefined): string[] {
  if (!party) return [];
  return all(party, "cac:Party", "cac:PartyIdentification", "cbc:ID")
    .filter((id) => ID_SCHEMES.includes(trimXml(id.attrs.schemeID ?? "")))
    .map((id) => trimXml(id.text));
}

/** ADR-0010 §6: PartyName/Name; else Person FirstName + " " + FamilyName; else null. */
export function partyName(party: XmlElement | undefined): string | null {
  if (!party) return null;
  const name = textAt(party, "cac:Party", "cac:PartyName", "cbc:Name");
  if (name !== undefined) return trimXml(name);
  const person = first(party, "cac:Party", "cac:Person");
  if (!person) return null;
  const given = textAt(person, "cbc:FirstName");
  const family = textAt(person, "cbc:FamilyName");
  if (given === undefined && family === undefined) return null;
  return trimXml(`${trimXml(given ?? "")} ${trimXml(family ?? "")}`);
}

/** A TaxSubtotal's scheme code and percent text, as written. */
type Subtotal = { element: XmlElement; code: string; percent: string };
export function subtotals(total: XmlElement): Subtotal[] {
  return all(total, "cac:TaxSubtotal").map((element) => ({
    element,
    code: textAt(element, "cac:TaxCategory", "cac:TaxScheme", "cbc:TaxTypeCode") ?? "",
    percent: textAt(element, "cbc:Percent") ?? "",
  }));
}
