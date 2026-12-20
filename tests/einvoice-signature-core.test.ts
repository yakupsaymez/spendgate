import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTrustStore } from "../src/server/einvoice/signature/chain";
import { DS_NS, parseStrict, topLevelSignatures } from "../src/server/einvoice/signature/dom";
import { loadPinnedRoots } from "../src/server/einvoice/signature/roots";
import { verifyInvoiceSignature } from "../src/server/einvoice/signature/verify";
import {
  parseSigningTime,
  type VerifyOptions,
  verifyEnvelopedXades,
} from "../src/server/einvoice/signature/xades";
import { EINVOICE_FIXTURES } from "./fixtures/einvoice/synthetic.ts";

// ADR-0016, discovery "Kanıt sınırı": VALID against a real KamuSM root is proven only at the core,
// on GİB's 4_KULLANICI_ACMA.xml (root ProcessUserAccount, so never an upload). GİB's invoice
// samples were edited after signing: 1_TEMEL_FATURA.xml is the real-source INVALID.

const SIGNATURE_DIR = join(process.cwd(), "src/server/einvoice/signature");
const production = createTrustStore(
  loadPinnedRoots(join(SIGNATURE_DIR, "roots"), join(SIGNATURE_DIR, "test-certs.sha256")).map(
    (der) => ({ der, trust: "PRODUCTION" as const }),
  ),
);
const opts: VerifyOptions = { store: production, receivedAt: new Date("2026-12-20T09:00:00Z") };
const SIGNED_AT = new Date("2013-06-19T08:03:48.830Z");

const kullanici = readFileSync(join(EINVOICE_FIXTURES, "signing/gib/4_KULLANICI_ACMA.xml"), "utf8");

function core(xml: string, options: VerifyOptions = opts) {
  const doc = parseStrict(xml);
  if (!doc) throw new Error("fixture does not parse");
  const [signature] = topLevelSignatures(doc);
  if (!signature) throw new Error("fixture has no signature");
  return verifyEnvelopedXades(xml, signature, options);
}

function once(text: string, from: string, to: string): string {
  expect(text.split(from)).toHaveLength(2);
  return text.replace(from, to);
}

describe("signature core on GİB's real Mali Mühür sample", () => {
  it("chains 4_KULLANICI_ACMA.xml to Kurumsal Kök S1 at its SigningTime → VALID", () => {
    const result = core(kullanici);
    expect(result).toMatchObject({
      status: "VALID",
      trust: "PRODUCTION",
      signer: { name: "e-Fatura Deneme A.Ş.", id: "9999999999" },
      signingTime: SIGNED_AT,
    });
    if (result.status !== "VALID") return;
    expect(BigInt(`0x${result.signer.certSerial}`)).toBe(662936601706n);
  });

  it("ignores the counter-signature nested in UnsignedProperties", () => {
    const doc = parseStrict(kullanici);
    expect(doc?.getElementsByTagNameNS(DS_NS, "Signature")).toHaveLength(2);
    expect(doc && topLevelSignatures(doc)).toHaveLength(1);
  });

  it("is UNTRUSTED (NO_PATH) when the store lacks KamuSM (AC23.3)", () => {
    const empty = createTrustStore([]);
    expect(core(kullanici, { ...opts, store: empty })).toMatchObject({
      status: "UNTRUSTED",
      code: "NO_PATH",
    });
  });

  it("is INVALID (DIGEST_MISMATCH) after one changed byte (AC23.2)", () => {
    const tampered = once(kullanici, "<oa:LogicalID>9999999999<", "<oa:LogicalID>9999999998<");
    expect(core(tampered)).toEqual({ status: "INVALID", code: "DIGEST_MISMATCH" });
  });

  it("is INVALID (SIGNATURE_MISMATCH) when only the SignatureValue changed", () => {
    const tampered = once(kullanici, ">TDkVTu0i5al", ">TDkVTu0i5aM");
    expect(core(tampered)).toEqual({ status: "INVALID", code: "SIGNATURE_MISMATCH" });
  });

  it("is INVALID (SIGNING_TIME) when SigningTime is over 5 minutes after the receive time", () => {
    const early = { ...opts, receivedAt: new Date(SIGNED_AT.getTime() - 5 * 60_000 - 1) };
    expect(core(kullanici, early)).toEqual({ status: "INVALID", code: "SIGNING_TIME" });
    const skew = { ...opts, receivedAt: new Date(SIGNED_AT.getTime() - 5 * 60_000) };
    expect(core(kullanici, skew).status).toBe("VALID");
  });

  it("refuses the whole sample at invoice level: its root is not an Invoice", () => {
    const bytes = new TextEncoder().encode(kullanici);
    expect(verifyInvoiceSignature(bytes, opts)).toEqual({ status: "INVALID", code: "PARSER" });
  });

  it("finds GİB's 1_TEMEL_FATURA.xml edited after signing → INVALID (DIGEST_MISMATCH)", () => {
    const bytes = readFileSync(join(EINVOICE_FIXTURES, "gib/1_TEMEL_FATURA.xml"));
    expect(verifyInvoiceSignature(bytes, opts)).toEqual({
      status: "INVALID",
      code: "DIGEST_MISMATCH",
    });
  });
});

