import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { type Extraction, extractionSchema, normalizeInvoiceNo } from "../contracts/documents";
import { extractEinvoice } from "../server/einvoice/extract";
import { type GateOutcome, gateExtraction } from "../server/extraction-gate";
import type { ExtractionRequest, FakeScript } from "../server/llm/extractor";
import { invoiceText, renderDegradedPng, renderPdf } from "./synthetic-doc";

// Slice 17 set format (ROADMAP "Set kuralları"): every case names its origin and kind, its input
// and its oracle. An XML-paired oracle is the Slice 15 parser's output (AC17.2); a hand-labelled
// oracle is a JSON file in the extraction shape.

export const ORIGINS = ["synthetic", "synthetic-degraded", "gib-sample", "real"] as const;
export const KINDS = ["digital", "scan"] as const;
const FAIL_REASONS = [
  "TIMEOUT",
  "REFUSAL",
  "MAX_TOKENS",
  "MALFORMED_OUTPUT",
  "UNSUPPORTED_MEDIA",
  "PROVIDER_ERROR",
] as const satisfies readonly Extract<FakeScript, { kind: "fail" }>["reason"][];

const path = z.string().min(1);
const fields = z.record(z.string(), z.unknown());
const caseSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,64}$/),
    origin: z.enum(ORIGINS),
    kind: z.enum(KINDS),
    input: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("file"),
        path,
        mimeType: z.enum(["application/pdf", "image/png", "image/jpeg"]),
      }),
      z.object({ kind: z.literal("generated-pdf") }),
      z.object({ kind: z.literal("generated-png"), seed: z.int().nonnegative() }),
    ]),
    oracle: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("xml"), path }),
      z.object({ kind: z.literal("labels"), path }),
    ]),
    /** What FakeLLMAdapter answers for this case (CI); ignored by real adapters. */
    fake: z
      .discriminatedUnion("kind", [
        z.object({
          kind: z.literal("oracle"),
          patch: z
            .object({ fields: fields.optional(), lines: z.record(z.string(), fields).optional() })
            .optional(),
        }),
        z.object({ kind: z.literal("raw"), raw: z.unknown() }),
        z.object({ kind: z.literal("fail"), reason: z.enum(FAIL_REASONS) }),
      ])
      .optional(),
  })
  .refine(
    (c) => c.input.kind !== "generated-pdf" || c.kind === "digital",
    "generated-pdf is digital",
  )
  .refine((c) => c.input.kind !== "generated-png" || c.kind === "scan", "generated-png is a scan");

const manifestSchema = z
  .object({
    version: z.literal(1),
    /** The recipient the XML oracle checks (AC15.10); a test value is enough. */
    companyTaxId: z.string().regex(/^\d{10,11}$/),
    cases: z.array(caseSchema).min(1),
  })
  .refine((m) => new Set(m.cases.map((c) => c.id)).size === m.cases.length, "case ids are unique");

type CaseSpec = z.infer<typeof caseSchema>;

export class ManifestError extends Error {}

export type EvalCase = {
  id: string;
  origin: CaseSpec["origin"];
  kind: CaseSpec["kind"];
  request: ExtractionRequest;
  oracle: Extraction;
  /** What the shared gate makes of the oracle itself: the outcome a perfect reader gets. */
  expected: GateOutcome & { kind: "VALIDATED" };
  /** True when the input was rendered by synthetic-doc.ts (ASCII-only text). */
  generated: boolean;
  fake: FakeScript | undefined;
};

function oracleOf(spec: CaseSpec, dir: string, companyTaxId: string) {
  const file = resolve(dir, spec.oracle.path);
  if (spec.oracle.kind === "labels") {
    const labels = extractionSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
    if (!labels.success) throw new ManifestError(`case ${spec.id}: labels do not fit the schema`);
    return { oracle: labels.data, supplierName: null };
  }
  // AC17.2: only a clean mapping is an oracle. XML-only causes (PRECISION_UNSUPPORTED, profile,
  // type, recipient) and PARSE_FAILED are invisible to the LLM path, so such a case is refused.
  const out = extractEinvoice(readFileSync(file), companyTaxId);
  if (out.kind !== "MAPPED") throw new ManifestError(`case ${spec.id}: XML oracle is ${out.kind}`);
  if (out.causes.length > 0 || out.extraction === null) {
    const causes = out.causes.map((c) => c.cause).join(", ") || "no extraction";
    throw new ManifestError(`case ${spec.id}: XML oracle is not a clean mapping (${causes})`);
  }
  return { oracle: out.extraction, supplierName: out.einvoice.supplierName };
}

function requestOf(spec: CaseSpec, dir: string, text: string[]): ExtractionRequest {
  const { input } = spec;
  if (input.kind === "file") {
    const ext = input.mimeType === "application/pdf" ? "pdf" : input.mimeType.slice(6);
    const bytes = new Uint8Array(readFileSync(resolve(dir, input.path)));
    return { fileName: `${spec.id}.${ext}`, mimeType: input.mimeType, bytes };
  }
  if (input.kind === "generated-pdf") {
    return { fileName: `${spec.id}.pdf`, mimeType: "application/pdf", bytes: renderPdf(text) };
  }
  const bytes = renderDegradedPng(text, input.seed);
  return { fileName: `${spec.id}.png`, mimeType: "image/png", bytes };
}

