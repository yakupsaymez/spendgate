import { type ComponentProps, Fragment, type ReactNode, useId, useState } from "react";
import { formatMinor, formatMinorPlain } from "../format/money";
import { LANGS } from "../i18n/lang";
import { useI18n } from "../i18n/provider";

/**
 * Savak's page root: the strip over a ground that fills the screen (docs/DESIGN.md §8.1). `title`
 * names a page that has no navigation of its own; it is cut short before the language is.
 */
export function SvPage({ title, children }: { title?: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="sv-page">
      <a className="sv-skip" href="#main">
        {t.common.skipToContent}
      </a>
      <header className="sv-strip">
        <span className="sv-logo">{t.common.appName}</span>
        {title && <span className="sv-strip-title">{title}</span>}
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
  /** Of two buttons side by side the main one is ink, the other light (§7, rule 13). */
  tone?: "ink" | "light";
};

export function SvButton({
  size = "normal",
  tone = "ink",
  type = "button",
  ...rest
}: SvButtonProps) {
  const light = tone === "light" ? " sv-btn--light" : "";
  return <button {...rest} type={type} className={`sv-btn sv-btn--${size}${light}`} />;
}

type SvFieldProps = Omit<ComponentProps<"input">, "id" | "className"> & {
  label: string;
  error: string | null;
  /** What the field is for; the error takes its place. */
  hint?: string;
  /** Writes "n / max" beside the label from four fifths of `maxLength` on. */
  counter?: boolean;
  /** A password: hidden at first, with a button beside it that says these words. */
  reveal?: { show: string; hide: string };
};

/**
 * Label, input and the hint or error under it. The error is no alert: it describes its own input,
 * so it is read when the focus lands there (docs/DESIGN.md §8.3).
 */
export function SvField({ label, error, hint, counter = false, reveal, ...input }: SvFieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const noteId = `${id}-note`;
  const note = error ?? hint;
  const max = input.maxLength;
  const length = String(input.value ?? "").length;
  const name = (
    <label className="sv-field-label" htmlFor={id}>
      {label}
    </label>
  );
  const box = (
    <input
      {...input}
      {...(reveal && { type: shown ? "text" : "password" })}
      id={id}
      className="sv-input"
      // Always written: without it a browser reports an empty required field as invalid itself.
      aria-invalid={error !== null}
      aria-describedby={note === undefined ? undefined : noteId}
    />
  );
  return (
    <div className="sv-field">
      {/* Without a counter the label stays a child of the column itself (Giriş). */}
      {counter && max !== undefined ? (
        <span className="sv-field-head">
          {name}
          {length >= max * 0.8 && (
            <span className="sv-field-count">
              {length} / {max}
            </span>
          )}
        </span>
      ) : (
        name
      )}
      {reveal ? (
        <span className="sv-field-row">
          {box}
          <SvButton tone="light" disabled={input.disabled} onClick={() => setShown(!shown)}>
            {shown ? reveal.hide : reveal.show}
          </SvButton>
        </span>
      ) : (
        box
      )}
      {note !== undefined && (
        <span
          className={error === null ? "sv-field-hint sv-soft" : "sv-field-error sv-stop"}
          id={noteId}
        >
          {note}
        </span>
      )}
    </div>
  );
}

/** An amount whose kuruş are set smaller; the text itself stays whole. `unit` writes the ₺. */
export function SvMoney({ minor, unit = false }: { minor: number | null; unit?: boolean }) {
  const { lang } = useI18n();
  if (minor === null) return "—";
  const text = unit ? formatMinor(minor, lang) : formatMinorPlain(minor, lang);
  const cents = Math.max(text.lastIndexOf(","), text.lastIndexOf("."));
  return (
    <span className="sv-money">
      {text.slice(0, cents)}
      <small>{text.slice(cents)}</small>
    </span>
  );
}

/** A warning that stays on the page, two lines; brick up to the first colon (§7 rule 4, §11.3). */
export function SvStandingNote({ lines: [first, second] }: { lines: readonly [string, string] }) {
  const lead = first.indexOf(":") + 1;
  return (
    <div className="sv-standing" role="note">
      <p>
        <span className="sv-warn">{first.slice(0, lead)}</span>
        {first.slice(lead)}
      </p>
      <p>{second}</p>
    </div>
  );
}

const MARKS = {
  pending: "M7.5 5v10M12.5 5v10",
  pass: "M4.5 10.5L8.3 14.2 15.5 6",
  posted: "M5 6h10M4 12.5h12M4 15.5h12",
  rejected: "M3.5 10a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M5.4 14.6L14.6 5.4",
} as const;

/** A document's step as a drawing in the step's own colour, always beside its words. */
export function SvMark({
  kind,
  framed = false,
  small = false,
}: {
  kind: keyof typeof MARKS;
  framed?: boolean;
  small?: boolean;
}) {
  const classes = [
    `sv-mark sv-mark--${kind}`,
    small && "sv-mark--small",
    framed && "sv-mark--framed",
  ];
  return (
    <span className={classes.filter(Boolean).join(" ")}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d={MARKS[kind]} />
      </svg>
    </span>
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
