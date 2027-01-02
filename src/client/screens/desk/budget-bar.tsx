import "./budget-bar.css";
import { useState } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { canSubmit } from "../../../domain/budget";
import { formatMinor, formatMinorPlain, shortAmount, shortPercent } from "../../format/money";
import { useI18n } from "../../i18n/provider";
import { barParts } from "./budget-parts";
import { blockOf } from "./desk-groups";
import { monthOf } from "./row-reasons";

/** A part narrower than this has no room for its own words. */
const POSTED_LABEL_FROM = 14;
const PENDING_LABEL_FROM = 27;

/**
 * "Geçerse": what submitting this document does to its budget (docs/DESIGN.md §8.6). Every figure comes
 * from the pre-check; the other rows only count the documents awaiting approval. Nothing is drawn
 * without a budget to draw: no envelope, a closed period or an archived department.
 */
export function BudgetBar({ row, rows }: { row: DeskRow; rows: readonly DeskRow[] }) {
  const { t, lang } = useI18n();
  /** The breakdown is open at first: it is where the slate parts are named in words (AC29.13). */
  const [shown, setShown] = useState(true);
  const pc = row.precheck;
  const block = blockOf(row);
  if (!canSubmit(row) || (block && block.kind !== "SHORT")) return null;
  if (row.netMinor === null || (pc?.kind !== "OK" && pc?.kind !== "SHORT")) return null;

  const b = t.desk.budgetBar;
  const net = row.netMinor;
  const limit = pc.limitMinor ?? 0;
  const ledger = pc.ledgerMinor ?? 0;
  const reserved = pc.reservedMinor ?? 0;
  const over = pc.kind === "SHORT";
  const short = pc.shortMinor ?? 0;
  const left = (pc.availableMinor ?? 0) - net;
  const month = monthOf(row.period, lang);
  const money = (minor: number) => formatMinor(minor, lang);
  const waiting = rows.filter(
    (r) =>
      r.status === "RESERVED" && r.departmentId === row.departmentId && r.period === row.period,
  ).length;

  let chart = <p>{b.zero(month, formatMinorPlain(0, lang))}</p>;
  if (limit > 0) {
    const w = barParts({ limitMinor: limit, ledgerMinor: ledger, reservedMinor: reserved }, net);
    const end = over
      ? b.shortBy(shortAmount(short, lang, "up"))
      : b.left(shortAmount(left, lang, "down"));
    const summary = b.summary(
      row.departmentName,
      money(limit),
      money(ledger),
      money(reserved),
      money(net),
      over ? b.shortBy(money(short)) : b.left(money(left)),
    );
    const lines = [
      { mark: "", term: b.budgetOf(month), value: money(limit) },
      { mark: "posted", term: b.posted, value: `\u2212 ${money(ledger)}` },
      ...(reserved > 0
        ? [
            {
              mark: "pending",
              term: waiting > 0 ? `${b.pending} · ${waiting}` : b.pending,
              value: `\u2212 ${money(reserved)}`,
            },
          ]
        : []),
      { mark: "mine", term: b.mine, value: `\u2212 ${money(net)}` },
      over
        ? { mark: "short", term: b.missing, value: money(short) }
        : { mark: "left", term: b.leftIfSubmitted, value: money(left) },
    ];
    chart = (
      <>
        <button
          type="button"
          className="sv-hs-row"
          aria-expanded={shown}
          onClick={() => setShown((v) => !v)}
        >
          <span className="sv-hs-name">{row.departmentName}</span>
          <span className="sv-soft">{shortAmount(limit, lang, "down")}</span>
          <span className="sv-bar" role="img" aria-label={summary}>
            <span className={`sv-bar-posted sv-pct-${w.posted}`}>
              {w.posted >= POSTED_LABEL_FROM && shortPercent(ledger, limit, lang)}
            </span>
            <span className={`sv-bar-pending sv-pct-${w.pending}`}>
              {waiting > 0 && w.pending >= PENDING_LABEL_FROM && b.documents(waiting)}
            </span>
            <span className={`sv-bar-mine sv-pct-${w.mine}`} />
            {over && (
              <span
                className={`sv-bar-short${w.cut ? " sv-bar-short--cut" : ""} sv-pct-${w.short}`}
              />
            )}
          </span>
          <b className={over ? "sv-hs-end sv-hs-end--short" : "sv-hs-end"}>{end}</b>
        </button>
        {shown && (
          <dl className="sv-dk">
            {lines.map((l) => (
              <div key={l.term}>
                <i className={l.mark && `sv-sw sv-sw--${l.mark}`} aria-hidden="true" />
                <dt>{l.term}</dt>
                <dd>{l.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </>
    );
  }

  return (
    <section className="sv-hs" aria-label={b.effect}>
      <h4>{b.title}</h4>
      {over && <p className="sv-stop">{b.over(money(short))}</p>}
      {chart}
    </section>
  );
}
