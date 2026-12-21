// ADR-0016 §1, §4, §6: the pure step between the signature verifier and the document row.
import { describe, expect, it } from "vitest";
import {
  judgeSignature,
  pickQuarantineReason,
  type SignatureVerdictInput,
  signingTimeInRange,
} from "../src/domain/einvoice-signature";

const signer = { name: "ACME A.S.", id: "1234567890", certSerial: "0a1b" };
const at = (iso: string) => ({ signingTime: new Date(iso), signingTimeNoOffset: false });
const valid = (
  iso: string,
  trust: "PRODUCTION" | "TEST" = "PRODUCTION",
): SignatureVerdictInput => ({
  status: "VALID",
  trust,
  signer,
  ...at(iso),
});

describe("signingTimeInRange (ADR-0016 §1: Istanbul day, IssueDate −1 … +7)", () => {
  it("accepts the same Istanbul day and both edges", () => {
    expect(signingTimeInRange(new Date("2026-12-20T10:00:00Z"), "2026-12-20")).toBe("IN_RANGE");
    expect(signingTimeInRange(new Date("2026-12-19T12:00:00Z"), "2026-12-20")).toBe("IN_RANGE");
    expect(signingTimeInRange(new Date("2026-12-27T20:59:59Z"), "2026-12-20")).toBe("IN_RANGE");
  });

  it("refuses two days before and eight days after", () => {
    expect(signingTimeInRange(new Date("2026-12-18T12:00:00Z"), "2026-12-20")).toBe("OUT_OF_RANGE");
    expect(signingTimeInRange(new Date("2026-12-28T12:00:00Z"), "2026-12-20")).toBe("OUT_OF_RANGE");
  });

  it("counts the day in Istanbul, not UTC", () => {
    // 21:30Z on the 27th is 00:30 on the 28th in Istanbul: day +8.
    expect(signingTimeInRange(new Date("2026-12-27T21:30:00Z"), "2026-12-20")).toBe("OUT_OF_RANGE");
    // 21:30Z on the 18th is 00:30 on the 19th in Istanbul: day −1.
    expect(signingTimeInRange(new Date("2026-12-18T21:30:00Z"), "2026-12-20")).toBe("IN_RANGE");
  });

  it("uses the summer offset before 2016-09-07", () => {
    // 2015-07-01 Istanbul was +03:00: 21:30Z is 00:30 on the 2nd.
    expect(signingTimeInRange(new Date("2015-07-08T21:30:00Z"), "2015-07-01")).toBe("OUT_OF_RANGE");
    // 2015-01-10 Istanbul was +02:00: 21:30Z is 23:30, still the 8th → day +7.
    expect(signingTimeInRange(new Date("2015-01-08T21:30:00Z"), "2015-01-01")).toBe("IN_RANGE");
  });

  it("has no answer for an unreadable IssueDate", () => {
    for (const bad of [
      "",
      "2026-13-01",
      "2026-02-30",
      "20261220",
      "2026-12-20T00:00:00",
      " 2026-12-20",
    ]) {
      expect(signingTimeInRange(new Date("2026-12-20T10:00:00Z"), bad), bad).toBe("NO_DATE");
    }
  });
});

