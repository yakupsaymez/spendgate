import Anthropic, { APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { extractionSchema } from "../../contracts/documents";
import { type LogField, log } from "../log";
import type {
  ExtractionFailed,
  ExtractionRequest,
  ExtractionResult,
  LLMExtractorPort,
} from "./extractor";
import { documentPayload, INSTRUCTION, SYSTEM_PROMPT } from "./prompt";

type AnthropicExtractorConfig = {
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxRetries: number;
  /** HTTP layer override; tests replace it so no request leaves the process. */
  fetch?: typeof globalThis.fetch;
};

// The SDK helper turns the Zod contract into Anthropic's structured-output subset: `$schema` is
// dropped, numeric/length/pattern bounds move into descriptions and every object is closed.
// `.refine()` rules are not representable, so the full `extractionSchema.safeParse()` still runs
// in the shell (`persistExtraction`) on whatever comes back.
const { type, schema } = zodOutputFormat(extractionSchema);
const OUTPUT_FORMAT = { type, schema };

/**
 * Every failure is logged with diagnostics only (never invoice content or credentials), so a broken
 * key, unknown model or a live schema rejection is distinguishable from a transient outage.
 */
function fail(reason: ExtractionFailed["reason"], detail: Record<string, LogField> = {}) {
  log("error", "llm.extract.failed", { reason, ...detail });
  return { ok: false, reason } satisfies ExtractionFailed;
}

const errorDetail = (error: unknown) =>
  error instanceof APIError
    ? { error: error.constructor.name, status: error.status, providerRequestId: error.requestID }
    : { error: error instanceof Error ? error.constructor.name : typeof error };

function documentBlock(request: ExtractionRequest): Anthropic.ContentBlockParam | null {
  const payload = documentPayload(request);
  if (!payload) return null;
  const { kind, mimeType, base64: data } = payload;
  if (kind === "document") {
    return { type: "document", source: { type: "base64", media_type: mimeType, data } };
  }
  return { type: "image", source: { type: "base64", media_type: mimeType, data } };
}

/** Reads the outcome; `stop_reason` is checked before any parsing so truncation is never "malformed". */
function readMessage(message: Anthropic.Message): ExtractionResult {
  const detail = { stopReason: message.stop_reason, messageId: message.id };
  if (message.stop_reason === "refusal") return fail("REFUSAL", detail);
  if (message.stop_reason === "max_tokens") return fail("MAX_TOKENS", detail);
  if (message.stop_reason !== "end_turn") return fail("PROVIDER_ERROR", detail);
  const text = message.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("");
  try {
    return { ok: true, raw: JSON.parse(text) as unknown };
  } catch {
    return fail("MALFORMED_OUTPUT", detail);
  }
}

/** Real LLM adapter (ADR-0002 §8): structured output only, no tools, failures as values. */
export class AnthropicExtractorAdapter implements LLMExtractorPort {
  private readonly client: Anthropic;

  constructor(private readonly config: AnthropicExtractorConfig) {
    this.client = new Anthropic({
      apiKey: config.apiKey,
      timeout: config.timeoutMs,
      maxRetries: config.maxRetries,
      ...(config.fetch ? { fetch: config.fetch } : {}),
    });
  }

  async extract(request: ExtractionRequest): Promise<ExtractionResult> {
    const block = documentBlock(request);
    if (!block) return fail("UNSUPPORTED_MEDIA", { mimeType: request.mimeType.slice(0, 100) });
    try {
      const message = await this.client.messages.create({
        model: this.config.model,
        max_tokens: 16_000,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: [block, { type: "text", text: INSTRUCTION }] }],
        output_config: { format: OUTPUT_FORMAT },
      });
      return readMessage(message);
    } catch (error) {
      const reason = error instanceof APIConnectionTimeoutError ? "TIMEOUT" : "PROVIDER_ERROR";
      return fail(reason, errorDetail(error));
    }
  }
}
