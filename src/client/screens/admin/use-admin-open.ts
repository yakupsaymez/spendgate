import { useCallback, useLayoutEffect, useState } from "react";

/** What an open row or new form is doing; `null` shows the row's actions. */
export type Step = "new" | "edit" | "archive" | "unarchive";
type Section = "departments" | "users";
export type Open = {
  section: Section;
  /** `null`: the section's new form, above its rows. */
  id: string | null;
  step: Step | null;
  /** The step that has just succeeded, said beside the row's actions until something else. */
  done: Step | null;
};

/**
 * One row or one new form is open at a time. While `frozen` (a request runs, or it had no answer)
 * nothing else opens or closes. `focus` names a `data-focus` element that takes the focus as soon
 * as it is on screen and can.
 */
export function useAdminOpen() {
  const [open, setOpen] = useState<Open | null>(null);
  const [frozen, setFrozen] = useState(false);
  const [wanted, focus] = useState<string | null>(null);

  // A layout effect: the focus moves before the next key can arrive, never under one's typing.
  useLayoutEffect(() => {
    if (wanted === null) return;
    const el = document.querySelector<HTMLElement>(`[data-focus="${wanted}"]`);
    if (!el || el.matches(":disabled")) return;
    el.focus();
    focus(null);
  });

  const hold = useCallback((on: boolean) => setFrozen(on), []);

  return {
    open,
    frozen,
    focus,
    hold,
    /** A press on a row: opens it, or closes the one that is open. */
    toggle(section: Section, id: string) {
      if (frozen) return;
      focus(null);
      const same = open?.section === section && open.id === id;
      setOpen(same ? null : { section, id, step: null, done: null });
    },
    start(section: Section, id: string | null, step: Step) {
      if (frozen) return;
      focus(null);
      setOpen({ section, id, step, done: null });
    },
    /** Vazgeç and Escape: first the step, then the row. Focus goes back where it came from. */
    back() {
      if (frozen || !open) return;
      const { section, id, step } = open;
      if (step === null || id === null) {
        setOpen(null);
        focus(`${section}:${id === null ? "new" : `row:${id}`}`);
      } else {
        setOpen({ section, id, step: null, done: null });
        focus(`${section}:action:${step}`);
      }
    },
    /** The request went through: the row stays open and says what was done. */
    finish(section: Section, id: string, step: Step) {
      setFrozen(false);
      setOpen({ section, id, step: null, done: step });
      focus(`${section}:row:${id}`);
    },
    close() {
      setFrozen(false);
      setOpen(null);
    },
  };
}

export type AdminOpen = ReturnType<typeof useAdminOpen>;