describe("judgeSignature (ADR-0016 §4)", () => {
  it("VALID in range keeps trust and signer and needs no quarantine", () => {
    expect(judgeSignature(valid("2026-12-20T10:00:00Z", "TEST"), "2026-12-20")).toEqual({
      status: "VALID",
      trust: "TEST",
      signer,
      causes: [],
      noteGroup: null,
      quarantine: false,
    });
  });

  it("VALID out of range is INVALID SIGNING_TIME_RANGE, keeps the signer, drops trust", () => {
    expect(judgeSignature(valid("2026-12-10T10:00:00Z"), "2026-12-20")).toEqual({
      status: "INVALID",
      trust: null,
      signer,
      causes: ["SIGNING_TIME_RANGE"],
      noteGroup: "STRUCTURE",
      quarantine: true,
    });
  });

  it("UNTRUSTED out of range is INVALID: integrity before trust", () => {
    const verdict: SignatureVerdictInput = {
      status: "UNTRUSTED",
      code: "NO_PATH",
      signer,
      ...at("2027-01-10T10:00:00Z"),
    };
    expect(judgeSignature(verdict, "2026-12-20")).toMatchObject({
      status: "INVALID",
      causes: ["SIGNING_TIME_RANGE"],
    });
  });

  it("UNTRUSTED in range keeps its code and signer", () => {
    const verdict: SignatureVerdictInput = {
      status: "UNTRUSTED",
      code: "CERT_TIME",
      signer,
      ...at("2026-12-20T10:00:00Z"),
    };
    expect(judgeSignature(verdict, "2026-12-20")).toEqual({
      status: "UNTRUSTED",
      trust: null,
      signer,
      causes: ["CERT_TIME"],
      noteGroup: "UNTRUSTED",
      quarantine: true,
    });
  });

  it("an unreadable IssueDate leaves the verdict as it is (the row fails elsewhere)", () => {
    expect(judgeSignature(valid("2020-01-01T00:00:00Z"), null)).toMatchObject({ status: "VALID" });
    expect(judgeSignature(valid("2020-01-01T00:00:00Z"), "nope")).toMatchObject({
      status: "VALID",
    });
  });

  it("an offset-less SigningTime is audited as SIGNING_TIME_NO_OFFSET", () => {
    const verdict = { ...valid("2026-12-20T07:00:00Z"), signingTimeNoOffset: true };
    expect(judgeSignature(verdict, "2026-12-20").causes).toEqual(["SIGNING_TIME_NO_OFFSET"]);
    const late = { ...valid("2026-12-01T07:00:00Z"), signingTimeNoOffset: true };
    expect(judgeSignature(late, "2026-12-20").causes).toEqual([
      "SIGNING_TIME_RANGE",
      "SIGNING_TIME_NO_OFFSET",
    ]);
  });

  it("MISSING has no signer, no causes and its own note", () => {
    expect(judgeSignature({ status: "MISSING" }, "2026-12-20")).toEqual({
      status: "MISSING",
      trust: null,
      signer: null,
      causes: [],
      noteGroup: "MISSING",
      quarantine: true,
    });
  });

  it("splits INVALID notes: tampering, weak algorithm, structure (AC23.6)", () => {
    const group = (code: string) =>
      judgeSignature({ status: "INVALID", code } as SignatureVerdictInput, "2026-12-20").noteGroup;
    expect(group("DIGEST_MISMATCH")).toBe("TAMPERED");
    expect(group("SIGNATURE_MISMATCH")).toBe("TAMPERED");
    expect(group("WEAK_ALGORITHM")).toBe("WEAK_ALGORITHM");
    for (const code of ["PARSER", "PROFILE", "WRAPPING", "SIGNING_TIME", "SIGNING_CERTIFICATE"]) {
      expect(group(code), code).toBe("STRUCTURE");
    }
  });

  it("an INVALID verdict carries its code and no signer", () => {
    expect(judgeSignature({ status: "INVALID", code: "WRAPPING" }, "2026-12-20")).toEqual({
      status: "INVALID",
      trust: null,
      signer: null,
      causes: ["WRAPPING"],
      noteGroup: "STRUCTURE",
      quarantine: true,
    });
  });
});

describe("pickQuarantineReason (ADR-0016 §4: PARSE_FAILED > SIGNATURE_INVALID > …)", () => {
  it("returns the first reason in priority order, or null", () => {
    expect(pickQuarantineReason([null, null])).toBeNull();
    expect(pickQuarantineReason(["UNSUPPORTED_CONTENT", "SIGNATURE_INVALID"])).toBe(
      "SIGNATURE_INVALID",
    );
    expect(pickQuarantineReason(["SIGNATURE_INVALID", "PARSE_FAILED"])).toBe("PARSE_FAILED");
    expect(pickQuarantineReason(["DUPLICATE_CONFLICT", null, "ARITHMETIC_MISMATCH"])).toBe(
      "ARITHMETIC_MISMATCH",
    );
    expect(pickQuarantineReason(["DUPLICATE_CONFLICT", "SIGNATURE_INVALID"])).toBe(
      "SIGNATURE_INVALID",
    );
  });
});
