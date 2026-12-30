import { useEffect, useId, useRef } from "react";
import type { ApprovalView } from "../../api";
import { departmentLabel } from "../../format/department";
import { formatMinor } from "../../format/money";
import { formatMoment, formatPeriod } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import type { useDecide } from "../../queries/budget";
import { SvMark, SvStandingNote } from "../../ui/savak";

type Decided = NonNullable<ReturnType<typeof useDecide>["data"]>;

/** Who did it and when, as a rubber stamp: the word over the time and the role, never a name. */
function Stamp({
  tone,
  word,
  time,
  role,
}: {
  tone: "ink" | "pass" | "stop";
  word: string;
  time: string;
  role: string;
}) {
  return (
    <span className={`sv-stamp sv-stamp--${tone}`}>
      <b>{word}</b> <span>{time}</span> <span>{role}</span>
    </span>
  );
}

/**
 * The decision as the server recorded it (Makbuz, RetMakbuzu). The link is used up, so nothing
 * here opens the invoice; the role is on the stamp and is not said again (C-6).
 */
export function Receipt({ doc, decided, now }: { doc: ApprovalView; decided: Decided; now: Date }) {
  const { t, lang } = useI18n();
  const a = t.approval;
  const r = a.receipt;
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);

  const approved = decided.decision === "approve";
  const amount = formatMinor(doc.netMinor, lang);
  const at = (instant: string) => formatMoment(instant, lang, now);
  const department = departmentLabel(t, doc.departmentName, doc.departmentArchived);
  const steps = [
    { mark: "pass", name: r.steps.gate, time: doc.gatePassedAt },
    { mark: "pending", name: r.steps.approval, time: doc.submittedAt },
    approved
      ? ({ mark: "posted", name: r.steps.posted, time: decided.decidedAt } as const)
      : ({ mark: "rejected", name: r.steps.rejected, time: decided.decidedAt } as const),
  ] as const;

  return (
    <div className="sv-ap-receipt">
      <div>
        <h1 ref={title} tabIndex={-1} aria-describedby={id}>
          {r.title}
        </h1>
        <p id={id}>{approved ? r.approved(amount) : r.rejected(amount)}</p>
      </div>
      <dl className="sv-ap-stamps">
        <div>
          <dt>{r.submittedBy}</dt>
          <dd>
            <Stamp
              tone="ink"
              word={r.stamps.submitted}
              time={at(doc.submittedAt)}
              role={a.actors.OPERATOR}
            />
          </dd>
        </div>
        <div>
          <dt>{approved ? r.approvedBy : r.rejectedBy}</dt>
          <dd>
            <Stamp
              tone={approved ? "pass" : "stop"}
              word={approved ? r.stamps.approved : r.stamps.rejected}
              time={`${at(decided.decidedAt)} (${a.istanbul})`}
              role={a.roles[doc.approverRole]}
            />
          </dd>
        </div>
      </dl>
      <dl className="sv-ap-receipt-facts">
        {doc.supplierName && (
          <div>
            <dt>{r.supplier}</dt>
            <dd>{doc.supplierName}</dd>
          </div>
        )}
        <div>
          <dt>{a.facts.invoiceNo}</dt>
          <dd className="sv-code">{doc.invoiceNo}</dd>
        </div>
        <div>
          <dt>{r.budget}</dt>
          <dd>{`${department} · ${formatPeriod(doc.period, lang)}`}</dd>
        </div>
      </dl>
      {doc.einvoiceProfile === "TICARIFATURA" && (
        <SvStandingNote
          lines={[t.documents.einvoice.ticari.answer, t.documents.einvoice.ticari.untracked]}
        />
      )}
      <ol className="sv-ap-trail" aria-label={r.trail}>
        {steps.map((step, i) => {
          const last = i === steps.length - 1;
          return (
            <li
              key={step.name}
              className={last ? `sv-ap-now sv-ap-now--${step.mark}` : undefined}
              aria-current={last ? "step" : undefined}
            >
              <SvMark kind={step.mark} framed={last} small />
              <span>
                <span className="visually-hidden">{last ? r.now : r.done} </span>
                {step.name}
              </span>
              {step.time && <time dateTime={step.time}>{at(step.time)}</time>}
            </li>
          );
        })}
      </ol>
      <p className="sv-soft">{r.gone}</p>
    </div>
  );
}
