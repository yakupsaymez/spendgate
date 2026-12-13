import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HEADER_FIELDS, LINE_FIELDS, loadCases, scoreFields } from "../src/eval/cases";
import { NOTICE, reportSchema } from "../src/eval/report";
import { EvalStop, runEval } from "../src/eval/run";
import { gateExtraction } from "../src/server/extraction-gate";
import { VARIANTS, variantXml } from "./fixtures/einvoice/synthetic";

// Slice 17: the evaluation harness end to end with the fake adapter (AC17.1–AC17.3, AC17.6).

const SET = "eval/synthetic/manifest.json";
const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "sg-eval-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  vi.unstubAllGlobals();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const run = (argv: string[], env: Record<string, string> = {}, fetch?: typeof globalThis.fetch) => {
  let t = 0;
  return runEval({
    argv: [...argv, `--out=${tmp()}`],
    env,
    now: () => new Date("2026-12-13T10:00:00.000Z"),
    clock: () => (t += 7),
    fetch,
  });
};

/** A manifest in a temp dir whose cases point back at the repository's synthetic set. */
function manifest(cases: unknown[]): string {
  const dir = tmp();
  const file = join(dir, "manifest.json");
  writeFileSync(file, JSON.stringify({ version: 1, companyTaxId: "1234567890", cases }));
  return file;
}
const temelXml = resolve("tests/fixtures/einvoice/temel-satis.xml");
const realCase = {
  id: "gercek-1",
  origin: "real",
  kind: "digital",
  input: { kind: "generated-pdf" },
  oracle: { kind: "xml", path: temelXml },
  fake: { kind: "oracle" },
};

