// ADR-0016 §1, §4, §6: the pure step between the signature verifier (src/server/einvoice/signature)
// and the document row. No crypto, no clock: the verdict and the IssueDate text arrive as input.
import { QUARANTINE_REASONS, type QuarantineReason } from "../contracts/documents";

/** ADR-0016 §4–§5: document and signature integrity or structure. */
const SIGNATURE_INVALID_CODES = [
  "PARSER",
  "PROFILE",
  "WRAPPING",
  "SIGNING_TIME",
  "SIGNING_TIME_RANGE",
  "SIGNING_CERTIFICATE",
  "WEAK_ALGORITHM",
  "DIGEST_MISMATCH",
  "SIGNATURE_MISMATCH",
] as const;
type SignatureInvalidCode = (typeof SIGNATURE_INVALID_CODES)[number];

/** ADR-0016 §2: the signature holds, the path to a pinned root does not. */
const SIGNATURE_UNTRUSTED_CODES = [
  "NO_PATH",
  "CERT_TIME",
  "NOT_CA",
  "PATH_LENGTH",
  "KEY_USAGE",
  "LEAF_IS_CA",
] as const;
export type SignatureUntrustedCode = (typeof SIGNATURE_UNTRUSTED_CODES)[number];

export type SignatureTrustClass = "PRODUCTION" | "TEST";
type Signer = { name: string | null; id: string | null; certSerial: string };
type SignedAt = { signingTime: Date; signingTimeNoOffset: boolean };

/** The verifier's verdict; SIGNING_TIME_RANGE is never produced there, only here. */
export type SignatureVerdictInput =
  | { status: "MISSING" }
  | { status: "INVALID"; code: Exclude<SignatureInvalidCode, "SIGNING_TIME_RANGE"> }
  | ({ status: "UNTRUSTED"; code: SignatureUntrustedCode; signer: Signer } & SignedAt)
  | ({ status: "VALID"; trust: SignatureTrustClass; signer: Signer } & SignedAt);

/** ADR-0016 §4 (AC23.6): the UI note a quarantined signature gets; null for VALID. */
export type SignatureNoteGroup =
  | "TAMPERED"
  | "WEAK_ALGORITHM"
  | "STRUCTURE"
  | "UNTRUSTED"
  | "MISSING";

type SignatureCause = SignatureInvalidCode | SignatureUntrustedCode | "SIGNING_TIME_NO_OFFSET";

export type SignatureJudgement = {
  status: "VALID" | "INVALID" | "UNTRUSTED" | "MISSING";
  /** Only on VALID (CHECK `documents_signature_trust_valid_only`). */
  trust: SignatureTrustClass | null;
  signer: Signer | null;
  /** Audit `after` codes: the detail code first, then SIGNING_TIME_NO_OFFSET. */
  causes: SignatureCause[];
  noteGroup: SignatureNoteGroup | null;
  /** INVALID, UNTRUSTED and MISSING → QUARANTINED (SIGNATURE_INVALID). */
  quarantine: boolean;
};

const ISSUE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
const istanbulDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Day number of a `YYYY-MM-DD` calendar date, or null when it is not a real date. */
function dayNumber(text: string): number | null {
  const m = ISSUE_DATE.exec(text);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(ms);
  return back === text ? ms / DAY_MS : null;
}

/** ADR-0016 §1: `IssueDate − 1 ≤ SigningTime ≤ IssueDate + 7`, both as Europe/Istanbul days. */
export function signingTimeInRange(
  signingTime: Date,
  issueDate: string,
): "IN_RANGE" | "OUT_OF_RANGE" | "NO_DATE" {
  const issued = dayNumber(issueDate);
  if (issued === null) return "NO_DATE";
  const signed = dayNumber(istanbulDay.format(signingTime));
  if (signed === null) return "NO_DATE";
  const diff = signed - issued;
  return diff >= -1 && diff <= 7 ? "IN_RANGE" : "OUT_OF_RANGE";
}

const TAMPERED: readonly string[] = ["DIGEST_MISMATCH", "SIGNATURE_MISMATCH"];

function invalidGroup(code: string | undefined): SignatureNoteGroup {
  if (code !== undefined && TAMPERED.includes(code)) return "TAMPERED";
  return code === "WEAK_ALGORITHM" ? "WEAK_ALGORITHM" : "STRUCTURE";
}

/**
 * ADR-0016 §4: the note group of a stored row, from its status and the audited detail codes
 * (`after.signature.causes`, detail code first). No group is stored, so the UI note is derived
 * here; an INVALID row without a known code still gets the STRUCTURE note, never none.
 */
export function signatureNoteGroup(
  status: string,
  causes: readonly string[],
): SignatureNoteGroup | null {
  if (status === "MISSING" || status === "UNTRUSTED") return status;
  return status === "INVALID" ? invalidGroup(causes[0]) : null;
}

/**
 * ADR-0016 §1, §4: the verdict plus the SigningTime–IssueDate range. A range failure is INVALID
 * even over UNTRUSTED (integrity before trust). An unreadable IssueDate skips the range: that row
 * is PARSE_FAILED, which outranks SIGNATURE_INVALID.
 */
export function judgeSignature(
  verdict: SignatureVerdictInput,
  issueDate: string | null,
): SignatureJudgement {
  if (verdict.status === "MISSING") {
    return {
      status: "MISSING",
      trust: null,
      signer: null,
      causes: [],
      noteGroup: "MISSING",
      quarantine: true,
    };
  }
  if (verdict.status === "INVALID") {
    const { code } = verdict;
    return {
      status: "INVALID",
      trust: null,
      signer: null,
      causes: [code],
      noteGroup: invalidGroup(code),
      quarantine: true,
    };
  }
  const offset: SignatureCause[] = verdict.signingTimeNoOffset ? ["SIGNING_TIME_NO_OFFSET"] : [];
  const { signer } = verdict;
  if (issueDate !== null && signingTimeInRange(verdict.signingTime, issueDate) === "OUT_OF_RANGE") {
    return {
      status: "INVALID",
      trust: null,
      signer,
      causes: ["SIGNING_TIME_RANGE", ...offset],
      noteGroup: "STRUCTURE",
      quarantine: true,
    };
  }
  if (verdict.status === "UNTRUSTED") {
    return {
      status: "UNTRUSTED",
      trust: null,
      signer,
      causes: [verdict.code, ...offset],
      noteGroup: "UNTRUSTED",
      quarantine: true,
    };
  }
  return {
    status: "VALID",
    trust: verdict.trust,
    signer,
    causes: offset,
    noteGroup: null,
    quarantine: false,
  };
}

/** ADR-0016 §4 (ADR-0002 §7 widened): the first reason in QUARANTINE_REASONS order wins. */
export function pickQuarantineReason(
  reasons: readonly (QuarantineReason | null)[],
): QuarantineReason | null {
  return QUARANTINE_REASONS.find((r) => reasons.includes(r)) ?? null;
}
