import { z } from "zod";
import { extractionSchema } from "../contracts/documents";
import type {
  ExtractionFailed,
  ExtractionRequest,
  ExtractionResult,
  LLMExtractorPort,
} from "../server/llm/extractor";
import { documentPayload, INSTRUCTION, SYSTEM_PROMPT } from "../server/llm/prompt";

// Slice 17 (AC17.5, K17.1): second provider behind the same port, used only by the evaluation
// harness. The application never imports it (scripts/check-boundaries.mjs). Gemini Interactions
// API: https://aistudio.google.com/api-reference/interactions (read 2026-12-13).
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MAX_OUTPUT_TOKENS = 16_000;

// Keywords the Interactions `response_format.schema` documents (enforced, or "ignored and not
// enforced"). Anything else moves into the description, as the Anthropic SDK helper does; the
// full `extractionSchema.safeParse` runs on the answer in the shell either way.
// biome-ignore format: compact keyword list
export const GEMINI_SCHEMA_KEYWORDS = [
  "type", "properties", "required", "additionalProperties", "enum", "format", "minimum",
  "maximum", "items", "minItems", "maxItems", "description", "title", "minLength", "maxLength",
] as const;
const KEEP: ReadonlySet<string> = new Set(GEMINI_SCHEMA_KEYWORDS);

function toGeminiSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toGeminiSchema);
  if (node === null || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  const notes: string[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === "$schema") continue;
    if (key === "properties") {
      const props = Object.entries(value as Record<string, unknown>);
      out[key] = Object.fromEntries(props.map(([k, v]) => [k, toGeminiSchema(v)]));
    } else if (key === "items") out[key] = toGeminiSchema(value);
    else if (KEEP.has(key)) out[key] = value;
    else notes.push(`${key}: ${JSON.stringify(value)}`);
  }
  if (out.type === "object" && out.additionalProperties === undefined) {
    out.additionalProperties = false;
  }
  if (notes.length > 0) {
    out.description = [out.description, ...notes].filter(Boolean).join("; ");
  }
  return out;
}

export const GEMINI_SCHEMA = toGeminiSchema(z.toJSONSchema(extractionSchema, { io: "input" }));

// Only structured fields are read: `status`, then the single model_output text. No text search
// in the body (an invoice may itself contain words such as "SAFETY"). The API documents no
// structured refusal field, so this adapter never returns REFUSAL (#87).
const interactionSchema = z.object({
  status: z.string(),
  steps: z
    .array(
      z.object({
        type: z.string(),
        content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
      }),
    )
    .optional(),
  errors: z.array(z.object({ code: z.string().optional() })).optional(),
});

function fail(reason: ExtractionFailed["reason"], detail: Record<string, unknown> = {}) {
  console.error("llm.extract.failed", { provider: "gemini", reason, ...detail });
  return { ok: false, reason } satisfies ExtractionFailed;
}

function readInteraction(body: unknown): ExtractionResult {
  const parsed = interactionSchema.safeParse(body);
  if (!parsed.success) return fail("PROVIDER_ERROR", { error: "UNKNOWN_SHAPE" });
  const { status, steps = [], errors = [] } = parsed.data;
  const detail = { status: status.slice(0, 40), errors: errors.map((e) => e.code?.slice(0, 200)) };
  if (status === "incomplete") return fail("MAX_TOKENS", detail);
  if (status !== "completed") return fail("PROVIDER_ERROR", detail);
  const outputs = steps.filter((s) => s.type === "model_output");
  const texts =
    outputs.length === 1 ? (outputs[0]?.content ?? []).filter((c) => c.type === "text") : [];
  const text = texts.length === 1 ? texts[0]?.text : undefined;
  if (text === undefined) return fail("MALFORMED_OUTPUT", { ...detail, outputs: outputs.length });
  try {
    return { ok: true, raw: JSON.parse(text) as unknown };
  } catch {
    return fail("MALFORMED_OUTPUT", detail);
  }
}

const isTimeout = (error: unknown) =>
  error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

type GeminiConfig = {
  apiKey: string;
  model: string;
  timeoutMs: number;
  /** HTTP layer override; tests replace it so no request leaves the process. */
  fetch?: typeof globalThis.fetch;
};

/** Structured output only, no tools, nothing stored server-side; failures as values. */
export class GeminiExtractorAdapter implements LLMExtractorPort {
  constructor(private readonly config: GeminiConfig) {}

  async extract(request: ExtractionRequest): Promise<ExtractionResult> {
    const payload = documentPayload(request);
    if (!payload) return fail("UNSUPPORTED_MEDIA", { mimeType: request.mimeType.slice(0, 100) });
    const body = {
      model: this.config.model,
      system_instruction: SYSTEM_PROMPT,
      input: [
        { type: payload.kind, data: payload.base64, mime_type: payload.mimeType },
        { type: "text", text: INSTRUCTION },
      ],
      response_format: { type: "text", mime_type: "application/json", schema: GEMINI_SCHEMA },
      tool_choice: "none",
      store: false,
      generation_config: { max_output_tokens: MAX_OUTPUT_TOKENS },
    };
    const fetchFn = this.config.fetch ?? globalThis.fetch;
    try {
      const response = await fetchFn(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": this.config.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      if (!response.ok) return fail("PROVIDER_ERROR", { httpStatus: response.status });
      return readInteraction(await response.json());
    } catch (error) {
      const name = error instanceof Error ? error.name : typeof error;
      return fail(isTimeout(error) ? "TIMEOUT" : "PROVIDER_ERROR", { error: name });
    }
  }
}
