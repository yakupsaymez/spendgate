import { useEffect, useRef } from "react";
import type { Layer } from "./desk-keys";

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
  return (next: Layer) => {
    if (next && !layer) opener.current = document.activeElement as HTMLElement | null;
    setLayer(next);
  };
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
