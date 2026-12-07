import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/client/tokens.css"), "utf8");
const palette = new Map(
  [...css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]] as const),
);

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(fg: string, bg: string): number {
  const [a, b] = [luminance(token(fg)), luminance(token(bg))].sort((x, y) => y - x);
  return ((a as number) + 0.05) / ((b as number) + 0.05);
}

function token(name: string): string {
  const hex = palette.get(name);
  if (!hex) throw new Error(`token --${name} has no hex value`);
  return hex;
}

// Every text/background pair the screens render (WCAG 1.4.3, AA 4.5:1; DESIGN §3.1).
const TEXT_PAIRS: [string, string][] = [
  ["ink", "bg"],
  ["ink", "s1"],
  ["ink", "s2"],
  ["ink", "sel"],
  ["mute", "bg"],
  ["mute", "s1"],
  ["mute", "s2"],
  ["mute", "sel"],
  ["on-acc", "acc"],
  ["stop", "bg"],
  ["stop", "s1"],
  ["stop", "sel"],
  ["bg", "ink"],
];

// Control boundaries, the selected-row bar and the focus ring (WCAG 1.4.11, 3:1).
const UI_PAIRS: [string, string][] = [
  ["ctl", "bg"],
  ["ctl", "s1"],
  ["acc", "bg"],
  ["acc", "sel"],
  ["stop", "bg"],
];

describe("Eşik tokens meet WCAG AA", () => {
  it.each(TEXT_PAIRS)("text --%s on --%s ≥ 4.5:1", (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(UI_PAIRS)("control --%s on --%s ≥ 3:1", (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  it("keeps raw colours in tokens.css only, one semantic layer", () => {
    expect([...palette.keys()].sort()).toEqual(
      ["acc", "bg", "ctl", "ink", "line", "mute", "on-acc", "s1", "s2", "sel", "stop"].sort(),
    );
  });
});
