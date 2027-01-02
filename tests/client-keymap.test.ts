import { describe, expect, it } from "vitest";
import { type KeyContext, resolveKey } from "../src/client/screens/keys/keymap";

const key = (k: string, mods: Partial<{ shift: boolean; meta: boolean; ctrl: boolean }> = {}) => ({
  key: k,
  shiftKey: mods.shift ?? false,
  metaKey: mods.meta ?? false,
  ctrlKey: mods.ctrl ?? false,
  altKey: false,
});
const idle: KeyContext = { typing: false, dialogOpen: false, onControl: false };
const typing: KeyContext = { ...idle, typing: true };

describe("keymap (DESIGN §7.3)", () => {
  it("maps the single keys of the desk", () => {
    expect(resolveKey(key("j"), idle)).toEqual({ kind: "move", dir: 1 });
    expect(resolveKey(key("ArrowUp"), idle)).toEqual({ kind: "move", dir: -1 });
    // Slice 29 (AC29.15): the tabs are gone, and with them the keys 1–5.
    for (const digit of ["1", "2", "3", "4", "5"]) {
      expect(resolveKey(key(digit), idle), digit).toBeNull();
    }
    expect(resolveKey(key("D", { shift: true }), idle)).toEqual({ kind: "nextPeriod" });
    expect(resolveKey(key("n"), idle)).toEqual({ kind: "nextJob" });
    expect(resolveKey(key("u"), idle)).toEqual({ kind: "upload" });
    expect(resolveKey(key("e"), idle)).toEqual({ kind: "edit" });
    expect(resolveKey(key("?"), idle)).toEqual({ kind: "help" });
  });

  it("only opens confirmations for submit and discard; nothing completes on one key", () => {
    expect(resolveKey(key("s"), idle)).toEqual({ kind: "submit" });
    expect(resolveKey(key("Backspace"), idle)).toEqual({ kind: "discard" });
    expect(resolveKey(key("Delete"), idle)).toEqual({ kind: "discard" });
  });

  it("switches single keys off while typing, but keeps ⌘K, ⌘↵ and Esc", () => {
    for (const k of ["j", "k", "s", "e", "n", "u", "1", "?", "Backspace", "Enter"]) {
      expect(resolveKey(key(k), typing), k).toBeNull();
    }
    expect(resolveKey(key("k", { meta: true }), typing)).toEqual({ kind: "palette" });
    expect(resolveKey(key("Enter", { ctrl: true }), typing)).toEqual({ kind: "save" });
    expect(resolveKey(key("Escape"), typing)).toEqual({ kind: "escape" });
  });

  it("ignores everything but ⌘K while a dialog is open", () => {
    const open = { ...idle, dialogOpen: true };
    for (const k of ["j", "s", "Backspace", "Escape", "Enter", "?"]) {
      expect(resolveKey(key(k), open), k).toBeNull();
    }
    expect(resolveKey(key("Enter", { meta: true }), open)).toBeNull();
    expect(resolveKey(key("K", { ctrl: true }), open)).toEqual({ kind: "palette" });
  });

  it("leaves Enter and action keys to a focused control", () => {
    const onButton = { ...idle, onControl: true };
    expect(resolveKey(key("Enter"), onButton)).toBeNull();
    expect(resolveKey(key("s"), onButton)).toBeNull();
    expect(resolveKey(key("j"), onButton)).toEqual({ kind: "move", dir: 1 });
  });

  // Slice 29: a desk row is a button. Enter is its own (it opens and closes the row); S, ⌫ and E
  // still act on the open row.
  it("keeps the action keys on a focused desk row and leaves it Enter", () => {
    const onRow = { ...idle, onRow: true };
    expect(resolveKey(key("Enter"), onRow)).toBeNull();
    expect(resolveKey(key("s"), onRow)).toEqual({ kind: "submit" });
    expect(resolveKey(key("e"), onRow)).toEqual({ kind: "edit" });
    expect(resolveKey(key("Backspace"), onRow)).toEqual({ kind: "discard" });
    expect(resolveKey(key("Escape"), onRow)).toEqual({ kind: "escape" });
  });
});
