import "./desk-strip.css";
import { LANGS } from "../../i18n/lang";
import { useI18n } from "../../i18n/provider";
import { useLogout, useMe } from "../../session";
import { modKey } from "../frame";
import { PeriodPicker } from "./period-picker";
import { StripMenu } from "./strip-menu";

/** The Desk's strip: the screen, the invoice period, search and the account. */
export function DeskStrip({
  period,
  periods,
  envelopes,
  onPeriod,
  onFind,
  held,
}: {
  /** True while a one-time link holds the screen: no logging out over it. */
  held: () => boolean;
  period: string | null;
  periods: readonly string[];
  envelopes: readonly { period: string; closedAt: string | null }[];
  onPeriod: (period: string | null) => void;
  onFind: () => void;
}) {
  const { t, lang, setLang } = useI18n();
  const me = useMe().data;
  const logout = useLogout();
  const s = t.desk.strip;
  const role = t.common.roles[me?.role ?? "OPERATOR"];
  return (
    <>
      <a className="sv-skip" href="#main">
        {t.common.skipToContent}
      </a>
      <header className="sv-strip sv-top">
        <span className="sv-logo">{t.common.appName}</span>
        <nav className="sv-top-nav" aria-label={t.common.screens.label}>
          <a href="/" aria-current="page" onClick={(e) => e.preventDefault()}>
            {t.common.screens.desk}
          </a>
        </nav>
        <PeriodPicker period={period} periods={periods} envelopes={envelopes} onPeriod={onPeriod} />
        <button type="button" className="sv-top-find" onClick={onFind}>
          <span>{s.find}</span>
          <span className="sv-code">{modKey("K")}</span>
        </button>
        <StripMenu name={s.account} label={role}>
          {() => (
            <>
              <span className="sv-menu-note">{me?.email}</span>
              <span className="sv-menu-note sv-soft">{s.role(role)}</span>
              {LANGS.map((l) => (
                <button
                  key={l}
                  type="button"
                  lang={l}
                  aria-pressed={lang === l}
                  onClick={() => setLang(l)}
                >
                  {t.common.lang[l]}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  if (!held()) logout.mutate();
                }}
                disabled={logout.isPending}
              >
                {t.common.actions.logout.label}
              </button>
            </>
          )}
        </StripMenu>
      </header>
    </>
  );
}
