import { useId, useState } from "react";
import { periodEnded } from "../../../domain/budget";
import type { EnvelopeRow } from "../../api";
import { errorCodeOf } from "../../api-error";
import { useI18n } from "../../i18n/provider";
import { useClosePeriod } from "../../queries/budget";
import { Button } from "../../ui/controls";
import { ConfirmDialog } from "../../ui/dialog";

/**
 * AC10.3: FINANCE closes the envelope's period, behind a confirmation (it cannot be undone).
 * A5: until the Istanbul month is over the button stays visible but disabled; the server decides.
 */
export function ClosePeriod({ env, title }: { env: EnvelopeRow; title: string }) {
  const { t } = useI18n();
  const close = useClosePeriod(env.id);
  const [open, setOpen] = useState(false);
  const hintId = useId();
  const ended = periodEnded(env.period, new Date());
  const c = t.budget.close;
  const dismiss = () => {
    setOpen(false);
    close.reset();
  };
  return (
    <>
      <Button
        small
        disabled={!ended}
        aria-describedby={ended ? undefined : hintId}
        onClick={() => setOpen(true)}
      >
        {c.button}…
      </Button>
      {!ended && (
        <p id={hintId} className="mute">
          {c.notEnded}
        </p>
      )}
      {open && (
        <ConfirmDialog
          title={c.title}
          ok={c.button}
          pending={close.isPending}
          error={close.isError ? errorCodeOf(close.error) : null}
          onClose={dismiss}
          onConfirm={() => close.mutate(undefined, { onSuccess: () => setOpen(false) })}
        >
          <p>{c.intro(title)}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
