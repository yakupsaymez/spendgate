import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { SignatureTrustClass as Trust } from "../src/domain/einvoice-signature";
import { createTrustStore } from "../src/server/einvoice/signature/chain";
import { parseStrict, topLevelSignatures } from "../src/server/einvoice/signature/dom";
import { isUblInvoice, verifyInvoiceSignature } from "../src/server/einvoice/signature/verify";
import { type VerifyOptions, verifyEnvelopedXades } from "../src/server/einvoice/signature/xades";
import {
  fixtureFile,
  RSA_SHA1,
  SHA1_DIGEST,
  type SignOptions,
  signInvoice,
} from "./fixtures/einvoice/signing/sign.ts";
import { EINVOICE_FIXTURES } from "./fixtures/einvoice/synthetic.ts";

// AC23.1–AC23.5 at verifier level, on temel-satis.xml signed at run time by the test leaves.
// The test root is TEST trust (ADR-0016 §9); the EC chain stands in for P-384 KamuSM roots.

const base = readFileSync(join(EINVOICE_FIXTURES, "temel-satis.xml"), "utf8");
const at = (file: string, trust: Trust) => ({ der: fixtureFile(file), trust });
const store = createTrustStore([
  at("test-root.pem", "TEST"),
  at("test-ec-root.pem", "PRODUCTION"),
  at("test-ec-sub.pem", "PRODUCTION"),
  at("test-ec-sub2.pem", "PRODUCTION"),
  at("test-nonca-sub.pem", "TEST"),
]);
const opts: VerifyOptions = { store, receivedAt: new Date("2026-11-20T08:00:00Z") };

const check = (xml: string, options: VerifyOptions = opts) =>
  verifyInvoiceSignature(new TextEncoder().encode(xml), options);
const signed = (o: SignOptions = {}) => signInvoice(base, o);

function once(text: string, from: string, to: string): string {
  expect(text.split(from)).toHaveLength(2);
  return text.replace(from, to);
}

const invalid = (code: string) => ({ status: "INVALID", code });
const untrusted = (code: string) => ({ status: "UNTRUSTED", code });

describe("AC23.1 valid signatures", () => {
  it("RSA leaf under the test root → VALID with TEST trust and the signer", () => {
    expect(check(signed())).toMatchObject({
      status: "VALID",
      trust: "TEST",
      signer: { name: "SpendGate Test Tedarikçi A.Ş.", id: "9000000001" },
      signingTime: new Date("2026-11-20T07:20:00Z"),
    });
  });

  it("P-384 leaf → sub-root → root with ecdsa-sha384 → VALID", () => {
    expect(check(signed({ key: "ec" }))).toMatchObject({
      status: "VALID",
      trust: "PRODUCTION",
      signer: { name: "Deneme İmzalayan", id: "10000000146" },
    });
  });
});

describe("AC23.2 tampering", () => {
  it("one changed byte in the invoice → INVALID (DIGEST_MISMATCH)", () => {
    const xml = once(
      signed(),
      '<cbc:PriceAmount currencyID="TRY">150.00<',
      '<cbc:PriceAmount currencyID="TRY">150.01<',
    );
    expect(check(xml)).toEqual(invalid("DIGEST_MISMATCH"));
  });

  it("a changed SigningTime (signed property) → INVALID (DIGEST_MISMATCH)", () => {
    const xml = once(signed(), "2026-11-20T10:20:00+03:00", "2026-11-20T10:21:00+03:00");
    expect(check(xml)).toEqual(invalid("DIGEST_MISMATCH"));
  });
});

describe("AC23.3 path validation → UNTRUSTED", () => {
  const cases: [string, SignOptions, string][] = [
    ["a root outside the store", { cert: "leaf-rogue.pem" }, "NO_PATH"],
    ["an issuer without the CA flag", { cert: "leaf-under-nonca.pem" }, "NOT_CA"],
    ["a sub-root over its pathLen", { key: "ec", cert: "leaf-under-sub2.pem" }, "PATH_LENGTH"],
    ["a leaf without signing key usage", { cert: "leaf-no-sign-usage.pem" }, "KEY_USAGE"],
    ["a leaf that is a CA", { cert: "leaf-is-ca.pem" }, "LEAF_IS_CA"],
    [
      "a SigningTime before the leaf is valid",
      { signingTime: "2025-12-31T23:59:59Z" },
      "CERT_TIME",
    ],
  ];
  for (const [label, o, code] of cases) {
    it(`${label} → ${code}`, () => {
      expect(check(signed(o))).toMatchObject(untrusted(code));
    });
  }

  it("the same document is VALID once its root is in the store, so the signature itself held", () => {
    const withRogue = createTrustStore([at("rogue-root.pem", "TEST")]);
    expect(check(signed({ cert: "leaf-rogue.pem" }), { ...opts, store: withRogue }).status).toBe(
      "VALID",
    );
  });
});

describe("AC23.4 missing signature", () => {
  it("an unsigned invoice → MISSING", () => {
    expect(check(base)).toEqual({ status: "MISSING" });
  });
});

