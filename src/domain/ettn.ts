// AC16.1 (K16.1, ADR-0010 §5, N2): the ETTN is `cbc:UUID`, mandatory, GUID format. The pattern is
// GİB's own (UBL-TR_Common_Schematron.xml:225-227 UUIDCheck). The text is trimmed like every XML
// value (ADR-0010 §6) and kept in lower case, so two ETTNs differing only in case are one key.
const UUID = /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/;
const XML_SPACE = /^[ \t\r\n]+|[ \t\r\n]+$/g;

/** The canonical (trimmed, lower-case) ETTN, or `null` when the text is not one. */
export function normalizeEttn(text: string): string | null {
  const trimmed = text.replace(XML_SPACE, "");
  return UUID.test(trimmed) ? trimmed.toLowerCase() : null;
}
