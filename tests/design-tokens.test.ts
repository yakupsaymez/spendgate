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

// Every text/background pair the Eşik screens render (WCAG 1.4.3, AA 4.5:1;
// docs/archive/DESIGN-esik-v4.md §3).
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
    expect([...palette.keys()].filter((name) => !name?.startsWith("sv-")).sort()).toEqual(
      ["acc", "bg", "ctl", "ink", "line", "mute", "on-acc", "s1", "s2", "sel", "stop"].sort(),
    );
  });
});

/** docs/DESIGN.md §4, by token name. */
const SAVAK_COLOURS = {
  "sv-ground": "#d8d6cd",
  "sv-surface": "#f2f1eb",
  "sv-surface-2": "#c9c7bd",
  "sv-ink": "#171b1d",
  "sv-ink-2": "#474d50",
  "sv-line": "#b4b2a8",
  "sv-line-strong": "#6a6f71",
  "sv-iron": "#2a2f32",
  "sv-on-iron": "#f2f1eb",
  "sv-pass": "#1f4d3f",
  "sv-pass-ground": "#c9d6cb",
  "sv-stop": "#853f23",
  "sv-stop-ground": "#e4cfc2",
  "sv-hand": "#6b5210",
  "sv-hand-ground": "#e3d5a8",
  "sv-focus": "#1f4d3f",
  "sv-pending": "#8fa3b3",
  "sv-brace": "#536f86",
  "sv-strip": "#171b1d",
};

const GROUNDS = ["sv-ground", "sv-surface", "sv-surface-2"] as const;
const onEveryGround = (...names: string[]) =>
  names.flatMap((fg) => GROUNDS.map((bg) => [fg, bg] as [string, string]));
const isKnownLow = ([fg, bg]: [string, string]) =>
  KNOWN_LOW.some(([lowFg, lowBg]) => fg === lowFg && bg === lowBg);

/**
 * Pairs that miss their threshold in the frozen design. docs/DESIGN.md §4.1 names them and says
 * what follows: no small text in the hand colour on the second surface, and no meaning left to
 * the slate or the thin line alone. The measured value stays here, so a change is seen.
 */
const KNOWN_LOW: [fg: string, bg: string, ratio: number, threshold: number][] = [
  ["sv-hand", "sv-surface-2", 4.3625, 4.5],
  ["sv-pending", "sv-ground", 1.7896, 3],
  ["sv-pending", "sv-surface", 2.30303, 3],
  ["sv-pending", "sv-surface-2", 1.5374, 3],
  ["sv-line", "sv-ground", 1.4604, 3],
  ["sv-line", "sv-surface", 1.8794, 3],
  ["sv-line", "sv-surface-2", 1.2545, 3],
];

const SAVAK_TEXT: [string, string][] = [
  ...onEveryGround("sv-ink", "sv-ink-2", "sv-pass", "sv-stop", "sv-hand"),
  ["sv-pass", "sv-pass-ground"],
  ["sv-stop", "sv-stop-ground"],
  ["sv-hand", "sv-hand-ground"],
  ["sv-on-iron", "sv-iron"],
  ["sv-on-iron", "sv-strip"],
  ["sv-surface-2", "sv-strip"],
];

const SAVAK_SHAPES: [string, string][] = [
  ...onEveryGround("sv-line-strong", "sv-focus", "sv-brace", "sv-pending", "sv-line", "sv-iron"),
  // The strip's focus line is the light colour: the green one would read 1.81 there.
  ["sv-on-iron", "sv-strip"],
];

describe("AC25.11: Savak tokens meet WCAG AA, or are listed as known low", () => {
  it("holds exactly the colours of docs/DESIGN.md §4", () => {
    const savak = [...palette].filter(([name]) => name?.startsWith("sv-"));
    expect(Object.fromEntries(savak)).toEqual(SAVAK_COLOURS);
  });

  it.each(SAVAK_TEXT.filter((p) => !isKnownLow(p)))("text --%s on --%s ≥ 4.5:1", (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(SAVAK_SHAPES.filter((p) => !isKnownLow(p)))("shape --%s on --%s ≥ 3:1", (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  it.each(KNOWN_LOW)("known low --%s on --%s is %f, under %f", (fg, bg, ratio, threshold) => {
    expect(contrast(fg, bg)).toBeCloseTo(ratio, 4);
    expect(contrast(fg, bg)).toBeLessThan(threshold);
  });
});