describe("AC23.5 WRAPPING defence (the signed reference must be the UBL Invoice)", () => {
  // Profile checks stop every wrapping variant the test signer can build first, so the last line
  // of defence is tested directly on canonical text.
  const UBL = "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2";

  it("accepts only a UBL Invoice root", () => {
    expect(isUblInvoice(`<Invoice xmlns="${UBL}"><a/></Invoice>`)).toBe(true);
    expect(isUblInvoice(`<x:Invoice xmlns:x="${UBL}"/>`)).toBe(true);
  });

  it("refuses a wrong namespace, another root and text that does not parse", () => {
    for (const text of [
      "<Invoice/>",
      `<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"/>`,
      `<ApplicationResponse xmlns="${UBL}"/>`,
      `<Wrapper><Invoice xmlns="${UBL}"/></Wrapper>`,
      `<Invoice xmlns="${UBL}">`,
      "",
    ]) {
      expect(isUblInvoice(text), text).toBe(false);
    }
  });

  it("a coversDocument refusal → INVALID (WRAPPING), after the crypto passed", () => {
    const xml = signed();
    const doc = parseStrict(xml);
    const [signature] = doc ? topLevelSignatures(doc) : [];
    if (!signature) throw new Error("no signature");
    expect(verifyEnvelopedXades(xml, signature, opts, () => true).status).toBe("VALID");
    expect(verifyEnvelopedXades(xml, signature, opts, () => false)).toEqual(invalid("WRAPPING"));
  });
});

describe("AC23.5 wrapping and profile", () => {
  it('a document reference that is not URI="" → INVALID (PROFILE)', () => {
    expect(check(signed({ docRefUri: "#SignedProperties_1" }))).toEqual(invalid("PROFILE"));
  });

  it("a third reference → INVALID (PROFILE)", () => {
    expect(check(signed({ extraReference: true }))).toEqual(invalid("PROFILE"));
  });

  it("a second top-level signature → INVALID (PROFILE)", () => {
    const xml = signed();
    const sig = xml.slice(xml.indexOf("<ds:Signature"), xml.indexOf("</ds:Signature>") + 15);
    const doubled = once(
      xml,
      "</ext:UBLExtensions>",
      `<ext:UBLExtension><ext:ExtensionContent>${sig}</ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>`,
    );
    expect(check(doubled)).toEqual(invalid("PROFILE"));
  });

  it("the signature outside GİB's slot → INVALID (PROFILE)", () => {
    const xml = signed();
    const sig = xml.slice(xml.indexOf("<ds:Signature"), xml.indexOf("</ds:Signature>") + 15);
    const moved = once(
      xml.replace(sig, ""),
      "<cbc:UBLVersionID>",
      `<cbc:Note>${sig}</cbc:Note><cbc:UBLVersionID>`,
    );
    expect(check(moved)).toEqual(invalid("PROFILE"));
  });

  it("a second element carrying the SignedProperties Id → INVALID (PROFILE)", () => {
    const xml = once(
      signed(),
      "<cbc:UBLVersionID>",
      '<cbc:Note Id="SignedProperties_1">x</cbc:Note><cbc:UBLVersionID>',
    );
    expect(check(xml)).toEqual(invalid("PROFILE"));
  });

  it("input the safe parser refuses never reaches the library → INVALID (PARSER)", () => {
    const doctype = once(signed(), "<Invoice", "<!DOCTYPE Invoice><Invoice");
    expect(check(doctype)).toEqual(invalid("PARSER"));
  });
});

describe("algorithms and signed properties (ADR-0016 §1, §3)", () => {
  it("rsa-sha1 or a SHA-1 digest → INVALID (WEAK_ALGORITHM)", () => {
    expect(check(signed({ signatureMethod: RSA_SHA1 }))).toEqual(invalid("WEAK_ALGORITHM"));
    expect(check(signed({ digestMethod: SHA1_DIGEST }))).toEqual(invalid("WEAK_ALGORITHM"));
  });

  it("an unknown signature method → INVALID (PROFILE)", () => {
    const xml = signed();
    const swapped = once(xml, "xmldsig-more#rsa-sha256", "xmldsig-more#rsa-md5");
    expect(check(swapped)).toEqual(invalid("PROFILE"));
  });

  it("an RSA method over an EC leaf → INVALID (PROFILE)", () => {
    const xml = signed({ key: "ec" });
    expect(check(once(xml, "ecdsa-sha384", "rsa-sha384"))).toEqual(invalid("PROFILE"));
  });

  it("no SigningTime → INVALID (SIGNING_TIME)", () => {
    expect(check(signed({ signingTime: null }))).toEqual(invalid("SIGNING_TIME"));
  });

  it("SigningTime up to 5 minutes after receipt passes, beyond it fails", () => {
    const xml = signed({ signingTime: "2026-11-20T08:05:00Z" });
    expect(check(xml).status).toBe("VALID");
    const later = signed({ signingTime: "2026-11-20T08:05:01Z" });
    expect(check(later)).toEqual(invalid("SIGNING_TIME"));
  });

  it("an explicit offset is reported as such", () => {
    expect(check(signed())).toMatchObject({ status: "VALID", signingTimeNoOffset: false });
  });

  it("a SigningTime without offset → VALID, read as Istanbul time and flagged", () => {
    expect(check(signed({ signingTime: "2026-11-20T10:20:00" }))).toMatchObject({
      status: "VALID",
      signingTime: new Date("2026-11-20T07:20:00Z"),
      signingTimeNoOffset: true,
    });
    // The Istanbul reading feeds the 5-minute rule: 11:05:01 local is 08:05:01Z.
    const later = signed({ signingTime: "2026-11-20T11:05:01" });
    expect(check(later)).toEqual(invalid("SIGNING_TIME"));
  });

  it("a CertDigest that matches no KeyInfo certificate → INVALID (SIGNING_CERTIFICATE)", () => {
    const xml = signed();
    const leaf = fixtureFile("test-leaf-rsa.pem").toString("utf8");
    const other = fixtureFile("leaf-rogue.pem").toString("utf8");
    const b64 = (pem: string) => pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
    expect(check(once(xml, b64(leaf), b64(other)))).toEqual(invalid("SIGNING_CERTIFICATE"));
  });
});
