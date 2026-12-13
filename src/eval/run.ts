import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { applyDuplicateGate } from "../domain/document";
import { type GateOutcome, gateExtraction } from "../server/extraction-gate";
import { AnthropicExtractorAdapter } from "../server/llm/anthropic";
import { FakeLLMAdapter, type FakeScript, type LLMExtractorPort } from "../server/llm/extractor";
import { type EvalCase, loadCases, ManifestError, scoreFields } from "./cases";
import { GeminiExtractorAdapter } from "./gemini";
import {
  costOf,
  loadPricing,
  type Provider,
  pricingFileOf,
  type RequestUsage,
  selectPrice,
} from "./pricing";
import { buildReport, type CaseResult, NOTICE, type Report, renderMarkdown } from "./report";

// Slice 17 entry point: `npm run eval -- --adapter=<fake|anthropic|gemini> --set=<manifest>
// [--out=<dir>]`. A developer tool separate from the application: the API never imports it
// (scripts/check-boundaries.mjs), it reads its own configuration here and not src/server/env.ts
// (PRODUCT Q5, H4, V1), and it refuses to run under NODE_ENV=production.

const ADAPTERS = ["fake", "anthropic", "gemini"] as const;
type AdapterName = (typeof ADAPTERS)[number];

export class EvalStop extends Error {}

const blank = (v: unknown) => (v === "" ? undefined : v);
const opt = z.preprocess(blank, z.string().optional());
const envSchema = z.object({
  NODE_ENV: opt,
  ANTHROPIC_API_KEY: opt,
  ANTHROPIC_MODEL: opt,
  GEMINI_API_KEY: opt,
  GEMINI_MODEL: opt,
  EVAL_REAL_DATA_CONFIRMED: opt,
  EVAL_GEMINI_PAID_TIER: opt,
  EVAL_TIMEOUT_MS: z.preprocess(blank, z.coerce.number().int().positive().default(60_000)),
});
type EvalEnv = z.infer<typeof envSchema>;

export type EvalOptions = {
  argv: readonly string[];
  env: Record<string, string | undefined>;
  now: () => Date;
  /** Monotonic milliseconds for latency (performance.now in the CLI). */
  clock: () => number;
  fetch?: typeof globalThis.fetch;
  pricingPath?: string;
};

function parseArgs(argv: readonly string[]) {
  const value = (name: string) =>
    argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const adapter = value("adapter");
  const set = value("set");
  if (!adapter || !(ADAPTERS as readonly string[]).includes(adapter)) {
    throw new EvalStop(`eval: --adapter=<${ADAPTERS.join("|")}> required`);
  }
  if (!set) throw new EvalStop("eval: --set=<manifest.json> required");
  return { adapter: adapter as AdapterName, set, out: value("out") };
}

/** Owner decision (discovery §1): real invoices leave the machine only on two declarations. */
function requiredFlags(adapter: AdapterName, cases: readonly EvalCase[], env: EvalEnv): string[] {
  if (adapter === "fake" || !cases.some((c) => c.origin === "real")) return [];
  const needed: [keyof EvalEnv, string][] = [["EVAL_REAL_DATA_CONFIRMED", "kvkk"]];
  if (adapter === "gemini") needed.push(["EVAL_GEMINI_PAID_TIER", "confirmed"]);
  const missing = needed.filter(([k, v]) => env[k] !== v).map(([k, v]) => `${k}=${v}`);
  if (missing.length > 0) {
    throw new EvalStop(`eval: ${missing.join(", ")} required to send real cases`);
  }
  return needed.map(([k, v]) => `${k}=${v}`);
}

function keysOf(adapter: Exclude<AdapterName, "fake">, env: EvalEnv) {
  const [keyName, modelName] =
    adapter === "anthropic"
      ? (["ANTHROPIC_API_KEY", "ANTHROPIC_MODEL"] as const)
      : (["GEMINI_API_KEY", "GEMINI_MODEL"] as const);
  const apiKey = env[keyName];
  const model = env[modelName];
  if (!apiKey || !model) {
    const missing = [!apiKey && keyName, !model && modelName].filter(Boolean);
    throw new EvalStop(`eval: ${missing.join(", ")} required`);
  }
  return { apiKey, model };
}

function usageOf(provider: Provider, body: unknown): RequestUsage | null {
  const u = (body as { usage?: Record<string, unknown> } | null)?.usage;
  const n = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
  if (!u) return null;
  const [input, output, thought] =
    provider === "anthropic"
      ? [n(u.input_tokens), n(u.output_tokens), null]
      : [n(u.total_input_tokens), n(u.total_output_tokens), n(u.total_thought_tokens)];
  return input === null || output === null
    ? null
    : { inputTokens: input, outputTokens: output, thoughtTokens: thought };
}

