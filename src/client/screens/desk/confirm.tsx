import type { DeskRow } from "../../../contracts/desk";
import { errorCodeOf } from "../../api-error";
import { formatAmount } from "../../format/money";
import { useI18n } from "../../i18n/provider";
import { useDiscard, useSubmit } from "../../queries/documents";
import { ConfirmDialog } from "../../ui/dialog";
import { Code } from "../../ui/marks";
import type { BandLink } from "./link-band";

const Subject = ({ row }: { row: DeskRow }) => {
  const { lang } = useI18n();
  return (
    <p>
      {row.invoiceNo ? <Code>{row.invoiceNo}</Code> : row.fileName}
      {row.netMinor !== null && <> · {formatAmount(row.netMinor, row.currency, lang)}</>}
    </p>
  );
};

/** SUBMIT: holds the net in the envelope; a 409 under the lock is explained here (DESIGN §8f). */
export function SubmitDialog({
  row,
  envelope,
  onClose,
  onSubmitted,
}: {
  row: DeskRow;
  envelope: string;
  onClose: () => void;
  onSubmitted: (links: BandLink[]) => void;
}) {
  const { t } = useI18n();
  const submit = useSubmit(row.id);
  const d = t.desk.submitDialog;
  return (
    <ConfirmDialog
      title={d.title}
      ok={
        row.status === "EXPIRED" ? t.common.actions.resubmit.label : t.common.actions.submit.label
      }
      pending={submit.isPending}
      error={submit.isError ? errorCodeOf(submit.error) : null}
      onClose={onClose}
      onConfirm={() =>
        submit.mutate(undefined, {
          onSuccess: (res) => {
            // The link leaves the mutation cache at once; only the band keeps it, in memory.
            submit.reset();
            onSubmitted(res.links);
          },
        })
      }
    >
      <Subject row={row} />
      <p>{d.note(envelope)}</p>
    </ConfirmDialog>
  );
}

export function DiscardDialog({
  row,
  onClose,
  onDiscarded,
}: {
  row: DeskRow;
  onClose: () => void;
  onDiscarded: () => void;
}) {
  const { t } = useI18n();
  const discard = useDiscard(row.id);
  const d = t.desk.discardDialog;
  return (
    <ConfirmDialog
      title={d.title}
      ok={t.common.actions.discard.label}
      pending={discard.isPending}
      error={discard.isError ? errorCodeOf(discard.error) : null}
      onClose={onClose}
      onConfirm={() => discard.mutate(undefined, { onSuccess: onDiscarded })}
    >
      <Subject row={row} />
      <p>{d.note}</p>
    </ConfirmDialog>
  );
}
