import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DICTIONARIES } from "../src/client/i18n/dictionary";

const root = process.cwd();
const filesIn = (dir: string): string[] =>
  readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(root, path)).isDirectory() ? filesIn(path) : [path];
  });
const read = (path: string) => readFileSync(join(root, path), "utf8");

const OLD_NAME = /spend\s*gate/i;
/** The old logo split the name with a tag, so a plain search missed it: look without tags too. */
const hasOldName = (source: string) =>
  OLD_NAME.test(source) || OLD_NAME.test(source.replace(/<[^<>]*>/g, ""));

describe("AC25.1: Savak is the last style layer", () => {
  it("declares the order once, before any rule", () => {
    const base = read("src/client/base.css");
    expect(base.split("\n")[0]).toBe("@layer reset, base, primitives, screens, savak;");
    const orders = filesIn("src/client")
      .filter((p) => p.endsWith(".css"))
      .flatMap((p) => [...read(p).matchAll(/@layer [^{;]+;/g)].map((m) => m[0]));
    expect(orders).toHaveLength(1);
  });
});

describe("AC25.3: the product is called Savak in the client", () => {
  it("finds a name that markup splits", () => {
    expect(hasOldName('<span>\n  Spend\n  <i aria-hidden="true" />\n  Gate\n</span>')).toBe(true);
    expect(hasOldName("<span>Savak</span>")).toBe(false);
  });

  it("has no trace of the old name in the client sources or the page title", () => {
    const sources = ["index.html", ...filesIn("src/client").filter((p) => /\.(tsx?|css)$/.test(p))];
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.filter((p) => hasOldName(read(p)))).toEqual([]);
    expect(read("index.html")).toContain("<title>Savak</title>");
  });

  it("names the application in both dictionaries", () => {
    expect(DICTIONARIES.tr.common.appName).toBe("Savak");
    expect(DICTIONARIES.en.common.appName).toBe("Savak");
  });

  it("gives the Turkish suffixes the new name needs", () => {
    const { tr, en } = DICTIONARIES;
    expect(tr.labels.errors.FORBIDDEN_ORIGIN.fix).toBe(
      "Savak'ı kendi adresinden açıp yeniden deneyin.",
    );
    expect(tr.documents.einvoice.ticari).toBe(
      "Savak'taki onay ya da ret GİB'e iletilmez. Ticari faturaya kabul ya da red yanıtı, faturanın alıcıya iletilmesinden itibaren 8 gün içinde entegratörden ya da GİB portalından ayrıca verilmelidir. Savak bu süreyi izlemez.",
    );
    expect(en.labels.errors.FORBIDDEN_ORIGIN.fix).toBe(
      "Open Savak from its own address and try again.",
    );
    const turkish = filesIn("src/client/i18n/tr").map(read).join("\n");
    expect(turkish).not.toMatch(/Savak'(?:i|te|teki|e|in|den)(?!\p{L})/u);
  });
});
