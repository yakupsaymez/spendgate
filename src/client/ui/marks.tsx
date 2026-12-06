import { formatMinor } from "../format/money";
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

/** Integer kuruş, tabular and right-aligned by its container; negatives carry U+2212 and ink. */
export function Amount({ minor, size }: { minor: number | null; size?: "lead" }) {
  const { lang } = useI18n();
  const negative = minor !== null && minor < 0;
  const cls = ["amount", negative && "amount--negative", size && `amount--${size}`];
  return <span className={cls.filter(Boolean).join(" ")}>{formatMinor(minor, lang)}</span>;
}

export function CorrectedMark({ children }: { children: string }) {
  return (
    <span className="corrected">
      <MarkGlyph mark="corrected" />
      <span>{children}</span>
    </span>
  );
}
