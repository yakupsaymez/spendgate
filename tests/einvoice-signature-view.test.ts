// ADR-0016 §4, §8 (AC23.6, AC23.7; PRODUCT SG4–SG6, R1): what the staff detail and the approver
// link reveal about a document's signature. The note group is derived from the stored status and
// the audited `after.signature.causes`; an 11-digit signer id is masked on both; the certificate
// serial never reaches the approver; NOT_CHECKED documents carry no signature at all.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { documents } from "../src/db/schema";
import { signatureNoteGroup } from "../src/domain/einvoice-signature";
import { twoLineInvoice } from "./fixtures";
import { freshEttn, withKeys } from "./fixtures/einvoice/keys";
import { RSA_SHA1, SHA1_DIGEST } from "./fixtures/einvoice/signing/sign";
import { EINVOICE_FIXTURES } from "./fixtures/einvoice/synthetic";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();

const TEMEL = readFileSync(join(EINVOICE_FIXTURES, "temel-satis.xml"), "utf8");
let seq = 0;
const fresh = () => {
  seq += 1;
  const invoiceNo = `SGF2026002310${String(seq).padStart(3, "0")}`;
  return withKeys(TEMEL, { invoiceNo, ettn: freshEttn() });
};

type SignArg = Parameters<typeof s.uploadFile>[3];
async function uploadXml(sign?: SignArg): Promise<string> {
  const res = await s.uploadFile(
    new File([fresh()], `gorunum-${seq}.xml`),
    undefined,
    undefined,
    sign,
  );
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}
const signatureOf = async (id: string) =>
  ((await s.detail(id)) as unknown as { signature: unknown }).signature;

describe("staff detail — VALID", () => {
  it("shows a 10-digit signer id unmasked, with trust and certificate serial", async () => {
    const id = await uploadXml();
    expect(await signatureOf(id)).toEqual({
      status: "VALID",
      trust: "TEST",
      signerName: "SpendGate Test Tedarikçi A.Ş.",
      signerId: "9000000001",
      signerCertSerial: "2FBF13756EB36099",
      noteGroup: null,
      causes: [],
    });
  });

  // The EC leaf (serialNumber 10000000146) chains to the separate EC test root, which the upload
  // trust store does not hold: it is UNTRUSTED, and the signer is still shown (SG6).
  it("masks an 11-digit signer id (owner correction 2: the desk masks too)", async () => {
    const id = await uploadXml({ key: "ec" });
    const sig = await signatureOf(id);
    expect(sig).toMatchObject({
      status: "UNTRUSTED",
      signerName: "Deneme İmzalayan",
      signerId: "100******46",
      signerCertSerial: "517ED808EA3CDDE5",
    });
    expect(JSON.stringify(sig)).not.toContain("10000000146");
  });
});

describe("staff detail — quarantined signatures carry their note group and codes", () => {
  it("TAMPERED for a changed byte", async () => {
    const id = await uploadXml({ tamper: ["1950.15", "1950.16"] });
    expect(await signatureOf(id)).toEqual({
      status: "INVALID",
      trust: null,
      signerName: null,
      signerId: null,
      signerCertSerial: null,
      noteGroup: "TAMPERED",
      causes: ["DIGEST_MISMATCH"],
    });
  });

  it("WEAK_ALGORITHM for SHA-1", async () => {
    const id = await uploadXml({ signatureMethod: RSA_SHA1, digestMethod: SHA1_DIGEST });
    expect(await signatureOf(id)).toMatchObject({
      status: "INVALID",
      noteGroup: "WEAK_ALGORITHM",
      causes: ["WEAK_ALGORITHM"],
    });
  });

  it("STRUCTURE for a missing SigningTime", async () => {
    const id = await uploadXml({ signingTime: null });
    expect(await signatureOf(id)).toMatchObject({
      status: "INVALID",
      noteGroup: "STRUCTURE",
      causes: ["SIGNING_TIME"],
    });
  });

  it("UNTRUSTED for a rogue root, with the signer shown", async () => {
    const id = await uploadXml({ cert: "leaf-rogue.pem" });
    const sig = (await signatureOf(id)) as Record<string, unknown>;
    expect(sig).toMatchObject({ status: "UNTRUSTED", trust: null, noteGroup: "UNTRUSTED" });
    expect(sig.causes).toEqual(["NO_PATH"]);
  });

  it("MISSING for an unsigned XML", async () => {
    const id = await uploadXml(false);
    expect(await signatureOf(id)).toEqual({
      status: "MISSING",
      trust: null,
      signerName: null,
      signerId: null,
      signerCertSerial: null,
      noteGroup: "MISSING",
      causes: [],
    });
  });
});

describe("NOT_CHECKED (PDF)", () => {
  it("carries no signature on the detail", async () => {
    const pdf = await s.uploadOk(output(twoLineInvoice(5_000)));
    expect(await signatureOf(pdf.id)).toBeNull();
  });
});

describe("approver view", () => {
  /** Only a VALID document reaches the approver; `signerId` stands in for an 11-digit TCKN signer. */
  async function approverSignature(signerId?: string) {
    const id = await uploadXml();
    if (signerId) {
      await s.h.conn.db.update(documents).set({ signerId }).where(eq(documents.id, id));
    }
    await s.setEnvelope(10_000_000, "2026-11");
    const token = await s.submitOk(id);
    const res = await s.approval().$get({ param: { token } });
    expect(res.status).toBe(200);
    return ((await res.json()) as unknown as { signature: unknown }).signature;
  }

  it("shows status, trust and signer, never the certificate serial", async () => {
    const sig = await approverSignature();
    expect(sig).toEqual({
      status: "VALID",
      trust: "TEST",
      signerName: "SpendGate Test Tedarikçi A.Ş.",
      signerId: "9000000001",
    });
  });

  it("masks an 11-digit signer id", async () => {
    const sig = await approverSignature("10000000146");
    expect(sig).toMatchObject({ signerId: "100******46" });
    expect(JSON.stringify(sig)).not.toContain("10000000146");
    expect(sig).not.toHaveProperty("signerCertSerial");
  });

  it("is null for a PDF document", async () => {
    const pdf = await s.uploadOk(output(twoLineInvoice(5_000)));
    await s.setEnvelope(10_000_000, "2026-11");
    const token = await s.submitOk(pdf.id);
    const res = await s.approval().$get({ param: { token } });
    expect(((await res.json()) as unknown as { signature: unknown }).signature).toBeNull();
  });
});

describe("signatureNoteGroup (status + audited causes)", () => {
  it.each([
    ["VALID", [], null],
    ["VALID", ["SIGNING_TIME_NO_OFFSET"], null],
    ["NOT_CHECKED", [], null],
    ["MISSING", [], "MISSING"],
    ["UNTRUSTED", ["CERT_TIME"], "UNTRUSTED"],
    ["INVALID", ["SIGNATURE_MISMATCH"], "TAMPERED"],
    ["INVALID", ["DIGEST_MISMATCH"], "TAMPERED"],
    ["INVALID", ["WEAK_ALGORITHM"], "WEAK_ALGORITHM"],
    ["INVALID", ["SIGNING_TIME_RANGE", "SIGNING_TIME_NO_OFFSET"], "STRUCTURE"],
    ["INVALID", ["PARSER"], "STRUCTURE"],
    // An audit row without codes (or an unknown code) still gets a note, never none.
    ["INVALID", [], "STRUCTURE"],
    ["INVALID", ["SOMETHING_NEW"], "STRUCTURE"],
  ] as const)("%s %j → %s", (status, causes, group) => {
    expect(signatureNoteGroup(status, causes)).toBe(group);
  });
});
