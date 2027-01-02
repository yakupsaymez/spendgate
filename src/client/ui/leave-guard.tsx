import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "../i18n/provider";
import { Dialog } from "./dialog";
import { SvButton } from "./savak";

/** The window in the middle of the page; the focus starts on the button that keeps what is typed. */
function LeaveWindow({
  count,
  onStay,
  onDiscard,
}: {
  count: number;
  onStay: () => void;
  onDiscard: () => void;
}) {
  const { t } = useI18n();
  const l = t.common.leave;
  const id = useId();
  const stay = useRef<HTMLButtonElement>(null);
  // Runs after the dialog's own effect has shown it; a hidden button takes no focus.
  useEffect(() => stay.current?.focus(), []);
  return (
    <Dialog labelledBy={id} role="alertdialog" className="sv-leave" onClose={onStay}>
      <p id={id}>
        <b>{l.question}</b> {l.unsaved(count)}
      </p>
      <div>
        <SvButton onClick={onDiscard}>{l.discard}</SvButton>
        <SvButton tone="light" ref={stay} onClick={onStay}>
          {l.stay}
        </SvButton>
      </div>
    </Dialog>
  );
}

/**
 * Leaving with values that are not saved asks first (docs/DESIGN.md §7, rule 26). The page says how
 * many there are and sends every way out through `ask`; a reload or a closed tab gets the browser's
 * own warning. While `blocked`, no way leads out.
 */
export function useLeaveGuard({
  count,
  blocked,
  onStay,
}: {
  count: number;
  blocked: boolean;
  onStay: () => void;
}) {
  const [pending, setPending] = useState<{ go: () => void } | null>(null);
  const dirty = count > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return {
    asking: pending !== null,
    ask(go: () => void) {
      if (blocked) return;
      if (dirty) setPending({ go });
      else go();
    },
    window: pending && (
      <LeaveWindow
        count={count}
        onStay={() => {
          setPending(null);
          onStay();
        }}
        onDiscard={() => {
          setPending(null);
          pending.go();
        }}
      />
    ),
  };
}
