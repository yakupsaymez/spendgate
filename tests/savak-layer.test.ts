import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { checkDesignLock } from "../scripts/boundaries/design-lock.mjs";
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

const uncommented = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
/** Every stylesheet of the savak layer, the shared one first. */
const savakSheets = () =>
  filesIn("src/client")
    .filter((p) => p.endsWith(".css") && /@layer savak\s*\{/.test(read(p)))
    .map((p) => [p, uncommented(read(p))] as const);

describe("AC25.1: the savak stylesheets", () => {
  it("are the shared one and the login screen's", () => {
    expect(savakSheets().map(([p]) => p)).toEqual([
      "src/client/screens/login/login.css",
      "src/client/ui/savak.css",
    ]);
  });

  it("hold nothing outside the layer, and every selector starts with .sv-", () => {
    for (const [path, css] of savakSheets()) {
      expect(css.trim(), path).toMatch(/^@layer savak \{[\s\S]*\}$/);
      expect(css.match(/^@layer/gm), path).toHaveLength(1);
      const selectors = [...css.matchAll(/([^{};]+)\{/g)]
        .map((m) => (m[1] ?? "").trim())
        .filter((s) => !s.startsWith("@"))
        .flatMap((s) => s.split(",").map((part) => part.trim()));
      expect(selectors.length, path).toBeGreaterThan(5);
      expect(
        selectors.filter((s) => !s.startsWith(".sv-")),
        path,
      ).toEqual([]);
    }
  });

  it("pass the design lock where it is not exempt (docs/DESIGN.md §12)", () => {
    const report = (rel: string, source: string) => {
      const found: string[] = [];
      checkDesignLock(rel, source, (line: number, message: string) =>
        found.push(`${line}: ${message}`),
      );
      return found;
    };
    const bad = ".sv-x { margin: 3px; color: #fff; }";
    expect(report("src/client/screens/x.css", bad)).toHaveLength(2);
    for (const [path, css] of savakSheets()) {
      expect(report("src/client/screens/x.css", css), path).toEqual([]);
    }
    expect(report("src/client/screens/x.tsx", read("src/client/ui/savak.tsx"))).toEqual([]);
  });

  it("change the layout at 768 and 1200 only, and write no other raw px", () => {
    const conditions = savakSheets().flatMap(([, css]) =>
      [...css.matchAll(/@(?:media|container)\s*([^{]+)\{/g)].map((m) => (m[1] ?? "").trim()),
    );
    expect([...new Set(conditions)].sort()).toEqual(["(min-width: 1200px)", "(min-width: 768px)"]);
    // A token's own name may end in px (--sp-2px); a value never does.
    const rawPx = (css: string) =>
      css.replace(/@media[^{]+\{/g, "").match(/(?<![\w.-])-?[\d.]+px/g) ?? [];
    expect(rawPx("a { top: var(--sp-2px); left: -3px; width: calc(1.5px * 2) }")).toHaveLength(2);
    for (const [path, css] of savakSheets()) expect(rawPx(css), path).toEqual([]);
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
