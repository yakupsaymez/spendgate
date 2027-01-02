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
  it("are the shared two, Yönetim's two, the approver's, the desk's and the login screen's", () => {
    expect(savakSheets().map(([p]) => p)).toEqual([
      "src/client/screens/admin/events.css",
      "src/client/screens/admin/yonetim.css",
      "src/client/screens/approver/approver.css",
      "src/client/screens/desk/budget-bar.css",
      "src/client/screens/desk/desk-row.css",
      "src/client/screens/desk/desk-strip.css",
      "src/client/screens/desk/desk.css",
      "src/client/screens/desk/row-actions.css",
      "src/client/screens/login/login.css",
      "src/client/ui/savak-shell.css",
      "src/client/ui/savak.css",
    ]);
  });

  // Every sheet is loaded at once: one class with two meanings lets a screen restyle another.
  it("give the Desk and the signed-in shell no class of the same name", () => {
    const classes = (keep: (path: string) => boolean) =>
      new Set(
        savakSheets()
          .filter(([path]) => keep(path))
          // A selector's own first class says whose box it is.
          .flatMap(([, css]) => [...css.matchAll(/(?:^|[{},])\s*\.(sv-[\w-]+)/g)])
          .map((m) => m[1] ?? ""),
      );
    const desk = classes((p) => p.includes("/screens/desk/"));
    const others = classes((p) => p.includes("/screens/admin/") || p.endsWith("savak-shell.css"));
    expect(desk.size).toBeGreaterThan(20);
    expect(others.size).toBeGreaterThan(20);
    expect([...desk].filter((name) => others.has(name))).toEqual([]);
  });

  // #179 (AC27.14): the one rule that reaches past the page's own box. It names html and body only
  // while a Savak page is on screen, so an old screen's ground stays as it was.
  const GROUND = ["html:has(.sv-page)", "body:has(.sv-page)"];

  it("hold nothing outside the layer, and every selector starts with .sv- but the ground's", () => {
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
      ).toEqual(path === "src/client/ui/savak.css" ? GROUND : []);
    }
  });

  it("the ground's rule sets the background and nothing else; base.css keeps the old one", () => {
    const css = uncommented(read("src/client/ui/savak.css"));
    const rule = /html:has\(\.sv-page\),\s*body:has\(\.sv-page\)\s*\{([^}]*)\}/.exec(css);
    expect(rule?.[1]?.trim()).toBe("background: var(--sv-ground);");
    expect(read("src/client/base.css")).toMatch(/\n {2}body \{\n {4}background: var\(--bg\);/);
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
    expect(tr.documents.einvoice.ticari.answer).toContain("Savak'taki karar");
    expect(en.labels.errors.FORBIDDEN_ORIGIN.fix).toBe(
      "Open Savak from its own address and try again.",
    );
    const turkish = filesIn("src/client/i18n/tr").map(read).join("\n");
    expect(turkish).not.toMatch(/Savak'(?:i|te|teki|e|in|den)(?!\p{L})/u);
  });
});

describe("AC27.3 (L18): the commercial invoice warning", () => {
  /** Word for word from docs/ROADMAP.md, AC27.3. */
  const TICARI = {
    tr: [
      "Ticari fatura: Savak'taki karar GİB'e gitmez. Yanıtı 8 gün içinde ayrıca verin.",
      "Savak bu süreyi izlemez.",
    ],
    en: [
      "Commercial invoice: Your decision in Savak does not reach GİB. Respond there separately within 8 days.",
      "Savak does not track this deadline.",
    ],
  } as const;

  it.each(["tr", "en"] as const)(
    "is the same two lines in the %s dictionary and in DESIGN",
    (l) => {
      const { answer, untracked } = DICTIONARIES[l].documents.einvoice.ticari;
      expect([answer, untracked]).toEqual(TICARI[l]);
      const design = read("docs/DESIGN.md");
      expect(design).toContain(`- ${l.toUpperCase()}: "${answer}" / "${untracked}"`);
    },
  );
});