function adapterOf(
  adapter: AdapterName,
  cases: readonly EvalCase[],
  env: EvalEnv,
  opts: EvalOptions,
) {
  const usage: RequestUsage[] = [];
  if (adapter === "fake") {
    const scripts = new Map<string, FakeScript>();
    for (const c of cases) if (c.fake) scripts.set(c.request.fileName, c.fake);
    return { port: new FakeLLMAdapter(scripts) as LLMExtractorPort, model: "fake", usage };
  }
  const { apiKey, model } = keysOf(adapter, env);
  const base = opts.fetch ?? globalThis.fetch;
  // Token usage is read from the provider's own response body; the adapters stay unchanged.
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const response = await base(input, init);
    const body: unknown = await response
      .clone()
      .json()
      .catch(() => null);
    const recorded = usageOf(adapter, body);
    if (recorded) usage.push(recorded);
    return response;
  };
  const timeoutMs = env.EVAL_TIMEOUT_MS;
  const port: LLMExtractorPort =
    adapter === "anthropic"
      ? new AnthropicExtractorAdapter({ apiKey, model, timeoutMs, maxRetries: 2, fetch })
      : new GeminiExtractorAdapter({ apiKey, model, timeoutMs, fetch });
  return { port, model, usage };
}

function outcomeOf(gate: GateOutcome) {
  if (gate.kind === "PARSE_FAILED") return "PARSE_FAILED";
  // No database: the duplicate gate always sees a free key, so it can never quarantine here.
  const reason = applyDuplicateGate(gate.contentReason, false);
  if (reason === "DUPLICATE_CONFLICT") throw new Error("duplicate gate without a database");
  return reason ?? "EXTRACTED";
}

export async function runEval(
  opts: EvalOptions,
): Promise<{ report: Report; json: string; md: string }> {
  const env = envSchema.parse(opts.env);
  if (env.NODE_ENV === "production") {
    throw new EvalStop("eval: refused under NODE_ENV=production (PRODUCT Q5, AC17.8)");
  }
  const args = parseArgs(opts.argv);
  const cases = loadCases(args.set);
  const declared = requiredFlags(args.adapter, cases, env);
  const { port, model, usage } = adapterOf(args.adapter, cases, env, opts);
  const pricing = loadPricing(opts.pricingPath ?? pricingFileOf(import.meta.url));
  const now = opts.now();
  const runDay = now.toISOString().slice(0, 10);
  const provider = args.adapter === "fake" ? "fake" : args.adapter;

  const results: CaseResult[] = [];
  for (const c of cases) {
    usage.length = 0;
    const started = opts.clock();
    const gate = gateExtraction(await port.extract(c.request));
    const latencyMs = Math.max(0, Math.round(opts.clock() - started));
    results.push({
      id: c.id,
      origin: c.origin,
      kind: c.kind,
      outcome: outcomeOf(gate),
      expectedOutcome: outcomeOf(c.expected),
      cause: gate.kind === "PARSE_FAILED" ? gate.cause : null,
      fields: scoreFields(c.oracle, gate),
      latencyMs,
      cost: costOf(pricing, provider, model, usage, runDay),
    });
  }

  const notices = [
    ...(cases.some((c) => c.origin === "real") ? [] : [NOTICE.noReal]),
    NOTICE.duplicate,
    ...(cases.some((c) => c.generated) ? [NOTICE.ascii] : []),
    declared.length > 0 ? NOTICE.flags(declared) : NOTICE.noFlags,
  ];
  const { entries, valid } =
    provider === "fake"
      ? { entries: [], valid: undefined }
      : selectPrice(pricing, provider, model, runDay);
  const prices = entries.map((p) => ({ ...p, applied: p === valid }));
  const report = buildReport({
    generatedAt: now.toISOString(),
    adapter: args.adapter,
    model,
    manifest: args.set,
    notices,
    prices,
    cases: results,
  });
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const dir = args.out ?? join("var/reports/eval", `${stamp}-${args.adapter}`);
  mkdirSync(dir, { recursive: true });
  const json = join(dir, "report.json");
  const md = join(dir, "report.md");
  writeFileSync(json, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(md, renderMarkdown(report));
  return { report, json, md };
}

async function main() {
  const started = performance.now();
  try {
    const { report, json, md } = await runEval({
      argv: process.argv.slice(2),
      env: process.env,
      now: () => new Date(),
      clock: () => performance.now(),
    });
    const { cases, groups } = report;
    const ms = Math.round(performance.now() - started);
    console.log(
      `eval: ${cases.length} case(s), ${groups.length} table(s) in ${ms} ms → ${json}, ${md}`,
    );
  } catch (error) {
    if (!(error instanceof EvalStop || error instanceof ManifestError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(resolve(entry)).href) await main();
