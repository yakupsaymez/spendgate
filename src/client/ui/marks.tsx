import { amountParts } from "../format/money";
import type { DocumentStatus, QuarantineReason } from "../i18n/contract-types";
import { useI18n } from "../i18n/provider";
import { MarkGlyph, ReasonGlyph, StatusGlyph } from "./glyphs";

/** Status = shape + tone + words. The quarantine reason adds its own glyph and correctability. */
export function StatusMark({
  status,
  reason = null,
}: {
  status: DocumentStatus;
  reason?: QuarantineReason | null;
}) {
  const { t } = useI18n();
  return (
    <span className={`status status--${status.toLowerCase()}`}>
      <StatusGlyph status={status} />
      <span>{t.labels.status[status]}</span>
      {reason && status === "QUARANTINED" && (
        <span className={`reason reason--${reason.toLowerCase()}`}>
          <ReasonGlyph reason={reason} />
          <span>{t.labels.reason[reason].label}</span>
        </span>
      )}
    </span>
  );
}

/**
 * Integer kuruş, tabular and right-aligned by its container; negatives carry U+2212 and ink. The
 * unit is its own span so it sits apart from the figures; the text still reads "3.500,00 TL".
 */
export function Amount({ minor, size }: { minor: number | null; size?: "lead" }) {
  const { lang } = useI18n();
  const negative = minor !== null && minor < 0;
  const cls = ["amount", negative && "amount--negative", size && `amount--${size}`];
  const className = cls.filter(Boolean).join(" ");
  if (minor === null) return <span className={className}>—</span>;
  const { sign, figures, unit, unitFirst } = amountParts(minor, lang);
  const unitSpan = <span className="amount-unit">{unit}</span>;
  return unitFirst ? (
    <span className={className}>
      {sign}
      {unitSpan} <span className="amount-figures">{figures}</span>
    </span>
  ) : (
    <span className={className}>
      <span className="amount-figures">
        {sign}
        {figures}
      </span>{" "}
      {unitSpan}
    </span>
  );
}

export function CorrectedMark({ children }: { children: string }) {
  return (
    <span className="corrected">
      <MarkGlyph mark="corrected" />
      <span>{children}</span>
    </span>
  );
}
