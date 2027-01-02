import { createContext, useId } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { canSubmit } from "../../../domain/budget";
import type { EnvelopeRow } from "../../api";
import { formatMinor } from "../../format/money";
import { formatCalendarDate, formatInstant, formatPeriod, monthNames } from "../../format/time";
import type { Dictionary } from "../../i18n/dictionary";
import type { Lang } from "../../i18n/lang";
import { useI18n } from "../../i18n/provider";
import { type Block, blockOf } from "./desk-groups";

/** What an open row reads beside its own row: the other rows and the budgets' closing days. */
export const DeskFacts = createContext<{
  rows: readonly DeskRow[];
  envelopes: readonly EnvelopeRow[];
}>({ rows: [], envelopes: [] });

/** "Kasım" for "2026-11": a budget is a department's and a month's. */
export const monthOf = (period: string | null, lang: Lang): string =>
  monthNames(lang)[Number(period?.slice(5, 7)) - 1] ?? "—";

/** The closed row's words for what stands in the way (AC29.4). */
export function blockWords(t: Dictionary, lang: Lang, block: Block, period: string | null): string {
  const r = t.desk.blocks.row;
  switch (block.kind) {
    case "ARCHIVED":
      return r.archived;
    case "PERIOD_CLOSED":
      return r.periodClosed;
    case "NO_ENVELOPE":
      return r.noEnvelope(monthOf(period, lang));
    case "SHORT":
      return r.short(formatMinor(block.shortMinor, lang));
  }
}

/** The dates of a closed period; the closing day only when the budgets have answered. */
function ClosedPeriod({ row, envelopes }: { row: DeskRow; envelopes: readonly EnvelopeRow[] }) {
  const { t, lang } = useI18n();
  const p = t.desk.blocks.period;
  const id = useId();
  const closedAt = envelopes.find(
    (e) => e.departmentId === row.departmentId && e.period === row.period,
  )?.closedAt;
  const lines: [string, string][] = [];
  if (row.invoiceDate) lines.push([p.invoiceDate, formatCalendarDate(row.invoiceDate, lang)]);
  if (row.period) lines.push([p.period, formatPeriod(row.period, lang)]);
  if (closedAt) {
    // The Istanbul day of the closing, as a calendar date.
    const day = formatInstant(closedAt, "en").slice(0, 10);
    lines.push([p.closedOn, formatCalendarDate(day, lang)]);
  }
  return (
    <section className="sv-period" aria-labelledby={id}>
      <h4 id={id}>{p.title}</h4>
      <dl>
        {lines.map(([term, value]) => (
          <div key={term} className="sv-period-line">
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** What the open row says about a block: one sentence, or the closed period's dates. */
export function BlockDetail({
  row,
  envelopes,
}: {
  row: DeskRow;
  envelopes: readonly EnvelopeRow[];
}) {
  const { t, lang } = useI18n();
  const block = canSubmit(row) ? blockOf(row) : null;
  const words = t.desk.blocks.open;
  switch (block?.kind) {
    case "ARCHIVED":
      return <p>{words.archived}</p>;
    case "SHORT":
      return <p>{words.short}</p>;
    case "NO_ENVELOPE":
      return <p>{words.noEnvelope(row.departmentName, monthOf(row.period, lang))}</p>;
    case "PERIOD_CLOSED":
      return <ClosedPeriod row={row} envelopes={envelopes} />;
    default:
      return null;
  }
}
