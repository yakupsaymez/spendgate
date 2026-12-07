import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(process.cwd(), "src/client");
const cssFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith(".css") ? [path] : [];
  });
const allCss = cssFiles(root).map((p) => [p, readFileSync(p, "utf8")] as const);
const tokens = readFileSync(join(root, "tokens.css"), "utf8");

describe("Eşik fonts (DESIGN §2)", () => {
  it("ships exactly the two families, each with its OFL licence", () => {
    for (const f of [
      "nunito-sans.woff2",
      "source-code-pro.woff2",
      "OFL-NunitoSans.txt",
      "OFL-SourceCodePro.txt",
    ]) {
      expect(existsSync(join(root, "fonts", f)), f).toBe(true);
    }
    expect(
      readdirSync(join(root, "fonts"))
        .filter((f) => f.endsWith(".woff2"))
        .sort(),
    ).toEqual(["nunito-sans.woff2", "source-code-pro.woff2"]);
    const families = [...tokens.matchAll(/font-family:\s*"([^"]+)"/g)].map((m) => m[1]);
    expect(families).toEqual(["Nunito Sans", "Source Code Pro"]);
    expect(allCss.filter(([, css]) => css.includes("@font-face")).map(([p]) => p)).toEqual([
      join(root, "tokens.css"),
    ]);
  });

  it("never asks for a weight above 600; 700+ does not exist", () => {
    for (const [path, css] of allCss) {
      for (const m of css.matchAll(/(?:font-weight:|--w-[a-z]+:)\s*(\d{3})/g)) {
        expect(Number(m[1]), path).toBeLessThanOrEqual(600);
      }
      expect(css, path).not.toMatch(/font-weight:\s*(bold|bolder)/);
    }
  });

  it("keeps 600 to headings and the selected row", () => {
    const heading = /(h1|h2|h3|\.brand|aria-current="true"\] \.r-name)/;
    for (const [path, css] of allCss) {
      for (const m of css.matchAll(/([^{}]+)\{[^}]*font-weight:\s*var\(--w-heading\)/g)) {
        expect(m[1]?.trim(), path).toMatch(heading);
      }
    }
  });
});
