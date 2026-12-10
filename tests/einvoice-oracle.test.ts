import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { EXPECTED_FAIL } from "./fixtures/einvoice/oracle-expected.ts";
import {
  EINVOICE_FIXTURES as FIXTURES,
  VARIANTS,
  variantXml,
} from "./fixtures/einvoice/synthetic.ts";
import { compileOracle, ORACLE_DIR, validateXml } from "./oracle/schematron.ts";

/** Every SHA256SUMS line matches its file byte for byte, and `dirs` hold nothing unlisted. */
function expectSums(root: string, dirs: string[]): void {
  const sums = readFileSync(join(root, "SHA256SUMS"), "utf8").trim().split("\n");
  const listed = sums.map((line) => {
    const [hash, path] = line.split(/\s+/);
    const actual = createHash("sha256")
      .update(readFileSync(join(root, path ?? "")))
      .digest("hex");
    expect(actual, path).toBe(hash);
    return path;
  });
  const present = dirs.flatMap((dir) =>
    readdirSync(join(root, dir)).map((name) => `${dir}/${name}`),
  );
  expect(present.sort()).toEqual(listed.sort());
}

function once(text: string, from: string, to: string): string {
  expect(text.split(from)).toHaveLength(2);
  return text.replace(from, to);
}

describe("e-Fatura schematron oracle (N9, AC15.12)", () => {
  let sef = "";
  beforeAll(async () => {
    const compiled = await compileOracle();
    sef = compiled.sef;
    // C5 evidence: CI has no cache, so its log carries the fresh compile time.
    if (!compiled.cached) console.info(`einvoice oracle: fresh compile ${compiled.ms} ms`);
  }, 120_000);

  it("K1 vendored skeleton and GİB schematron match SHA256SUMS byte for byte, nothing extra", () => {
    expectSums(ORACLE_DIR, ["gib", "skeleton"]);
  });

  it("GİB sample fixtures are byte copies listed in SHA256SUMS, nothing extra", () => {
    expectSums(FIXTURES, ["gib", "reject/gib"]);
  });

  it("K1 the unmodified GİB schematron compiles", () => {
    expect(sef).toMatch(/validator\.sef\.json$/);
  });

  describe("K2 deliberately broken copies fail with the expected assert", () => {
    const base = () => readFileSync(join(FIXTURES, "temel-satis.xml"), "utf8");
    const texts = (xml: string) => validateXml(sef, xml).map((f) => f.text);

    it("the unbroken base passes", () => {
      expect(texts(base())).toEqual([]);
    });

    it("(a) a Main context extending a Common abstract rule: UUIDCheck", () => {
      const xml = once(
        base(),
        "<cbc:UUID>3B1F6E2A-9C4D-4E7B-8A15-2D6C0F9E7A41</cbc:UUID>",
        "<cbc:UUID>not-a-uuid</cbc:UUID>",
      );
      expect(texts(xml)).toEqual([
        "Geçersiz cbc:UUID elemanı değeri. cbc:UUID elemanı UUID formatında olmalıdır.",
      ]);
    });

    it("(b) Main's own let type=efatura selects the e-Fatura ProfileID list", () => {
      const xml = once(
        base(),
        "<cbc:ProfileID>TEMELFATURA</cbc:ProfileID>",
        "<cbc:ProfileID>EARSIVFATURA</cbc:ProfileID>",
      );
      expect(texts(xml)).toEqual([
        "Geçersiz cbc:ProfileID elemanı değeri : 'EARSIVFATURA'. Geçerli cbc:ProfileID değerleri için ProfileIDType listesine bakınız.",
      ]);
    });

    it("(c) the code list: an InvoiceTypeCode outside UBL-TR_Codelist", () => {
      const xml = once(
        base(),
        "<cbc:InvoiceTypeCode>SATIS</cbc:InvoiceTypeCode>",
        "<cbc:InvoiceTypeCode>YENITIP</cbc:InvoiceTypeCode>",
      );
      expect(texts(xml)).toEqual([
        "Geçersiz cbc:InvoiceTypeCode elemanı değeri : 'YENITIP'. Geçerli cbc:InvoiceTypeCode değerleri için kod listesine bakınız.",
      ]);
    });
  });

  // reject/ holds 413/415 inputs (DOCTYPE, XXE, foreign roots): they never reach the mapping, and
  // the oracle's own parser must not be handed an entity attack (ADR-0010 §1).
  describe("AC15.12 every fixture passes or is marked expected-fail", () => {
    const xmlIn = (dir: string) =>
      readdirSync(join(FIXTURES, dir))
        .filter((name) => name.endsWith(".xml"))
        .map((name) => (dir === "." ? name : `${dir}/${name}`));
    const files = [...xmlIn("."), ...xmlIn("gib")].sort();
    const cases: [string, () => string][] = [
      ...files.map((key): [string, () => string] => [
        key,
        () => readFileSync(join(FIXTURES, key), "utf8"),
      ]),
      ...VARIANTS.map((v): [string, () => string] => [v.name, () => variantXml(v)]),
    ];

    it("lists no expected-fail entry without a fixture, and every entry has a reason", () => {
      const keys = cases.map(([key]) => key);
      for (const [key, entry] of Object.entries(EXPECTED_FAIL)) {
        expect(keys).toContain(key);
        expect(entry.reason.length, key).toBeGreaterThan(0);
        expect(entry.messages.length, key).toBeGreaterThan(0);
      }
    });

    it.each(cases)("%s", (key, xml) => {
      const found = validateXml(sef, xml()).map((f) => f.text);
      const expected = EXPECTED_FAIL[key];
      if (!expected) expect(found).toEqual([]);
      else expect([...new Set(found)].sort()).toEqual([...expected.messages].sort());
    });
  });
});