function fakeOf(spec: CaseSpec, oracle: Extraction): FakeScript | undefined {
  const { fake } = spec;
  if (!fake) return undefined;
  if (fake.kind === "fail") return { kind: "fail", reason: fake.reason };
  if (fake.kind === "raw") return { kind: "output", raw: fake.raw };
  const lines = oracle.lines.map((l, i) => ({ ...l, ...fake.patch?.lines?.[String(i)] }));
  return { kind: "output", raw: { ...oracle, ...fake.patch?.fields, lines } };
}

/** Where real invoices live (AC17.7); ignored by git and Docker. */
export const PRIVATE_DIR = fileURLToPath(new URL("../../eval/private", import.meta.url));

/** The path with symlinks resolved (and, on macOS, the on-disk letter case). */
const real = (p: string) => (existsSync(p) ? realpathSync.native(p) : resolve(p));

/**
 * V8: only a `real` case may read eval/private/. The owner's declarations are asked of `real`
 * cases, so a case labelled otherwise that reaches a real invoice, directly or through a
 * symlink, would be sent without them; such a manifest is refused before any call.
 */
function guardPrivate(spec: CaseSpec, dir: string, privateDir: string) {
  if (spec.origin === "real") return;
  const root = `${real(privateDir)}${sep}`;
  const paths = [
    ["oracle", spec.oracle.path],
    ...(spec.input.kind === "file" ? [["input", spec.input.path]] : []),
  ];
  for (const [which, p] of paths) {
    if (real(resolve(dir, p as string)).startsWith(root)) {
      throw new ManifestError(
        `case ${spec.id}: ${which} path is under eval/private/ but origin is ${spec.origin}; only real cases may read it`,
      );
    }
  }
}

/** Reads and checks a manifest; any problem stops the run before a single model call. */
export function loadCases(manifestPath: string, privateDir = PRIVATE_DIR): EvalCase[] {
  const dir = dirname(resolve(manifestPath));
  const parsed = manifestSchema.safeParse(JSON.parse(readFileSync(manifestPath, "utf8")));
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new ManifestError(`manifest ${manifestPath}: ${issues.join("; ")}`);
  }
  for (const spec of parsed.data.cases) guardPrivate(spec, dir, privateDir);
  return parsed.data.cases.map((spec) => {
    const { oracle, supplierName } = oracleOf(spec, dir, parsed.data.companyTaxId);
    const expected = gateExtraction({ ok: true, raw: oracle });
    if (expected.kind !== "VALIDATED") {
      throw new ManifestError(`case ${spec.id}: oracle fails the schema`);
    }
    return {
      id: spec.id,
      origin: spec.origin,
      kind: spec.kind,
      request: requestOf(spec, dir, invoiceText(oracle, supplierName)),
      oracle,
      expected,
      generated: spec.input.kind !== "file",
      fake: fakeOf(spec, oracle),
    };
  });
}

// AC17.2 field list. Money and quantities are integer minor units, compared exactly.
export const HEADER_FIELDS = [
  "supplierTaxId",
  "invoiceNo",
  "invoiceDate",
  "currency",
  "documentDiscountMinor",
  "netMinor",
  "vatMinor",
  "grossMinor",
  "withheldVatMinor",
  "payableMinor",
] as const;
export const LINE_FIELDS = [
  "quantityMilli",
  "unitPriceMinor",
  "discountMinor",
  "vatRate",
  "netMinor",
  "vatMinor",
  "withholdingTenths",
] as const;

export type FieldScore = { correct: number; total: number };

const headerValue = (x: Extraction, f: (typeof HEADER_FIELDS)[number]) =>
  f === "invoiceNo" ? normalizeInvoiceNo(x.invoiceNo) : x[f];

/**
 * Field-level accuracy of one case: per field, correct over the oracle's count (1 per header
 * field, the oracle's line count per line field). A PARSE_FAILED answer gets every field wrong;
 * a missing or extra line makes `lineCount` wrong and a missing line's fields wrong.
 */
export function scoreFields(oracle: Extraction, outcome: GateOutcome): Record<string, FieldScore> {
  const got = outcome.kind === "VALIDATED" ? outcome.data : null;
  const scores: Record<string, FieldScore> = {};
  for (const f of HEADER_FIELDS) {
    const ok = got !== null && headerValue(got, f) === headerValue(oracle, f);
    scores[f] = { correct: ok ? 1 : 0, total: 1 };
  }
  const lineCountOk = got !== null && got.lines.length === oracle.lines.length;
  scores.lineCount = { correct: lineCountOk ? 1 : 0, total: 1 };
  for (const f of LINE_FIELDS) {
    const correct = oracle.lines.filter((l, i) => got?.lines[i]?.[f] === l[f]).length;
    scores[`lines.${f}`] = { correct, total: oracle.lines.length };
  }
  return scores;
}
