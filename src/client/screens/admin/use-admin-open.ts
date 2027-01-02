import { useCallback, useLayoutEffect, useState } from "react";
import { useLeaveGuard } from "../../ui/leave-guard";

/** What an open row or new form is doing; `null` shows the row's actions. */
export type DepartmentStep = "new" | "edit" | "archive" | "unarchive";
export type UserStep = "new" | "reset" | "disable" | "enable";
type Step = DepartmentStep | UserStep;
export type Section = "departments" | "users";
export type Open = {
  section: Section;
  /** `null`: the section's new form, above its rows. */
  id: string | null;
  step: Step | null;
  /** The step that has just succeeded, said beside the row's actions until something else. */
  done: Step | null;
};

const find = (name: string) => document.querySelector<HTMLElement>(`[data-focus="${name}"]`);

/**
 * One row or one new form is open at a time. While `frozen` (a request runs, or it had no answer)
 * nothing else opens or closes. `focus` names a `data-focus` element that takes the focus as soon
 * as it is on screen and can; `otherwise` takes it when the named one is not on screen or is closed.
 * A form reports what is typed in it; whatever would drop that asks first (AC37.8).
 */
export function useAdminOpen() {
  const [open, setOpen] = useState<Open | null>(null);
  const [frozen, setFrozen] = useState(false);
  const [running, setRunning] = useState(false);
  const [unsaved, setUnsaved] = useState(0);
  const [field, setField] = useState("");
  const [wanted, setWanted] = useState<{ name: string; otherwise?: string } | null>(null);
  const focus = useCallback(
    (name: string | null, otherwise?: string) =>
      setWanted(name === null ? null : { name, otherwise }),
    [],
  );
  const leave = useLeaveGuard({ count: unsaved, blocked: running, onStay: () => focus(field) });

  // A layout effect: the focus moves before the next key can arrive, never under one's typing.
  useLayoutEffect(() => {
    if (wanted === null) return;
    const named = find(wanted.name);
    const gone = !named || named.matches(":disabled");
    const el = wanted.otherwise && gone ? find(wanted.otherwise) : named;
    if (!el || el.matches(":disabled")) return;
    el.focus();
    setWanted(null);
  });

  const hold = useCallback((still: boolean, busy: boolean) => {
    setFrozen(still);
    setRunning(busy);
  }, []);
  /** How many values are typed and not saved, and the field to go back to. */
  const report = useCallback((count: number, name: string) => {
    setUnsaved(count);
    setField(name);
  }, []);

  return {
    open,
    frozen,
    running,
    leave,
    focus,
    hold,
    report,
    /** A press anywhere on a row: opens it, or closes the one that is open. Its button is focused. */
    toggle(section: Section, id: string) {
      if (frozen) return;
      leave.ask(() => {
        focus(`${section}:row:${id}`);
        const same = open?.section === section && open.id === id;
        setOpen(same ? null : { section, id, step: null, done: null });
      });
    },
    start(section: Section, id: string | null, step: Step) {
      if (frozen) return;
      // Asked for what is already open (from the palette): nothing is dropped, nothing changes.
      if (open?.section === section && open.id === id && open.step === step) return;
      leave.ask(() => {
        focus(null);
        setOpen({ section, id, step, done: null });
      });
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
        // Someone else's change may have taken the button away; the row is always there.
        focus(`${section}:action:${step}`, `${section}:row:${id}`);
      }
    },
    /** The request went through: the row stays open and says what was done. */
    finish(section: Section, id: string, step: Step) {
      hold(false, false);
      setOpen({ section, id, step: null, done: step });
      focus(`${section}:row:${id}`);
    },
    close() {
      hold(false, false);
      setOpen(null);
    },
  };
}

export type AdminOpen = ReturnType<typeof useAdminOpen>;
