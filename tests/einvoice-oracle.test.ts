import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { compileOracle, ORACLE_DIR, validateXml } from "./oracle/schematron.ts";

const FIXTURES = join(process.cwd(), "tests/fixtures/einvoice");

// AC15.12: a fixture either passes the GİB schematron or names every message it fails with.
// Anything not listed here must pass. Keys are file names under tests/fixtures/einvoice/.
const EXPECTED_FAIL: Record<string, { reason: string; messages: string[] }> = {};

function once(text: string, from: string, to: string): string {
  expect(text.split(from)).toHaveLength(2);
  return text.replace(from, to);
}

describe("e-Fatura schematron oracle (N9, AC15.12)", () => {
  let sef = "";
  beforeAll(async () => {
    sef = (await compileOracle()).sef;
  }, 120_000);

  it("K1 vendored skeleton and GİB schematron match SHA256SUMS byte for byte, nothing extra", () => {
    const sums = readFileSync(join(ORACLE_DIR, "SHA256SUMS"), "utf8").trim().split("\n");
    const listed = sums.map((line) => {
      const [hash, path] = line.split(/\s+/);
      const actual = createHash("sha256")
        .update(readFileSync(join(ORACLE_DIR, path ?? "")))
        .digest("hex");
      expect(actual, path).toBe(hash);
      return path;
    });
    const present = ["gib", "skeleton"].flatMap((dir) =>
      readdirSync(join(ORACLE_DIR, dir)).map((name) => `${dir}/${name}`),
    );
    expect(present.sort()).toEqual(listed.sort());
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

  describe("AC15.12 every fixture passes or is marked expected-fail", () => {
    const names = readdirSync(FIXTURES)
      .filter((name) => name.endsWith(".xml"))
      .sort();

    it("lists no expected-fail entry without a fixture", () => {
      for (const name of Object.keys(EXPECTED_FAIL)) expect(names).toContain(name);
    });

    it.each(names)("%s", (name) => {
      const found = validateXml(sef, readFileSync(join(FIXTURES, name), "utf8")).map((f) => f.text);
      const expected = EXPECTED_FAIL[name];
      if (!expected) expect(found).toEqual([]);
      else expect([...new Set(found)].sort()).toEqual([...expected.messages].sort());
    });
  });
});
