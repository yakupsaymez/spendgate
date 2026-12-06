import { AnthropicExtractorAdapter } from "./anthropic";
import { DEMO_SCRIPTS, FakeLLMAdapter, type LLMExtractorPort } from "./extractor";

const DEFAULT_TIMEOUT_MS = "60000";

/**
 * Shell configuration of the extractor. Fake only when both key and model are unset (empty counts
 * as unset); one without the other, or a bad timeout, is a misconfiguration and aborts startup.
 */
export function createExtractor(env: NodeJS.ProcessEnv): LLMExtractorPort {
  const apiKey = env.ANTHROPIC_API_KEY ?? "";
  const model = env.ANTHROPIC_MODEL ?? "";
  if (!apiKey && !model) return new FakeLLMAdapter(DEMO_SCRIPTS);
  if (!apiKey || !model) {
    throw new Error("ANTHROPIC_API_KEY and ANTHROPIC_MODEL must be set together");
  }
  const rawTimeout = env.ANTHROPIC_TIMEOUT_MS || DEFAULT_TIMEOUT_MS;
  const timeoutMs = Number(rawTimeout);
  if (!/^[1-9]\d*$/.test(rawTimeout) || !Number.isSafeInteger(timeoutMs)) {
    throw new Error("ANTHROPIC_TIMEOUT_MS must be a positive integer (milliseconds)");
  }
  return new AnthropicExtractorAdapter({ apiKey, model, timeoutMs, maxRetries: 2 });
}
