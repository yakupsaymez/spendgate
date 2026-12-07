import { type FormEvent, useState } from "react";
import type { EnvelopeLedger } from "../../../contracts/desk";
import type { EnvelopeRow } from "../../api";
import { errorCodeOf } from "../../api-error";
import { departmentLabel } from "../../format/department";
import { formatMinor, formatMinorPlain, parseMoney } from "../../format/money";
import { formatCalendarDate, formatInstant, formatPeriod } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { useReverse, useSaveLimit } from "../../queries/budget";
import { Button } from "../../ui/controls";
import { ConfirmDialog } from "../../ui/dialog";
import { Amount, Code, Stop } from "../../ui/marks";
import { DoneNotice, ErrorNotice } from "../../ui/notice";
import { ClosePeriod } from "./close-period";
import { LedgerEntries } from "./ledger-entries";

type Posting = EnvelopeLedger["postings"][number];

/** E5, modeless: the new "available" is shown before saving; never below what is committed. */
function LimitEdit({ env }: { env: EnvelopeRow }) {
  const { t, lang } = useI18n();
  const save = useSaveLimit();
  const [text, setText] = useState(() => formatMinorPlain(env.limitMinor, lang));
  const l = t.budget.limitEdit;
  const limit = parseMoney(text, lang);
  const after = limit === null ? null : limit - env.reservedMinor - env.ledgerMinor;
  const changed = limit !== null && limit !== env.limitMinor;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (limit === null || after === null || after < 0 || !changed) return;
    save.mutate({ departmentId: env.departmentId, period: env.period, limitMinor: limit });
  };
  return (
    <form className="limit-edit" onSubmit={onSubmit} noValidate>
      <label className="term">
        <span className="t-l">{l.label}</span>
        <input
          className="fix"
          inputMode="decimal"
          aria-invalid={limit === null || (after !== null && after < 0) ? true : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            save.reset();
          }}
        />
      </label>
      <Button
        type="submit"
        variant="primary"
        disabled={!changed || after === null || after < 0 || save.isPending}
      >
        {t.common.actions.saveLimit.label}
      </Button>
      <p className="limit-after">
        {after !== null && after < 0 ? (
          <Stop>{l.below}</Stop>
        ) : changed && after !== null ? (
          <span className="mute">{l.after(formatMinor(after, lang))}</span>
        ) : null}
      </p>
      {save.isError && <ErrorNotice code={errorCodeOf(save.error)} />}
      {save.isSuccess && <DoneNotice>{t.common.actions.saveLimit.done}</DoneNotice>}
    </form>
  );
}

/** Row 17 (L2–L4): a full reversal, only with a reason, refunded to the original month. */
function ReverseDialog({ posting, onClose }: { posting: Posting; onClose: () => void }) {
  const { t, lang } = useI18n();
  const reverse = useReverse(posting.documentId);
  const [reason, setReason] = useState("");
  const r = t.budget.reverse;
  return (
    <ConfirmDialog
      title={r.title}
      ok={t.common.actions.reverse.label}
      pending={reverse.isPending}
      disabled={reason.trim() === ""}
      error={reverse.isError ? errorCodeOf(reverse.error) : null}
      onClose={onClose}
      onConfirm={() => reverse.mutate(reason, { onSuccess: onClose })}
    >
      <p>
        <Code>{posting.invoiceNo}</Code>
      </p>
      <p>{r.intro(formatMinor(-posting.netMinor, lang))}</p>
      <label className="field">
        <span className="field-label">{r.reason}</span>
        <textarea
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
        />
      </label>
    </ConfirmDialog>
  );
}

export function BudgetPane({ env, ledger }: { env: EnvelopeRow; ledger: EnvelopeLedger | null }) {
  const { t, lang } = useI18n();
  const [reversing, setReversing] = useState<Posting | null>(null);
  const b = t.budget;
  const name = departmentLabel(t, env.departmentName, env.departmentArchived);
  const title = b.envelopeOf(name, formatPeriod(env.period, lang));
  const postings = ledger?.postings ?? [];
  const reversals = ledger?.reversals ?? [];
  return (
    <article aria-labelledby="pn-h">
      <header className="pn-head">
        <div className="pn-title">
          <h2 id="pn-h" tabIndex={-1}>
            {title}
            {env.closedAt && <span className="mute"> · {b.closed}</span>}
          </h2>
          <p className="pn-amt">
            <Amount minor={env.availableMinor} /> <span className="mute">{b.available}</span>
          </p>
        </div>
      </header>
      <div className="pn-body">
        <section aria-labelledby="bd-h">
          <h3 id="bd-h" className="visually-hidden">
            {b.breakdown.limit}
          </h3>
          <p>
            {b.breakdown.limit} <Amount minor={env.limitMinor} /> − {b.breakdown.reserved}{" "}
            <Amount minor={env.reservedMinor} /> − {b.breakdown.ledger}{" "}
            <Amount minor={env.ledgerMinor} /> = {b.breakdown.available}{" "}
            <b>
              <Amount minor={env.availableMinor} />
            </b>
          </p>
          {env.closedAt ? (
            <p className="mute">{b.closedNote}</p>
          ) : (
            <div className="period-open">
              <LimitEdit key={`${env.id}:${lang}`} env={env} />
              <ClosePeriod env={env} title={title} />
            </div>
          )}
        </section>
        <section aria-labelledby="po-h">
          <h3 id="po-h">
            {b.postings} · {postings.length}
          </h3>
          {postings.length === 0 && <p className="mute">{b.noPostings}</p>}
          <ul className="ledger">
            {postings.map((p) => (
              <li key={p.documentId}>
                <span className="lg-main">
                  <Code>{p.invoiceNo}</Code>
                  <span className="mute">
                    {p.invoiceDate ? formatCalendarDate(p.invoiceDate, lang) : "—"} ·{" "}
                    <Code>{p.supplierTaxId}</Code>
                  </span>
                </span>
                <Amount minor={p.netMinor} />
                {p.reversible ? (
                  <Button small onClick={() => setReversing(p)}>
                    {t.common.actions.reverse.label}…
                  </Button>
                ) : (
                  <span className="mute">{t.labels.status[p.status]}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="rv-h">
          <h3 id="rv-h">
            {b.reversals} · {reversals.length}
          </h3>
          {reversals.length === 0 && <p className="mute">{b.noReversals}</p>}
          <ul className="ledger">
            {reversals.map((r) => (
              <li key={r.documentId}>
                <span className="lg-main">
                  <Code>{r.invoiceNo}</Code>
                  <span className="mute">
                    “{r.reason}” ·{" "}
                    {b.by(
                      r.actorRole ? t.labels.actors[r.actorRole] : t.labels.actors.SYSTEM,
                      formatInstant(r.createdAt, lang),
                    )}
                  </span>
                </span>
                <Amount minor={r.amountMinor} stop={r.amountMinor < 0} />
              </li>
            ))}
          </ul>
        </section>
        <LedgerEntries key={env.id} env={env} />
      </div>
      {reversing && <ReverseDialog posting={reversing} onClose={() => setReversing(null)} />}
    </article>
  );
}
