import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const root = join(process.cwd(), "src/client");
const filesEnding = (ending: RegExp, dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return filesEnding(ending, path);
    return ending.test(name) ? [path] : [];
  });
const allCss = filesEnding(/\.css$/, root).map((p) => [p, readFileSync(p, "utf8")] as const);
const tokens = readFileSync(join(root, "tokens.css"), "utf8");
const isSavak = (css: string) => css.includes("@layer savak {");

const ESIK_FILES = ["nunito-sans.woff2", "source-code-pro.woff2"];
const BARLOW = "Barlow Semi Condensed";
/** File, family, weight in @font-face, OS/2 weight class and, for a variable font, its axis. */
const SAVAK_FONTS = [
  ["barlow-semi-condensed-400.woff2", BARLOW, "400", 400, null],
  ["barlow-semi-condensed-500.woff2", BARLOW, "500", 500, null],
  ["barlow-semi-condensed-600.woff2", BARLOW, "600", 600, null],
  ["chivo-mono.woff2", "Chivo Mono", "400 500", 500, [400, 500]],
  ["zilla-slab-600.woff2", "Zilla Slab", "600", 600, null],
] as const;

// The archived text keeps the Eşik section numbers (ADR-0022 §10).
describe("Eşik and Savak fonts (docs/archive/DESIGN-esik-v4.md §2; docs/DESIGN.md §3)", () => {
  it("ships exactly the listed files, each family with its OFL licence", () => {
    for (const f of [
      "OFL-NunitoSans.txt",
      "OFL-SourceCodePro.txt",
      "OFL-BarlowSemiCondensed.txt",
      "OFL-ChivoMono.txt",
      "OFL-ZillaSlab.txt",
    ]) {
      expect(existsSync(join(root, "fonts", f)), f).toBe(true);
      expect(readFileSync(join(root, "fonts", f), "utf8"), f).toContain("SIL OPEN FONT LICENSE");
    }
    expect(
      readdirSync(join(root, "fonts"))
        .filter((f) => f.endsWith(".woff2"))
        .sort(),
    ).toEqual([...ESIK_FILES, ...SAVAK_FONTS.map(([file]) => file)].sort());
  });

  it("declares every face in tokens.css, from the repository's own files", () => {
    const faces = [...tokens.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body = ""]) => ({
      family: /font-family:\s*"([^"]+)"/.exec(body)?.[1],
      file: /url\("\.\/fonts\/([^"]+)"\)/.exec(body)?.[1],
      weight: /font-weight:\s*([^;]+);/.exec(body)?.[1],
    }));
    expect(faces).toEqual([
      { family: "Nunito Sans", file: "nunito-sans.woff2", weight: "400 600" },
      { family: "Source Code Pro", file: "source-code-pro.woff2", weight: "400 500" },
      ...SAVAK_FONTS.map(([file, family, weight]) => ({ family, file, weight })),
    ]);
    expect(allCss.filter(([, css]) => css.includes("@font-face")).map(([p]) => p)).toEqual([
      join(root, "tokens.css"),
    ]);
  });

  it("asks for nothing outside the application (AC25.2)", () => {
    const html = readFileSync(join(process.cwd(), "index.html"), "utf8");
    for (const [path, css] of [...allCss, ["index.html", html] as const]) {
      expect(css, path).not.toMatch(/@import|https?:\/\/|url\(\s*["']?\/\//);
    }
    const scripts = filesEnding(/\.tsx?$/, root);
    expect(scripts.length).toBeGreaterThan(50);
    expect(scripts.filter((p) => /https?:\/\//.test(readFileSync(p, "utf8")))).toEqual([]);
  });

  it("never asks for a weight above 600; 700+ does not exist", () => {
    for (const [path, css] of allCss) {
      for (const m of css.matchAll(/(?:font-weight:|--w-[a-z]+:)\s*(\d{3})(?:\s+(\d{3}))?/g)) {
        expect(Number(m[2] ?? m[1]), path).toBeLessThanOrEqual(600);
      }
      expect(css, path).not.toMatch(/font-weight:\s*(bold|bolder)/);
    }
  });

  it("keeps 600 to headings and the selected row on the Eşik screens", () => {
    const heading = /(h1|h2|h3|\.brand|aria-current="true"\] \.r-name)/;
    for (const [path, css] of allCss.filter(([, css]) => !isSavak(css))) {
      for (const m of css.matchAll(/([^{}]+)\{[^}]*font-weight:\s*var\(--w-heading\)/g)) {
        expect(m[1]?.trim(), path).toMatch(heading);
      }
    }
  });
});

const KNOWN_TAGS =
  "cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill";

/** The tables of a woff2 file as stored: W3C WOFF2 §4–§5, one brotli stream in directory order. */
function woff2Tables(file: string): Map<string, Buffer> {
  const buf = readFileSync(join(root, "fonts", file));
  expect(buf.toString("latin1", 0, 4), file).toBe("wOF2");
  let at = 48;
  const base128 = () => {
    let value = 0;
    for (;;) {
      const byte = buf.readUInt8(at++);
      value = value * 128 + (byte & 0x7f);
      if (byte < 0x80) return value;
    }
  };
  const directory = Array.from({ length: buf.readUInt16BE(12) }, () => {
    const flags = buf.readUInt8(at++);
    const known = (flags & 0x3f) * 5;
    let tag = KNOWN_TAGS.slice(known, known + 4);
    if ((flags & 0x3f) === 0x3f) {
      tag = buf.toString("latin1", at, at + 4);
      at += 4;
    }
    const length = base128();
    const nullTransform = tag === "glyf" || tag === "loca" ? 3 : 0;
    return { tag, length: flags >> 6 === nullTransform ? length : base128() };
  });
  const data = brotliDecompressSync(buf.subarray(at, at + buf.readUInt32BE(20)));
  let offset = 0;
  return new Map(
    directory.map(({ tag, length }) => {
      const table = data.subarray(offset, offset + length);
      offset += length;
      return [tag, table] as const;
    }),
  );
}

/** Code points with a real glyph (cmap format 4; glyph 0 is the missing-glyph box). */
function codePoints(cmap: Buffer): Set<number> {
  const found = new Set<number>();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const sub = cmap.subarray(cmap.readUInt32BE(8 + i * 8));
    if (sub.readUInt16BE(0) !== 4) continue;
    const size = sub.readUInt16BE(6);
    for (let seg = 0; seg < size; seg += 2) {
      const [end, start] = [sub.readUInt16BE(14 + seg), sub.readUInt16BE(16 + size + seg)];
      const delta = sub.readUInt16BE(16 + size * 2 + seg);
      const rangeAt = 16 + size * 3 + seg;
      const range = sub.readUInt16BE(rangeAt);
      for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
        const raw = range === 0 ? cp : sub.readUInt16BE(rangeAt + range + (cp - start) * 2);
        if (raw !== 0 && ((raw + delta) & 0xffff) !== 0) found.add(cp);
      }
    }
  }
  return found;
}

