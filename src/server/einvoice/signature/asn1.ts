// ADR-0016 §2, §7: the certificate facts Node's X509Certificate does not expose. Its `keyUsage`
// is the extended key usage list, and it has no basicConstraints pathLen; both are read here from
// the DER. A minimal reader for the parts of a certificate SpendGate needs, nothing more.

type Tlv = { tag: number; start: number; end: number };

const OID_KEY_USAGE = "551d0f"; // 2.5.29.15
const OID_BASIC_CONSTRAINTS = "551d13"; // 2.5.29.19
const OID_COMMON_NAME = "550403"; // 2.5.4.3
const OID_SERIAL_NUMBER = "550405"; // 2.5.4.5

function read(der: Uint8Array, pos: number): Tlv {
  if (pos + 2 > der.length) throw new Error("DER: truncated header");
  const tag = der[pos] as number;
  let len = der[pos + 1] as number;
  let start = pos + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 4 || start + n > der.length) throw new Error("DER: bad length");
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + (der[start + i] as number);
    start += n;
  }
  const end = start + len;
  if (end > der.length) throw new Error("DER: truncated value");
  return { tag, start, end };
}

function children(der: Uint8Array, parent: Tlv): Tlv[] {
  const out: Tlv[] = [];
  for (let pos = parent.start; pos < parent.end; ) {
    const tlv = read(der, pos);
    out.push(tlv);
    pos = tlv.end;
  }
  return out;
}

function hex(der: Uint8Array, tlv: Tlv): string {
  return Buffer.from(der.subarray(tlv.start, tlv.end)).toString("hex");
}

function text(der: Uint8Array, tlv: Tlv): string {
  const bytes = Buffer.from(der.subarray(tlv.start, tlv.end));
  if (tlv.tag === 0x1e) return bytes.swap16().toString("utf16le"); // BMPString
  if (tlv.tag === 0x14) return bytes.toString("latin1"); // T61String, as Latin-1
  return bytes.toString("utf8"); // UTF8String, PrintableString, IA5String
}

export type CertFacts = {
  /** null when the certificate has no keyUsage extension. */
  keyUsage: { digitalSignature: boolean; nonRepudiation: boolean } | null;
  /** null when the certificate has no basicConstraints extension. */
  basicConstraints: { ca: boolean; pathLen: number | null } | null;
  commonName: string | null;
  /** The subject's serialNumber attribute (VKN or TCKN in KamuSM certificates). */
  subjectSerialNumber: string | null;
};

function extensions(der: Uint8Array, tbs: Tlv[]): Map<string, Tlv> {
  const found = new Map<string, Tlv>();
  const wrapper = tbs.find((t) => t.tag === 0xa3);
  if (!wrapper) return found;
  const [list] = children(der, wrapper);
  if (!list) return found;
  for (const ext of children(der, list)) {
    const parts = children(der, ext);
    const oid = parts[0];
    const value = parts[parts.length - 1];
    if (oid?.tag !== 0x06 || value?.tag !== 0x04) throw new Error("DER: bad extension");
    found.set(hex(der, oid), value);
  }
  return found;
}

function keyUsage(der: Uint8Array, value: Tlv | undefined): CertFacts["keyUsage"] {
  if (!value) return null;
  const bits = read(der, value.start);
  if (bits.tag !== 0x03 || bits.end - bits.start < 1) throw new Error("DER: bad keyUsage");
  const first = bits.end - bits.start > 1 ? (der[bits.start + 1] as number) : 0;
  return { digitalSignature: (first & 0x80) !== 0, nonRepudiation: (first & 0x40) !== 0 };
}

function basicConstraints(der: Uint8Array, value: Tlv | undefined): CertFacts["basicConstraints"] {
  if (!value) return null;
  const seq = read(der, value.start);
  if (seq.tag !== 0x30) throw new Error("DER: bad basicConstraints");
  let ca = false;
  let pathLen: number | null = null;
  for (const part of children(der, seq)) {
    if (part.tag === 0x01) ca = der[part.start] !== 0;
    else if (part.tag === 0x02) pathLen = Number.parseInt(hex(der, part), 16);
  }
  return { ca, pathLen };
}

function subjectAttributes(der: Uint8Array, name: Tlv): Map<string, string> {
  const found = new Map<string, string>();
  for (const rdn of children(der, name)) {
    for (const atv of children(der, rdn)) {
      const [oid, value] = children(der, atv);
      if (oid?.tag === 0x06 && value) found.set(hex(der, oid), text(der, value));
    }
  }
  return found;
}

/** Throws on a certificate this reader cannot walk; callers treat that as a malformed input. */
export function certFacts(der: Uint8Array): CertFacts {
  const cert = read(der, 0);
  const [tbsTlv] = children(der, cert);
  if (cert.tag !== 0x30 || tbsTlv?.tag !== 0x30) throw new Error("DER: not a certificate");
  const tbs = children(der, tbsTlv);
  const offset = tbs[0]?.tag === 0xa0 ? 1 : 0; // explicit version
  const subject = tbs[offset + 4];
  if (subject?.tag !== 0x30) throw new Error("DER: no subject");
  const exts = extensions(der, tbs);
  const attrs = subjectAttributes(der, subject);
  return {
    keyUsage: keyUsage(der, exts.get(OID_KEY_USAGE)),
    basicConstraints: basicConstraints(der, exts.get(OID_BASIC_CONSTRAINTS)),
    commonName: attrs.get(OID_COMMON_NAME) ?? null,
    subjectSerialNumber: attrs.get(OID_SERIAL_NUMBER) ?? null,
  };
}
