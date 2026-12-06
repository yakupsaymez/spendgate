import { useRef, useState } from "react";
import { periodOf } from "../../domain/budget";
import { errorCodeOf } from "../api-error";
import { formatMinor } from "../format/money";
import { formatPeriod } from "../format/time";
import { useI18n } from "../i18n/provider";
import { useSubmit } from "../queries/documents";
import { Button } from "../ui/controls";
import { TearSlip } from "../ui/kocan";
import { Cluster, Stack } from "../ui/layout";
import { DoneNotice, ErrorNotice, ProblemNotice } from "../ui/notice";

/**
 * Rows 9, 10, 15. The approval link leaves the server only in the SUBMIT response (A2): it lives
 * in this component's state, never in the query cache or storage, and tearing the slip drops it.
 */
export function SubmitSlip({
  id,
  submittable,
  expired,
  netMinor,
  invoiceDate,
  onDone,
}: {
  id: string;
  submittable: boolean;
  expired: boolean;
  netMinor: number | null;
  invoiceDate: string | null;
  onDone: (message: string) => void;
}) {
  const { t, lang } = useI18n();
  const submit = useSubmit(id);
  const [link, setLink] = useState<string | null>(null);
  const [torn, setTorn] = useState(false);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const input = useRef<HTMLInputElement>(null);
  const s = t.documents.submit;
  const action = expired ? t.common.actions.resubmit : t.common.actions.submit;

  if (link || torn) {
    const copyLink = () => {
      if (!link) return;
      navigator.clipboard.writeText(link).then(
        () => setCopy("copied"),
        () => {
          setCopy("failed");
          input.current?.select();
        },
      );
    };
    return (
      <TearSlip title={s.title} torn={torn} tornNote={s.torn}>
        <Stack gap={3}>
          <ProblemNotice problem={{ what: s.warning, fix: "" }} />
          <label className="field">
            <span className="field-label">{s.linkLabel}</span>
            <input ref={input} className="input input--figure" readOnly value={link ?? ""} />
          </label>
          <Cluster gap={3}>
            <Button variant="primary" onClick={copyLink}>
              {t.common.actions.copyLink.label}
            </Button>
            <Button
              onClick={() => {
                setLink(null);
                setTorn(true);
              }}
            >
              {t.common.actions.tear.label}
            </Button>
          </Cluster>
          {copy === "copied" && <DoneNotice>{t.common.actions.copyLink.done}</DoneNotice>}
          {copy === "failed" && <ProblemNotice problem={s.copyFailed} />}
        </Stack>
      </TearSlip>
    );
  }
  if (!submittable) return null;

  const period = invoiceDate ? formatPeriod(periodOf(invoiceDate), lang) : "";
  return (
    <section className="slip-intent" aria-labelledby="submit-title">
      <Stack gap={3}>
        <h3 id="submit-title">{s.title}</h3>
        <p>{expired ? s.expiredIntro : s.intro(formatMinor(netMinor, lang), period)}</p>
        <div>
          <Button
            variant="primary"
            disabled={submit.isPending}
            onClick={() =>
              submit.mutate(undefined, {
                onSuccess: ({ approvalLink }) => {
                  setLink(`${window.location.origin}${approvalLink}`);
                  submit.reset();
                  onDone(action.done);
                },
              })
            }
          >
            {action.label}
          </Button>
        </div>
        {submit.isError && <ErrorNotice code={errorCodeOf(submit.error)} />}
      </Stack>
    </section>
  );
}