const table = (tables: Map<string, Buffer>, tag: string): Buffer => {
  const found = tables.get(tag);
  if (!found) throw new Error(`no ${tag} table`);
  return found;
};

describe("AC25.2: the Savak subsets, read from the files", () => {
  it.each(SAVAK_FONTS)("%s has the Turkish letters, ₺ − ≤ ≠ and table digits", (file) => {
    const tables = woff2Tables(file);
    const has = codePoints(table(tables, "cmap"));
    const needed = "ÇĞİÖŞÜçğıöşüÂâÎîÛû₺−≤≥≠·…’“”–—0123456789";
    expect([...needed].filter((c) => !has.has(c.codePointAt(0) ?? 0))).toEqual([]);
    const gsub = table(tables, "GSUB");
    const list = gsub.readUInt16BE(6);
    const features = Array.from({ length: gsub.readUInt16BE(list) }, (_, i) =>
      gsub.toString("latin1", list + 2 + i * 6, list + 6 + i * 6),
    );
    expect(features).toContain("tnum");
  });

  it("measures a missing glyph as missing: the arrows are drawn, not typed (ADR-0025 §1)", () => {
    for (const file of ["barlow-semi-condensed-400.woff2", "chivo-mono.woff2"]) {
      const has = codePoints(table(woff2Tables(file), "cmap"));
      const arrows = [0x2190, 0x2192].filter((cp) => has.has(cp));
      expect(arrows, file).toEqual([]);
    }
  });

  it.each(SAVAK_FONTS)("%s carries no weight above 600", (file, _family, _face, weight, axis) => {
    const tables = woff2Tables(file);
    expect(table(tables, "OS/2").readUInt16BE(4)).toBe(weight);
    const fvar = tables.get("fvar");
    if (axis === null) {
      expect(fvar).toBeUndefined();
      return;
    }
    if (!fvar) throw new Error(`${file} has no fvar table`);
    expect(fvar.readUInt16BE(8)).toBe(1);
    const at = fvar.readUInt16BE(4);
    expect(fvar.toString("latin1", at, at + 4)).toBe("wght");
    expect([fvar.readInt32BE(at + 4) / 65536, fvar.readInt32BE(at + 12) / 65536]).toEqual(axis);
  });
});
