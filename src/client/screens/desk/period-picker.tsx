import { formatPeriod } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { StripMenu } from "./strip-menu";

/** "Fatura dönemi" on the strip: all periods, then the months, the newest first. */
export function PeriodPicker({
  period,
  periods,
  onPeriod,
}: {
  period: string | null;
  /** Oldest first, as Shift+D walks them. */
  periods: readonly string[];
  onPeriod: (period: string | null) => void;
}) {
  const { t, lang } = useI18n();
  const d = t.desk.periods;
  const nameOf = (p: string | null) => (p ? formatPeriod(p, lang) : d.all);
  return (
    <StripMenu
      name={d.label}
      shortcut="Shift+D"
      label={
        <>
          <span className="visually-hidden">{d.label}: </span>
          {nameOf(period)}
        </>
      }
    >
      {(done) =>
        [null, ...[...periods].reverse()].map((p) => (
          <button
            key={p ?? "all"}
            type="button"
            aria-pressed={p === period}
            onClick={() => {
              done();
              onPeriod(p);
            }}
          >
            {nameOf(p)}
          </button>
        ))
      }
    </StripMenu>
  );
}
