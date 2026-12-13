import { type Extraction, extractionSchema } from "../contracts/documents";
import { validateExtraction } from "../domain/document";
import type { ExtractionResult } from "./llm/extractor";

type Validation = ReturnType<typeof validateExtraction>;

/**
 * The side-effect-free part of the SYSTEM step (Q3, ADR-0002 §7): untrusted extractor output →
 * Zod → domain arithmetic, with an e-Fatura cause ahead of the arithmetic gate (ADR-0010 §11).
 * The duplicate gate needs the database and stays with the caller (`applyDuplicateGate`).
 * Shared by `persistExtraction` and the evaluation harness (AC17.1), so both judge alike.
 */
export type GateOutcome =
  | { kind: "PARSE_FAILED"; cause: string }
  | {
      kind: "VALIDATED";
      data: Extraction;
      contentReason: Validation["reason"];
      lines: Validation["lines"];
    };

export function gateExtraction(result: ExtractionResult, xmlCauseCount = 0): GateOutcome {
  const parsed = result.ok ? extractionSchema.safeParse(result.raw) : null;
  if (!parsed?.success) {
    return { kind: "PARSE_FAILED", cause: result.ok ? "SCHEMA_INVALID" : result.reason };
  }
  const { reason, lines } = validateExtraction(parsed.data);
  const contentReason = xmlCauseCount > 0 ? "UNSUPPORTED_CONTENT" : reason;
  return { kind: "VALIDATED", data: parsed.data, contentReason, lines };
}
