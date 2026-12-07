import { useEffect, useRef } from "react";
import { describeTarget, type KeyAction, resolveKey } from "./keymap";

/**
 * One window keydown listener for a screen. The handler returns true when it used the action;
 * only then is the browser default prevented. The APPROVER page never mounts this (DESIGN §7.4).
 */
export function useKeymap(handler: (action: KeyAction) => boolean): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return;
      const action = resolveKey(e, {
        ...describeTarget(e.target),
        dialogOpen: document.querySelector("dialog[open]") !== null,
      });
      if (action && ref.current(action)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
