import { useState } from "react";
import type { EnvelopeRow } from "../../api";
import { errorCodeOf } from "../../api-error";
import { useI18n } from "../../i18n/provider";
import { useClosePeriod } from "../../queries/budget";
import { Button } from "../../ui/controls";
import { ConfirmDialog } from "../../ui/dialog";

/** AC10.3: FINANCE closes the envelope's period, behind a confirmation (it cannot be undone). */
export function ClosePeriod({ env, title }: { env: EnvelopeRow; title: string }) {
  const { t } = useI18n();
  const close = useClosePeriod(env.id);
  const [open, setOpen] = useState(false);
  const c = t.budget.close;
  const dismiss = () => {
    setOpen(false);
    close.reset();
  };
  return (
    <>
      <Button small onClick={() => setOpen(true)}>
        {c.button}…
      </Button>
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
