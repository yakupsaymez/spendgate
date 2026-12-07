/** DESIGN §7.3, as a pure function: key event + context → one action, or nothing. */
export type KeyAction =
  | { kind: "palette" }
  | { kind: "help" }
  | { kind: "escape" }
  | { kind: "move"; dir: 1 | -1 }
  | { kind: "enter" }
  | { kind: "tab"; index: number }
  | { kind: "nextPeriod" }
  | { kind: "upload" }
  | { kind: "nextJob" }
  | { kind: "edit" }
  | { kind: "save" }
  | { kind: "submit" }
  | { kind: "discard" };

export type KeyInput = {
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
};

export type KeyContext = {
  /** Focus is in an input, select, textarea or contenteditable. */
  typing: boolean;
  /** A modal dialog (palette, help, confirmation) is open. */
  dialogOpen: boolean;
  /** Focus is on a control (button, non-row link, summary) that handles Enter/Space itself. */
  onControl: boolean;
};

const TYPING = new Set(["INPUT", "SELECT", "TEXTAREA"]);

/** The focus target of a key event, described for `resolveKey`. */
export function describeTarget(
  target: EventTarget | null,
): Pick<KeyContext, "typing" | "onControl"> {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement))
    return { typing: false, onControl: false };
  const typing = TYPING.has(target.tagName) || target.isContentEditable;
  const onControl = !typing && target.closest("button, a:not([data-row]), summary") !== null;
  return { typing, onControl };
}

export function resolveKey(e: KeyInput, ctx: KeyContext): KeyAction | null {
  const mod = e.metaKey || e.ctrlKey;
  // ⌘K works everywhere, even while typing or with a dialog open (it toggles the palette).
  if (mod && e.key.toLowerCase() === "k") return { kind: "palette" };
  if (ctx.dialogOpen) return null;
  if (mod && e.key === "Enter") return { kind: "save" };
  if (e.key === "Escape") return { kind: "escape" };
  if (ctx.typing || mod || e.altKey) return null;

  switch (e.key) {
    case "?":
      return { kind: "help" };
    case "ArrowDown":
    case "j":
      return { kind: "move", dir: 1 };
    case "ArrowUp":
    case "k":
      return { kind: "move", dir: -1 };
    case "D":
      return e.shiftKey ? { kind: "nextPeriod" } : null;
    case "u":
      return { kind: "upload" };
    case "n":
      return { kind: "nextJob" };
  }
  if (/^[1-5]$/.test(e.key)) return { kind: "tab", index: Number(e.key) - 1 };
  // Enter/Space on a focused control belong to that control.
  if (ctx.onControl) return null;
  switch (e.key) {
    case "Enter":
      return { kind: "enter" };
    case "e":
      return { kind: "edit" };
    case "s":
      return { kind: "submit" };
    case "Backspace":
    case "Delete":
      return { kind: "discard" };
  }
  return null;
}