describe("Slice 17 — evaluation harness", () => {
  it("AC17.1 report: EXTRACTED rate, field accuracy, quarantine mix, latency, cost (JSON + MD)", async () => {
    const { report, json, md } = await run(["--adapter=fake", `--set=${SET}`]);
    expect(reportSchema.parse(JSON.parse(readFileSync(json, "utf8")))).toEqual(report);
    const digital = report.groups.find((g) => g.origin === "synthetic" && g.kind === "digital");
    expect(digital).toMatchObject({
      cases: 5,
      extractedWithoutCorrection: { correct: 2, total: 5 },
      expectedOutcomeMatched: { correct: 3, total: 5 },
      quarantine: { PARSE_FAILED: 1, UNSUPPORTED_CONTENT: 1, ARITHMETIC_MISMATCH: 1 },
      latencyMs: { median: 7, max: 7 },
      costPerDocument: { computedCases: 0, averageUsdE8: null },
    });
    expect(Object.keys(digital?.fieldAccuracy ?? {})).toEqual([
      ...HEADER_FIELDS,
      "lineCount",
      ...LINE_FIELDS.map((f) => `lines.${f}`),
    ]);
    const text = readFileSync(md, "utf8");
    for (const s of ["Düzeltmesiz EXTRACTED", "Alan | Doğruluk", "Gecikme", "Belge başı maliyet"]) {
      expect(text).toContain(s);
    }
  });

  it("AC17.2 XML oracle: kuruş-exact fields; a misread line or number is counted per field", async () => {
    const { report } = await run(["--adapter=fake", `--set=${SET}`]);
    const byId = new Map(report.cases.map((c) => [c.id, c]));
    const perfect = byId.get("temel-satis-pdf");
    expect(perfect?.outcome).toBe("EXTRACTED");
    for (const s of Object.values(perfect?.fields ?? {})) expect(s.correct).toBe(s.total);
    expect(byId.get("belge-iskonto-pdf")).toMatchObject({
      outcome: "ARITHMETIC_MISMATCH",
      fields: { "lines.vatMinor": { correct: 2, total: 3 }, netMinor: { correct: 1, total: 1 } },
    });
    expect(byId.get("temel-satis-tarama")).toMatchObject({
      outcome: "EXTRACTED",
      fields: { invoiceNo: { correct: 0, total: 1 }, netMinor: { correct: 1, total: 1 } },
    });
    expect(byId.get("kdv-sifir-tarama")).toMatchObject({
      outcome: "PARSE_FAILED",
      cause: "SCHEMA_INVALID",
    });
    expect(byId.get("elle-usd-pdf")).toMatchObject({
      outcome: "UNSUPPORTED_CONTENT",
      expectedOutcome: "UNSUPPORTED_CONTENT",
    });
  });

  it("AC17.2 field accuracy definition: invoice no by D1 key; missing lines and PARSE_FAILED are wrong", () => {
    const [c] = loadCases(SET);
    if (!c) throw new Error("no case");
    const reformatted = { ...c.oracle, invoiceNo: "sgf-2026 000000101" };
    const same = scoreFields(c.oracle, gateExtraction({ ok: true, raw: reformatted }));
    expect(same.invoiceNo).toEqual({ correct: 1, total: 1 });
    const oneLine = { ...c.oracle, lines: c.oracle.lines.slice(0, 1) };
    const short = scoreFields(c.oracle, gateExtraction({ ok: true, raw: oneLine }));
    expect(short.lineCount).toEqual({ correct: 0, total: 1 });
    expect(short["lines.netMinor"]).toEqual({ correct: 1, total: 2 });
    const failed = scoreFields(c.oracle, gateExtraction({ ok: false, reason: "TIMEOUT" }));
    expect(Object.values(failed).every((s) => s.correct === 0)).toBe(true);
  });

  it("AC17.2 an XML whose oracle carries an XML-only cause is refused, never silently dropped", () => {
    const variant = VARIANTS.find((v) => v.name === "hassasiyet-tutar");
    if (!variant) throw new Error("variant missing");
    const dir = tmp();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "precision.xml"), variantXml(variant));
    const file = manifest([
      {
        ...realCase,
        id: "hassasiyet",
        origin: "synthetic",
        oracle: { kind: "xml", path: join(dir, "precision.xml") },
      },
    ]);
    expect(() => loadCases(file)).toThrow(
      /case hassasiyet: XML oracle is not a clean mapping \(PRECISION_UNSUPPORTED/,
    );
  });

  it("AC17.3 one table per origin × kind, no blended score, warning without real cases", async () => {
    const { report, md } = await run(["--adapter=fake", `--set=${SET}`]);
    expect(report.groups.map((g) => `${g.origin}/${g.kind}`)).toEqual([
      "synthetic/digital",
      "synthetic-degraded/scan",
    ]);
    expect(Object.keys(report)).toEqual([
      "generatedAt",
      "adapter",
      "model",
      "manifest",
      "notices",
      "prices",
      "groups",
      "cases",
    ]);
    expect(report.notices[0]).toBe(NOTICE.noReal);
    expect(report.notices).toContain(NOTICE.duplicate);
    expect(report.notices).toContain(NOTICE.ascii);
    for (const g of report.groups) expect(g.quarantine.DUPLICATE_CONFLICT).toBe("ölçülmedi");
    const text = readFileSync(md, "utf8");
    expect(text).toContain("Tür: dijital PDF");
    expect(text).toContain("Tür: tarama-fotoğraf");
    expect(text).toContain("| DUPLICATE_CONFLICT | ölçülmedi |");
  });

  it("AC17.6 the fake run never touches the network", async () => {
    const spy = vi.fn(() => Promise.reject(new Error("network")));
    vi.stubGlobal("fetch", spy);
    const { report } = await run(["--adapter=fake", `--set=${SET}`]);
    expect(report.cases).toHaveLength(7);
    expect(spy).not.toHaveBeenCalled();
  });

  it("AC17.6 a real adapter without its key stops naming the variables, before any call", async () => {
    const spy = vi.fn();
    await expect(run(["--adapter=gemini", `--set=${SET}`], {}, spy)).rejects.toThrow(
      new EvalStop("eval: GEMINI_API_KEY, GEMINI_MODEL required"),
    );
    await expect(
      run(["--adapter=anthropic", `--set=${SET}`], { ANTHROPIC_MODEL: "m" }, spy),
    ).rejects.toThrow("eval: ANTHROPIC_API_KEY required");
    expect(spy).not.toHaveBeenCalled();
  });

  it("AC17.8 / Q5 refuses to run under NODE_ENV=production", async () => {
    await expect(
      run(["--adapter=fake", `--set=${SET}`], { NODE_ENV: "production" }),
    ).rejects.toThrow("eval: refused under NODE_ENV=production");
  });

  it("CLI: exits non-zero with the missing variable names (npm run eval)", () => {
    const res = spawnSync(
      process.execPath,
      ["--import", "tsx", "src/eval/run.ts", "--adapter=gemini", `--set=${SET}`],
      { encoding: "utf8", env: { PATH: process.env.PATH ?? "" } },
    );
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("eval: GEMINI_API_KEY, GEMINI_MODEL required");
  });

  it("owner decision: real cases need EVAL_REAL_DATA_CONFIRMED=kvkk, Gemini also the paid-tier flag", async () => {
    const set = manifest([realCase]);
    const spy = vi.fn();
    const keys = {
      ANTHROPIC_API_KEY: "k",
      ANTHROPIC_MODEL: "m",
      GEMINI_API_KEY: "k",
      GEMINI_MODEL: "m",
    };
    await expect(run(["--adapter=anthropic", `--set=${set}`], keys, spy)).rejects.toThrow(
      "eval: EVAL_REAL_DATA_CONFIRMED=kvkk required to send real cases",
    );
    await expect(
      run(["--adapter=gemini", `--set=${set}`], { ...keys, EVAL_REAL_DATA_CONFIRMED: "kvkk" }, spy),
    ).rejects.toThrow("eval: EVAL_GEMINI_PAID_TIER=confirmed required to send real cases");
    expect(spy).not.toHaveBeenCalled();
    // The fake adapter sends nothing anywhere, so it needs no declaration.
    const { report } = await run(["--adapter=fake", `--set=${set}`]);
    expect(report.notices).toContain(NOTICE.noFlags);
    expect(report.notices).not.toContain(NOTICE.noReal);
  });
});
