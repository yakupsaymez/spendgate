import { useState } from "react";
import { errorCodeOf } from "../api-error";
import { useI18n } from "../i18n/provider";
import { useDiscard } from "../queries/documents";
import { Button } from "../ui/controls";
import { Cluster, Stack } from "../ui/layout";
import { ErrorNotice } from "../ui/notice";

/** Rows 8, 11, 16: DISCARD is terminal, so it asks once more with the consequence spelled out. */
export function DiscardControl({ id, onDone }: { id: string; onDone: (message: string) => void }) {
  const { t } = useI18n();
  const discard = useDiscard(id);
  const [confirming, setConfirming] = useState(false);
  const action = t.common.actions.discard;

  return (
    <Stack gap={3}>
      {confirming ? (
        <fieldset className="confirm">
          <legend className="visually-hidden">{action.label}</legend>
          <Stack gap={3}>
            <p>{t.documents.discard.confirm}</p>
            <Cluster gap={3}>
              <Button
                variant="danger"
                onClick={() => discard.mutate(undefined, { onSuccess: () => onDone(action.done) })}
                disabled={discard.isPending}
              >
                {action.label}
              </Button>
              <Button onClick={() => setConfirming(false)}>{t.common.actions.cancel.label}</Button>
            </Cluster>
          </Stack>
        </fieldset>
      ) : (
        <div>
          <Button variant="danger" onClick={() => setConfirming(true)}>
            {action.label}
          </Button>
        </div>
      )}
      {discard.isError && <ErrorNotice code={errorCodeOf(discard.error)} />}
    </Stack>
  );
}
