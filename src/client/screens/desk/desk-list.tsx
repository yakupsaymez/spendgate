import type { MouseEvent } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { departmentLabel } from "../../format/department";
import { formatMinor } from "../../format/money";
import { formatCalendarDate, formatPeriod } from "../../format/time";
import type { Dictionary } from "../../i18n/dictionary";
import type { Lang } from "../../i18n/lang";
import { useI18n } from "../../i18n/provider";
import { hrefWith } from "../../route";
import { ClockGlyph, StatusGlyph } from "../../ui/glyphs";
import { Amount, Code, StatusMark, Stop } from "../../ui/marks";
import { checkName } from "../gate-checks";
import { type Group, type GroupKey, type Reason, reasonOf } from "./desk-model";
import { StopText } from "./precheck";

/** Group heading words: a quarantine reason or a status (DESIGN §6.5). */
function groupLabel(key: GroupKey, t: Dictionary): string {
  return key in t.labels.reason
    ? t.labels.reason[key as keyof Dictionary["labels"]["reason"]].label
    : t.labels.status[key as keyof Dictionary["labels"]["status"]];
}

function ReasonText({ reason, t, lang }: { reason: Reason; t: Dictionary; lang: Lang }) {
  const r = t.desk.reasons;
  const g = t.documents.correction.checks;
  switch (reason.kind) {
    case "stop":
      return <StopText reason={reason} />;
    case "check":
      return (
        <span className="why">
          {r.check(
            checkName(reason.check, t),
            g.kurus(Math.abs(reason.check.difference)),
            reason.check.tolerance === 0 ? g.exact : g.within(reason.check.tolerance),
          )}
        </span>
      );
    case "duplicate":
      return (
        <span className="why">
          <span>
            {r.invoiceNo} {reason.invoiceNo && <Code>{reason.invoiceNo}</Code>}{" "}
            {reason.holderDate
              ? r.duplicate(formatCalendarDate(reason.holderDate, lang))
              : r.duplicateNoHolder}
          </span>
        </span>
      );
    case "after":
      return <span className="why">{r.after(formatMinor(reason.afterMinor, lang))}</span>;
    case "undelivered":
      return <Stop>{t.desk.delivery.reason}</Stop>;
    case "left":
      return (
        <span className={reason.urgent ? "left urgent" : "left"}>
          <ClockGlyph />
          {r.left(reason.hours, reason.minutes)}
        </span>
      );
    case "toLedger":
      return <span className="why">{r.toLedger(formatMinor(reason.amountMinor, lang))}</span>;
    case "reversal":
      return <span className="why">{r.reversal(formatMinor(reason.amountMinor, lang))}</span>;
    case "parse":
    case "signature":
    case "unsupported":
    case "reading":
    case "released":
    case "noEffect":
      return <span className="why">{r[reason.kind]}</span>;
  }
}

/** Plain left click selects in place (the one-time link survives); modified clicks stay native. */
const plainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

function Row({
  row,
  selected,
  now,
  onSelect,
}: {
  row: DeskRow;
  selected: boolean;
  now: Date;
  onSelect: (id: string) => void;
}) {
  const { t, lang } = useI18n();
  const title = row.invoiceNo;
  const sub = [
    departmentLabel(t, row.departmentName, row.departmentArchived),
    row.period && formatPeriod(row.period, lang),
    title && row.fileName,
  ].filter(Boolean);
  return (
    <li>
      <a
        className="row"
        data-row={row.id}
        href={hrefWith({ doc: row.id })}
        aria-current={selected ? "true" : undefined}
        onClick={(e) => {
          if (!plainClick(e)) return;
          e.preventDefault();
          onSelect(row.id);
        }}
      >
        <StatusMark status={row.status} reason={row.quarantineReason} word={false} />
        <span className="r-name">{title ? <Code>{title}</Code> : row.fileName}</span>
        <span className="r-amt">
          <Amount minor={row.netMinor} />
        </span>
        <span className="r-sub">{sub.join(" · ")}</span>
        <span className="r-why">
          <ReasonText reason={reasonOf(row, now)} t={t} lang={lang} />
        </span>
      </a>
    </li>
  );
}

/** The left pane: grouped rows, no buttons; hover is a background tone only (DESIGN §6.4). */
export function DeskList({
  groups,
  selected,
  now,
  onSelect,
  label,
}: {
  groups: readonly Group[];
  selected: string | null;
  now: Date;
  onSelect: (id: string) => void;
  label: string;
}) {
  const { t } = useI18n();
  if (groups.length === 0) return <p className="empty">{t.desk.empty}</p>;
  return (
    <section aria-label={label}>
      {groups.map((g) => (
        <section key={g.key} className="grp" aria-labelledby={`grp-${g.key}`}>
          <h2 id={`grp-${g.key}`}>
            <StatusGlyph
              status={g.key in t.labels.reason ? "QUARANTINED" : (g.key as DeskRow["status"])}
              reason={g.key in t.labels.reason ? (g.key as DeskRow["quarantineReason"]) : null}
            />
            {groupLabel(g.key, t)}
            <span className="cnt mute">{g.rows.length}</span>
          </h2>
          <ul>
            {g.rows.map((r) => (
              <Row key={r.id} row={r} selected={r.id === selected} now={now} onSelect={onSelect} />
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
