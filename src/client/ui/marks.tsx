import type { ReactNode } from "react";
import { formatAmount } from "../format/money";
import type { DocumentStatus, QuarantineReason } from "../i18n/contract-types";
import { useI18n } from "../i18n/provider";
import { HandGlyph, StatusGlyph, StopGlyph } from "./glyphs";

/** Status = shape + words; a quarantined document names its reason, not the bare status. */
export function StatusMark({
  status,
  reason = null,
  word = true,
}: {
  status: DocumentStatus;
  reason?: QuarantineReason | null;
  /** In grouped rows the group heading carries the word; the row still reads it out. */
  word?: boolean;
}) {
  const { t } = useI18n();
  const text =
    status === "QUARANTINED" && reason
      ? `${t.labels.status.QUARANTINED}: ${t.labels.reason[reason].label}`
      : t.labels.status[status];
  return (
    <span className="st">
      <StatusGlyph status={status} reason={reason} />
      <span className={word ? undefined : "visually-hidden"}>{text}</span>
    </span>
  );
}

/**
 * Integer kuruş in the text face, tabular; negatives carry U+2212. `stop` is reserved for the
 * negative reversal amount on the Budget screen (DESIGN §3.2).
 */
export function Amount({
  minor,
  stop,
  currency = null,
}: {
  minor: number | null;
  stop?: boolean;
  /** The document's own currency (AC29.14); lira when not given. */
  currency?: string | null;
}) {
  const { lang } = useI18n();
  return <span className={stop ? "n stop-ink" : "n"}>{formatAmount(minor, currency, lang)}</span>;
}

/** The "by hand" mark: a value a person typed, saved or not. */
export function HandMark({ children }: { children: string }) {
  return (
    <span className="hum">
      <HandGlyph />
      {children}
    </span>
  );
}

/** A blocking stop: red words beside the octagon; one per row or pane head. */
export function Stop({ children }: { children: ReactNode }) {
  return (
    <span className="why why--stop">
      <StopGlyph />
      <span>{children}</span>
    </span>
  );
}

/** Invoice no, tax id and the approval link are the only monospaced text. */
export const Code = ({ children }: { children: ReactNode }) => (
  <span className="code">{children}</span>
);

/** A corrected value: the "by hand" mark on the value, the AI's first reading struck beside it. */
export function Inked({ children, original }: { children: ReactNode; original?: string | null }) {
  const { t } = useI18n();
  if (original === undefined || original === null) return <>{children}</>;
  return (
    <span className="inked">
      <HandGlyph />
      {children}
      <del>
        <span className="visually-hidden">{t.documents.correction.readAs} </span>
        {original}
      </del>
    </span>
  );
}
