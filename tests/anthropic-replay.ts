import { AnthropicExtractorAdapter } from "../src/server/llm/anthropic";
import type { FakeScript } from "../src/server/llm/extractor";

/** What the stubbed Messages API endpoint answers with. */
export type ReplayReply =
  | { kind: "message"; text: string; stopReason: string }
  | { kind: "hang" }
  | { kind: "status"; status: number };

// biome-ignore lint/suspicious/noExplicitAny: captured request bodies are untyped JSON.
type RequestBody = any;

const REPLAY_MODEL = "claude-replay-model";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "request-id": "req_replay" },
  });

const messageEnvelope = (text: string, stopReason: string) => ({
  id: "msg_replay",
  type: "message",
  role: "assistant",
  model: REPLAY_MODEL,
  content: [{ type: "text", text }],
  stop_reason: stopReason,
  stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
});

/**
 * Stub for the SDK's HTTP layer: no network, every request body is captured.
 * `resolve` picks the reply from the parsed request body.
 */
function replayFetch(resolve: (body: RequestBody) => ReplayReply) {
  const requests: RequestBody[] = [];
  const fetch = (_input: unknown, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body ?? "null"));
    requests.push(body);
    const reply = resolve(body);
    if (reply.kind === "message") {
      return Promise.resolve(json(200, messageEnvelope(reply.text, reply.stopReason)));
    }
    if (reply.kind === "status") {
      return Promise.resolve(
        json(reply.status, { type: "error", error: { type: "api_error", message: "replay" } }),
      );
    }
    return new Promise((_, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(new DOMException("The operation was aborted.", "AbortError")),
      );
    });
  };
  return { fetch: fetch as typeof globalThis.fetch, requests };
}

/** Maps a Slice 1–2 `FakeScript` to the HTTP-level answer the real API would give. */
export function scriptReply(script: FakeScript | undefined): ReplayReply {
  if (!script) return { kind: "status", status: 500 };
  if (script.kind === "output") {
    return { kind: "message", text: JSON.stringify(script.raw) ?? "", stopReason: "end_turn" };
  }
  switch (script.reason) {
    case "TIMEOUT":
      return { kind: "hang" };
    case "REFUSAL":
      return { kind: "message", text: "", stopReason: "refusal" };
    case "MAX_TOKENS":
      return { kind: "message", text: '{"supplierTaxId":"12345', stopReason: "max_tokens" };
    case "MALFORMED_OUTPUT":
      return { kind: "message", text: "not json", stopReason: "end_turn" };
    default:
      return { kind: "status", status: 500 };
  }
}

export const REPLAY_FILE_PREFIX = "%PDF-replay ";

/** Harness uploads carry their file name in the bytes, so the replay can find the script. */
export function fileNameOf(body: RequestBody): string | undefined {
  const blocks: { type: string; source?: { data?: string } }[] = body?.messages?.[0]?.content ?? [];
  const data = blocks.find((b) => b.type === "document")?.source?.data;
  if (!data) return undefined;
  const text = Buffer.from(data, "base64").toString("utf8");
  return text.startsWith(REPLAY_FILE_PREFIX) ? text.slice(REPLAY_FILE_PREFIX.length) : undefined;
}

export function replayAdapter(
  resolve: (body: RequestBody) => ReplayReply,
  timeoutMs = 200,
): { adapter: AnthropicExtractorAdapter; requests: RequestBody[] } {
  const { fetch, requests } = replayFetch(resolve);
  const adapter = new AnthropicExtractorAdapter({
    apiKey: "test-key",
    model: REPLAY_MODEL,
    timeoutMs,
    maxRetries: 0,
    fetch,
  });
  return { adapter, requests };
}
