import { useEffect, useRef, useState } from "react";
import type { Layer } from "./desk-keys";
import { focusList } from "./desk-states";

export const rowButton = (id: string) =>
  document.querySelector<HTMLElement>(`.sv-desk [data-row="${id}"]`);

/** A dialog that closes gives the focus back to what opened it (its removal would drop it). */
export function useLayerFocus(layer: Layer, setLayer: (layer: Layer) => void) {
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (layer !== null) return;
    if (opener.current?.isConnected) opener.current.focus();
    opener.current = null;
  }, [layer]);
  const show = (next: Layer) => {
    if (next && !layer) opener.current = document.activeElement as HTMLElement | null;
    setLayer(next);
  };
  /** What the layer started takes the focus itself. */
  const forget = () => {
    opener.current = null;
  };
  return [show, forget] as const;
}

/**
 * Where the focus goes after a change that takes away what had it: the groups, the list's #main, or
 * the full screen's document (on purpose only: its heading or first fix field).
 */
export function useViewFocus(full: boolean, loaded: boolean) {
  const [head, setHead] = useState<"head" | "fix" | null>(null);
  // What was pressed, or the row itself, leaves with the filter it changes.
  const toGroups = useRef(false);
  useEffect(() => {
    if (!toGroups.current) return;
    toGroups.current = false;
    focusList();
  });

  // The full screen and the list each have their own #main: focus it once the list is drawn.
  const toMain = useRef(false);
  useEffect(() => {
    if (full || !toMain.current) return;
    toMain.current = false;
    document.getElementById("main")?.focus();
  });

  useEffect(() => {
    if (!head || !full || !loaded) return;
    const fix =
      head === "fix" ? document.querySelector<HTMLElement>(".full #fix [data-fix]") : null;
    const target = fix ?? document.getElementById("pn-h");
    if (!target) return;
    target.focus();
    setHead(null);
  });

  return { toGroups, toMain, setHead };
}

/** The row that gets the focus, and gets it back when it is drawn anew somewhere else. */
export function useRowFocus() {
  const refocus = useRef<{ id: string; placed: boolean } | null>(null);
  useEffect(() => {
    const want = refocus.current;
    const button = want && rowButton(want.id);
    if (!want || !button) return;
    const at = document.activeElement;
    if (!want.placed || at === document.body) {
      button.focus();
      button.scrollIntoView({ block: "nearest" });
      want.placed = true;
    } else if (at !== button) {
      // The operator has gone elsewhere.
      refocus.current = null;
    }
  });
  return (id: string | null) => {
    refocus.current = id ? { id, placed: false } : null;
  };
}
