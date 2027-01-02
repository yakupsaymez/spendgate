import "./desk-row.css";
import type { ReactNode } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { departmentLabel } from "../../format/department";
import { formatAmount, formatMinor } from "../../format/money";
import { formatMoment, remainingUntil, sameDayClock } from "../../format/time";
import type { Dictionary } from "../../i18n/dictionary";
import type { Lang } from "../../i18n/lang";
import { useI18n } from "../../i18n/provider";
import { StatusGlyph } from "../../ui/glyphs";
import { Code } from "../../ui/marks";
import { blockOf, isUrgent, verbOf } from "./desk-groups";

type Line = { text: string; tone: "verb" | "stop" | "soft" };

/** The second line under the name: the row's job, what blocks it, or who closed it. */
function subLine(row: DeskRow, t: Dictionary, lang: Lang): Line | null {
  const b = t.desk.board;
  const verb = verbOf(row);
  if (verb) return { text: b.verbs[verb], tone: "verb" };
  const soft = (text: string | null): Line | null => (text ? { text, tone: "soft" } : null);
  const closing = row.closing;
  switch (row.status) {
    case "EXTRACTED":
    case "EXPIRED": {
      const block = blockOf(row);
      if (!block) return null;
      const r = t.desk.reasons;
      const text = {
        ARCHIVED: r.archived,
        NO_ENVELOPE: r.noEnvelope,
        PERIOD_CLOSED: r.periodClosed,
        SHORT: r.short(formatMinor(block.kind === "SHORT" ? block.shortMinor : 0, lang)),
      }[block.kind];
      return { text, tone: "stop" };
    }
    case "RESERVED":
      return soft(row.einvoiceProfile === "TICARIFATURA" ? b.commercial : null);
    case "POSTED":
    case "REJECTED":
      return soft(closing?.decidedByRole ? b.roles[closing.decidedByRole] : null);
    case "REVERSED":
      return soft([closing?.reversalReason, b.finance].filter(Boolean).join(" · "));
    case "DISCARDED": {
      const reason = row.quarantineReason && t.labels.reason[row.quarantineReason].label;
      return soft(reason ? `${reason} · ${b.operator}` : b.byOperator);
    }
    default:
      return null;
  }
}

/** The time at the right end: what is left while a decision runs, else when it closed or came in. */
function timeLine(row: DeskRow, now: Date, t: Dictionary, lang: Lang): string | null {
  const b = t.desk.board;
  if (row.status === "RESERVED") {
    if (!row.expiresAt) return null;
    const left = remainingUntil(row.expiresAt, now) ?? { hours: 0, minutes: 0 };
    return b.left(left.hours, String(left.minutes).padStart(2, "0"));
  }
  if (row.closing) {
    const { closedAt } = row.closing;
    if (!closedAt) return null;
    const clock = sameDayClock(closedAt, now);
    return clock ? b.today(clock) : formatMoment(closedAt, lang, now);
  }
  return formatMoment(row.createdAt, lang, now);
}

/** The kuruş are set smaller; the text itself stays whole. */
function RowAmount({ row }: { row: DeskRow }) {
  const { t, lang } = useI18n();
  if (row.netMinor === null) return <span className="sv-soft">{t.desk.board.noAmount}</span>;
  const text = formatAmount(row.netMinor, row.currency, lang);
  const cents = Math.max(text.lastIndexOf(","), text.lastIndexOf("."));
  return (
    <span className="sv-money">
      {text.slice(0, cents)}
      <small>{text.slice(cents)}</small>
    </span>
  );
}

/** One row: a button that opens in place; `children` is what it opens to. */
export function DeskRowItem({
  row,
  open,
  now,
  onToggle,
  children,
}: {
  row: DeskRow;
  open: boolean;
  now: Date;
  onToggle: (id: string) => void;
  children?: ReactNode;
}) {
  const { t, lang } = useI18n();
  const line = subLine(row, t, lang);
  const urgent = row.status === "RESERVED" && isUrgent(row, now);
  const name = row.supplierName || row.invoiceNo;
  return (
    <li className={open ? "sv-item sv-item--open" : "sv-item"}>
      <button
        type="button"
        className="sv-row"
        data-row={row.id}
        aria-expanded={open}
        onClick={() => onToggle(row.id)}
      >
        <span className="sv-row-icon">
          <StatusGlyph status={row.status} reason={row.quarantineReason} />
        </span>
        <span className="sv-row-main">
          <span className="sv-row-name">
            {!row.supplierName && row.invoiceNo ? <Code>{name}</Code> : (name ?? row.fileName)}
          </span>
          {line && <span className={`sv-row-sub sv-row-sub--${line.tone}`}>{line.text}</span>}
        </span>
        <span className="sv-row-mid">
          <span>{departmentLabel(t, row.departmentName, row.departmentArchived)}</span>
          <span>{row.invoiceNo ? <Code>{row.invoiceNo}</Code> : t.desk.board.noInvoiceNo}</span>
        </span>
        <span className="sv-row-end">
          <RowAmount row={row} />
          <span className={urgent ? "sv-row-time sv-row-time--urgent" : "sv-row-time"}>
            {timeLine(row, now, t, lang)}
          </span>
        </span>
      </button>
      {open && children}
    </li>
  );
}
