import { type ComponentProps, Fragment, type ReactNode, useId } from "react";
import { LANGS } from "../i18n/lang";
import { useI18n } from "../i18n/provider";

/** Savak's page root: the strip over a ground that fills the screen (docs/DESIGN.md §8.1). */
export function SvPage({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="sv-page">
      <a className="sv-skip" href="#main">
        {t.common.skipToContent}
      </a>
      <header className="sv-strip">
        <span className="sv-logo">{t.common.appName}</span>
        <SvLangSwitch />
      </header>
      <main id="main" tabIndex={-1} className="sv-main">
        {children}
      </main>
    </div>
  );
}

/** "Türkçe · English" at the right end of the strip; each name is in its own language. */
function SvLangSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <fieldset className="sv-lang" aria-label={t.common.lang.groupLabel}>
      {LANGS.map((l, i) => (
        <Fragment key={l}>
          {i > 0 && <span aria-hidden="true">·</span>}
          <button type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)}>
            {t.common.lang[l]}
          </button>
        </Fragment>
      ))}
    </fieldset>
  );
}

type SvButtonProps = ComponentProps<"button"> & {
  /** Every height lives in savak.css (docs/DESIGN.md §6.3); "decision" is Giriş and the approver. */
  size?: "normal" | "small" | "tool" | "decision";
};

export function SvButton({ size = "normal", type = "button", ...rest }: SvButtonProps) {
  return <button {...rest} type={type} className={`sv-btn sv-btn--${size}`} />;
}

type SvFieldProps = Omit<ComponentProps<"input">, "id" | "className"> & {
  label: string;
  error: string | null;
};

/**
 * Label, input and the error under it. The error is no alert: it describes its own input, so it
 * is read when the focus lands there (docs/DESIGN.md §8.3).
 */
export function SvField({ label, error, ...input }: SvFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="sv-field">
      <label className="sv-field-label" htmlFor={id}>
        {label}
      </label>
      <input
        {...input}
        id={id}
        className="sv-input"
        // Always written: without it a browser reports an empty required field as invalid itself.
        aria-invalid={error !== null}
        aria-describedby={error === null ? undefined : errorId}
      />
      {error !== null && (
        <span className="sv-field-error sv-stop" id={errorId}>
          {error}
        </span>
      )}
    </div>
  );
}

/** The page's one notice: what stopped is brick with a dot, what the user did is green. */
export function SvNotice({ tone, children }: { tone: "stop" | "pass"; children: string }) {
  return (
    <p className={`sv-notice sv-${tone}`} role="alert">
      {children}
    </p>
  );
}
