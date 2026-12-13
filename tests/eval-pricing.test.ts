import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { loadCases } from "../src/eval/cases";
import {
  costOf,
  formatUsdE8,
  loadPricing,
  NOT_COSTED,
  type PriceEntry,
  pricingFileOf,
  pricingSchema,
  selectPrice,
} from "../src/eval/pricing";
import { NOTICE } from "../src/eval/report";
import { runEval } from "../src/eval/run";
import { invoiceText, renderDegradedPng, renderPdf } from "../src/eval/synthetic-doc";

// Slice 17: AC17.4 prices and cost, the owner's real-data declarations on a real-adapter run,
// and deterministic synthetic documents.

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "sg-eval-price-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const entry = (over: Partial<PriceEntry> = {}): PriceEntry => ({
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  inputUsdCentsPerMTok: 200,
  outputUsdCentsPerMTok: 1000,
  sourceUrl: "https://platform.claude.com/docs/en/about-claude/pricing",
  retrievedAt: "2026-12-13",
  ...over,
});
const use = (inputTokens: number, outputTokens = 0) => [
  { inputTokens, outputTokens, thoughtTokens: null },
];
const PRICING = loadPricing("src/eval/pricing.json");

describe("Slice 17 — AC17.4 prices and cost", () => {
  it("every price needs a source URL and the date it was read", () => {
    const { sourceUrl: _u, ...noUrl } = entry();
    const { retrievedAt: _d, ...noDate } = entry();
    expect(pricingSchema.safeParse([noUrl]).success).toBe(false);
    expect(pricingSchema.safeParse([noDate]).success).toBe(false);
    expect(pricingSchema.safeParse([entry({ retrievedAt: "yesterday" })]).success).toBe(false);
    expect(pricingSchema.safeParse([entry()]).success).toBe(true);
  });

  it("the run date picks the valid entry; two entries valid on one day are refused", () => {
    const flash = (day: string) => selectPrice(PRICING, "gemini", "gemini-3.8-flash", day).valid;
    expect(flash("2026-12-31")).toMatchObject({
      inputUsdCentsPerMTok: 75,
      outputUsdCentsPerMTok: 375,
    });
    expect(flash("2027-01-01")).toMatchObject({
      inputUsdCentsPerMTok: 150,
      outputUsdCentsPerMTok: 750,
    });
    const overlap = [entry({ validUntil: "2027-01-01" }), entry({ validFrom: "2027-01-01" })];
    expect(pricingSchema.safeParse(overlap).success).toBe(false);
    const open = [entry(), entry({ validFrom: "2027-01-01" })];
    expect(pricingSchema.safeParse(open).success).toBe(false);
    const adjacent = [entry({ validUntil: "2026-12-31" }), entry({ validFrom: "2027-01-01" })];
    expect(pricingSchema.safeParse(adjacent).success).toBe(true);
  });

  it("cost is integer 1e-8 USD from the valid entry", () => {
    const cost = costOf([entry()], "anthropic", "claude-sonnet-5-5", use(1000, 500), "2026-12-13");
    expect(cost).toEqual({ status: "computed", usdE8: 1000 * 200 + 500 * 1000 });
    expect(formatUsdE8(700_000)).toBe("$0.00700000");
    expect(formatUsdE8(123_456_789)).toBe("$1.23456789");
  });

  it("not computed: expired price, unknown model, tier above the threshold, Gemini, fake, no usage", () => {
    const day = "2027-01-02";
    const expired = [entry({ validUntil: "2026-12-31" })];
    const notComputed = (reason: string) => ({ status: "not-computed", reason });
    expect(costOf(expired, "anthropic", "claude-sonnet-5-5", use(1), day)).toEqual(
      notComputed(NOT_COSTED.notValid),
    );
    expect(costOf(PRICING, "anthropic", "claude-unknown", use(1), day)).toEqual(
      notComputed(NOT_COSTED.noModel),
    );
    const haiku = (n: number) => costOf(PRICING, "anthropic", "claude-haiku-5-5", use(n), day);
    expect(haiku(100_000)).toEqual({ status: "computed", usdE8: 100_000 * 10 });
    expect(haiku(100_001)).toEqual(notComputed(NOT_COSTED.tier));
    expect(costOf(PRICING, "gemini", "gemini-3.8-flash", use(10, 10), "2026-12-13")).toEqual(
      notComputed(NOT_COSTED.thinking),
    );
    expect(costOf(PRICING, "fake", "fake", [], day)).toEqual(notComputed(NOT_COSTED.fake));
    expect(costOf(PRICING, "anthropic", "claude-sonnet-5-5", [], day)).toEqual(
      notComputed(NOT_COSTED.noUsage),
    );
  });

  it("a real-adapter run reads usage from the response, prints price sources and the declarations", async () => {
    const set = join(tmp(), "manifest.json");
    const xml = resolve("tests/fixtures/einvoice/temel-satis.xml");
    const input = { kind: "generated-pdf" };
    const cases = [
      {
        id: "gercek-1",
        origin: "real",
        kind: "digital",
        input,
        oracle: { kind: "xml", path: xml },
      },
    ];
    writeFileSync(set, JSON.stringify({ version: 1, companyTaxId: "1234567890", cases }));
    const [c] = loadCases(set);
    const message = {
      id: "msg_stub",
      type: "message",
      role: "assistant",
      model: "claude-sonnet-5-5",
      content: [{ type: "text", text: JSON.stringify(c?.oracle) }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 1000, output_tokens: 500 },
    };
    const fetch = (async () =>
      new Response(JSON.stringify(message), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof globalThis.fetch;
    const env = {
      ANTHROPIC_API_KEY: "k",
      ANTHROPIC_MODEL: "claude-sonnet-5-5",
      EVAL_REAL_DATA_CONFIRMED: "kvkk",
    };
    const { report, md } = await runEval({
      argv: ["--adapter=anthropic", `--set=${set}`, `--out=${tmp()}`],
      env,
      now: () => new Date("2026-12-13T10:00:00.000Z"),
      clock: () => 0,
      fetch,
    });
    expect(report.cases[0]).toMatchObject({
      outcome: "EXTRACTED",
      cost: { status: "computed", usdE8: 700_000 },
    });
    expect(report.notices).not.toContain(NOTICE.noReal);
    expect(report.notices).toContain(NOTICE.flags(["EVAL_REAL_DATA_CONFIRMED=kvkk"]));
    const text = readFileSync(md, "utf8");
    expect(text).toContain("Bayraklar beyandır, doğrulanmadı");
    expect(text).toContain(
      "kaynak https://platform.claude.com/docs/en/about-claude/pricing, alındığı tarih 2026-12-13",
    );
    expect(text).toContain("$0.00700000");
  });

  it("the report lists each entry's validity and marks the one applied on the run day", async () => {
    const interaction = {
      id: "int_stub",
      status: "completed",
      steps: [{ type: "model_output", content: [{ type: "text", text: "{}" }] }],
      usage: { total_input_tokens: 10, total_output_tokens: 10, total_thought_tokens: 5 },
    };
    const fetch = (async () =>
      new Response(JSON.stringify(interaction), { status: 200 })) as typeof globalThis.fetch;
    const { report, md } = await runEval({
      argv: ["--adapter=gemini", "--set=eval/synthetic/manifest.json", `--out=${tmp()}`],
      env: { GEMINI_API_KEY: "placeholder-no-call", GEMINI_MODEL: "gemini-3.8-flash" },
      now: () => new Date("2027-01-02T10:00:00.000Z"),
      clock: () => 0,
      fetch,
    });
    expect(report.prices.map((p) => [p.validFrom, p.validUntil, p.applied])).toEqual([
      [undefined, "2026-12-31", false],
      ["2027-01-01", undefined, true],
    ]);
    const text = readFileSync(md, "utf8");
    expect(text).toContain(
      "- gemini-3.8-flash: girdi $0.75 / çıktı $3.75 (1M token); geçerlilik — → 2026-12-31;",
    );
    expect(text).toContain("bu koşuda uygulanmadı");
    expect(text).toContain(
      "- gemini-3.8-flash: girdi $1.50 / çıktı $7.50 (1M token); geçerlilik 2027-01-01 → —;",
    );
    expect(text).toContain("**bu koşuda uygulanan girdi**");
    expect(report.cases[0]?.cost).toEqual({ status: "not-computed", reason: NOT_COSTED.thinking });
  });

  it("pricing.json is found from a module path with spaces and Turkish letters", () => {
    const dir = join(tmp(), "ş klasör");
    mkdirSync(dir);
    copyFileSync("src/eval/pricing.json", join(dir, "pricing.json"));
    const moduleUrl = pathToFileURL(join(dir, "run.ts")).href;
    expect(moduleUrl).toContain("%C5%9F%20klas%C3%B6r");
    expect(pricingFileOf(moduleUrl)).toBe(join(dir, "pricing.json"));
    expect(loadPricing(pricingFileOf(moduleUrl))).toEqual(PRICING);
  });
});

describe("Slice 17 — synthetic documents are deterministic", () => {
  const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
  const [first] = loadCases("eval/synthetic/manifest.json");
  const text = first ? invoiceText(first.oracle, "AAA Anonim Şirketi") : [];

  it("the same seed gives byte-identical PNG; another seed does not", () => {
    expect(sha(renderDegradedPng(text, 17))).toBe(sha(renderDegradedPng(text, 17)));
    expect(sha(renderDegradedPng(text, 18))).not.toBe(sha(renderDegradedPng(text, 17)));
  });

  it("the PDF is byte-identical across renders and carries no timestamp", () => {
    const pdf = renderPdf(text);
    expect(sha(pdf)).toBe(sha(renderPdf(text)));
    const body = Buffer.from(pdf).toString("latin1");
    expect(body.startsWith("%PDF-1.4")).toBe(true);
    expect(body).not.toContain("CreationDate");
  });

  it("text is ASCII: Turkish letters are transliterated (the report states the bias)", () => {
    expect(text).toContain("Satici: AAA Anonim Sirketi");
    expect(text.join("\n")).toMatch(/^[\x20-\x7e\n]*$/);
  });
});
