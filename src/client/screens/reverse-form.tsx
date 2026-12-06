import { type FormEvent, useState } from "react";
import { errorCodeOf } from "../api-error";
import { formatMinor } from "../format/money";
import { useI18n } from "../i18n/provider";
import { useReverse } from "../queries/budget";
import { Button, Field } from "../ui/controls";
import { Stack } from "../ui/layout";
import { ErrorNotice } from "../ui/notice";

/** Row 17 (L2–L4): FINANCE reverses a POSTED document in full, only with a reason. */
export function ReverseForm({
  id,
  netMinor,
  onDone,
}: {
  id: string;
  netMinor: number | null;
  onDone: (message: string) => void;
}) {
  const { t, lang } = useI18n();
  const reverse = useReverse(id);
  const [reason, setReason] = useState("");
  const r = t.budget.reverse;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    reverse.mutate(reason, { onSuccess: () => onDone(t.common.actions.reverse.done) });
  };

  return (
    <form className="reverse" onSubmit={onSubmit} aria-labelledby="reverse-title">
      <Stack gap={3}>
        <h3 id="reverse-title">{r.title}</h3>
        <p>{r.intro(formatMinor(netMinor === null ? null : -netMinor, lang))}</p>
        <Field label={r.reason} wide>
          {(p) => (
            <textarea
              {...p}
              className="input input--area"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          )}
        </Field>
        <div>
          <Button
            type="submit"
            variant="reversal"
            disabled={reverse.isPending || reason.trim() === ""}
          >
            {t.common.actions.reverse.label}
          </Button>
        </div>
        {reverse.isError && <ErrorNotice code={errorCodeOf(reverse.error)} />}
      </Stack>
    </form>
  );
}
