import type { LlmConfig } from "../env";
import { AnthropicExtractorAdapter } from "./anthropic";
import { DEMO_SCRIPTS, FakeLLMAdapter, type LLMExtractorPort } from "./extractor";

/**
 * Shell wiring of the extractor. Which adapter is allowed where is decided once, in env.ts
 * (ADR-0002 §8, ADR-0007): never the fake adapter in production.
 */
export function createExtractor(llm: LlmConfig): LLMExtractorPort {
  if (llm.adapter === "fake") return new FakeLLMAdapter(DEMO_SCRIPTS);
  const { apiKey, model, timeoutMs } = llm;
  return new AnthropicExtractorAdapter({ apiKey, model, timeoutMs, maxRetries: 2 });
}
