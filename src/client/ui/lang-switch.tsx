import { LANGS } from "../i18n/lang";
import { useI18n } from "../i18n/provider";

/** One compact TR/EN control; each code also carries the language's own name for assistive tech. */
export function LangSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <fieldset className="lang-switch">
      <legend className="visually-hidden">{t.common.lang.groupLabel}</legend>
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          className="lang-option"
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
        >
          {l.toUpperCase()}
          <span className="visually-hidden"> {t.common.lang[l]}</span>
        </button>
      ))}
    </fieldset>
  );
}