describe("SigningTime parsing (ADR-0016 §1)", () => {
  const explicit = (iso: string) => ({ at: new Date(iso), noOffset: false });
  const istanbul = (iso: string) => ({ at: new Date(iso), noOffset: true });

  it("reads xsd:dateTime with an offset or Z, fractions included", () => {
    expect(parseSigningTime("2013-06-19T11:03:48.830+03:00")).toEqual({
      at: SIGNED_AT,
      noOffset: false,
    });
    expect(parseSigningTime(" 2026-11-20T07:20:00Z ")).toEqual(explicit("2026-11-20T07:20:00Z"));
  });

  it("truncates a 7-digit .NET fraction to milliseconds", () => {
    expect(parseSigningTime("2026-12-20T10:00:00.1234567+03:00")).toEqual(
      explicit("2026-12-20T07:00:00.123Z"),
    );
    expect(parseSigningTime("2026-12-20T10:00:00.9999999")).toEqual(
      istanbul("2026-12-20T07:00:00.999Z"),
    );
  });

  it("reads a time without offset as Europe/Istanbul local time, by date", () => {
    expect(parseSigningTime("2026-11-20T10:20:00")).toEqual(istanbul("2026-11-20T07:20:00Z"));
    // Before 2016-09-07 Istanbul kept winter (+02:00) and summer (+03:00) time.
    expect(parseSigningTime("2015-01-15T10:00:00")).toEqual(istanbul("2015-01-15T08:00:00Z"));
    expect(parseSigningTime("2015-07-15T10:00:00")).toEqual(istanbul("2015-07-15T07:00:00Z"));
    expect(parseSigningTime("2016-11-15T10:00:00")).toEqual(istanbul("2016-11-15T07:00:00Z"));
  });

  it("refuses an impossible date or offset and free text", () => {
    for (const text of [
      "2026-02-30T10:20:00+03:00",
      "2026-11-20T24:00:00Z",
      "2026-11-20T10:20:00+15:00",
      "2026-11-20T10:20:00+03:60",
      "20 Kasım 2026",
      "",
    ]) {
      expect(parseSigningTime(text), text).toBeNull();
    }
  });
});

describe("strict second parser (ADR-0016 §5)", () => {
  it("returns null on anything xmldom reports", () => {
    expect(parseStrict("<a><b></a>")).toBeNull();
    expect(parseStrict("<a x='1' x='2'/>")).toBeNull();
    expect(parseStrict("not xml")).toBeNull();
    expect(parseStrict("<a/>")).not.toBeNull();
  });
});
