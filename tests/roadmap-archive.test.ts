import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// ADR-0027 §1: slices 13A–24 live in the archive, and a text there that takes effect in a later
// slice is copied word for word under that slice's own criterion.
const roadmap = readFileSync("docs/ROADMAP.md", "utf8");
const archive = readFileSync("docs/archive/ROADMAP-v3.md", "utf8");
const old = readFileSync("docs/archive/ROADMAP-v1-v2.md", "utf8");

const definitions = (text: string) =>
  [...text.matchAll(/\*\*(AC\d+[A-Z]?\.\d+)(?=\*\*| \()/g)].map((m) => m[1] as string);
const slices = (text: string) => [...text.matchAll(/^## Dilim (\w+)/gm)].map((m) => m[1]);

/** The lines from `- **<ac>**` up to the next criterion. */
function criterion(ac: string) {
  const lines = roadmap.split("\n");
  const start = lines.findIndex((l) => l.startsWith(`- **${ac}**`));
  const length = lines.slice(start + 1).findIndex((l) => !l.startsWith("  "));
  return start === -1 ? [] : lines.slice(start + 1, start + 1 + length);
}

describe("roadmap and v3 archive (ADR-0027 §1)", () => {
  it("keeps 13A–24 in the archive and 25–46 in the roadmap", () => {
    expect(slices(archive)).toEqual(
      "13A 13B 14 15 16 17 18 19 20 21 22 23 23B 23C 23D 24".split(" "),
    );
    expect(slices(roadmap)[0]).toBe("25");
    expect(slices(roadmap).at(-1)).toBe("46");
    expect(roadmap).not.toContain("## Özet");
  });

  it("defines every AC id in one place only", () => {
    const all = [roadmap, archive, old].flatMap((text) => [...new Set(definitions(text))]);
    expect(all.filter((id, i) => all.indexOf(id) !== i)).toEqual([]);
  });

  it("copies each text that takes effect later under its slice, naming what it replaces", () => {
    const later = archive.split("\n").flatMap((line, i, lines) => {
      if (!/^ {2}- \*\*Dilim \d+'\p{L}+ itibaren/u.test(line)) return [];
      return [{ line, replaces: definitions(lines[i - 1] as string)[0] as string }];
    });
    const targets = { "AC27.3": ["AC16.4"], "AC29.8": ["AC18.1"] };
    const expected = { ...targets, "AC33.4": ["AC15.11", "AC23D.2", "AC23D.7"] };
    expect(later.map((t) => t.replaces).sort()).toEqual(Object.values(expected).flat().sort());
    for (const [target, replaced] of Object.entries(expected)) {
      const lines = criterion(target);
      expect(lines, target).toHaveLength(replaced.length * 2);
      replaced.forEach((ac, i) => {
        expect(lines[i * 2], ac).toMatch(new RegExp(`^ {2}- ${ac.replace(".", "\\.")}'`));
        expect(lines[i * 2 + 1]).toBe(later.find((t) => t.replaces === ac)?.line);
      });
    }
  });
});
