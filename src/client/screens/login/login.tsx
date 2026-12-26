import { type FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { emailSchema } from "../../../contracts/auth";
import { type ErrorCode, errorCodeOf } from "../../api-error";
import type { Dictionary } from "../../i18n/dictionary";
import { useI18n } from "../../i18n/provider";
import { type SessionEnd, useLogin, useMe, useSessionEnd } from "../../session";
import { SvButton, SvField, SvNotice, SvPage } from "../../ui/savak";

/** Before the server has said who is signed in: it is asked, or it could not be (AC25.7). */
export function OpeningScreen() {
  const { t } = useI18n();
  const me = useMe();
  const o = t.common.opening;
  const button = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);

  // The button is gone while the server is asked and so loses the focus; give it back when it
  // returns, but only after a press: `me` is also asked again when the window comes back.
  useEffect(() => {
    if (!me.isError || !pressed.current) return;
    pressed.current = false;
    if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
  }, [me.isError]);

  const onRetry = () => {
    pressed.current = document.activeElement === button.current;
    me.refetch();
  };

  return (
    <SvPage>
      <div className="sv-opening">
        <div className="sv-opening-row" role="status">
          {me.isError ? (
            <>
              <span className="sv-stop">
                {errorCodeOf(me.error) === "NETWORK" ? o.network : o.unexpected}
              </span>
              <SvButton ref={button} onClick={onRetry}>
                {t.common.actions.retry.label}
              </SvButton>
            </>
          ) : (
            <span className="sv-soft">{o.running}</span>
          )}
        </div>
      </div>
    </SvPage>
  );
}

type EmailError = "emailEmpty" | "emailInvalid";

/** The two rules the form checks itself; a password over 256 characters is the server's 400. */
function checkEmail(email: string): EmailError | null {
  if (email.trim() === "") return "emailEmpty";
  return emailSchema.safeParse(email).success ? null : "emailInvalid";
}

/** One sentence for each answer of POST /auth/login and each reason the last session ended. */
function noticeOf(what: ErrorCode | SessionEnd, t: Dictionary) {
  const a = t.common.auth;
  const stop = (text: string) => ({ tone: "stop", text }) as const;
  const pass = (text: string) => ({ tone: "pass", text }) as const;
  switch (what) {
    case "expired":
      return stop(a.expired);
    case "passwordChanged":
      return pass(t.admin.passwordChanged);
    case "disabled":
      return pass(a.disabled);
    case "INVALID_CREDENTIALS":
    case "VALIDATION_FAILED":
      return stop(a.failed.credentials);
    case "RATE_LIMITED":
      return stop(a.failed.tooMany);
    case "NETWORK":
      return stop(a.failed.network);
    case "FORBIDDEN_ORIGIN":
      return stop(a.failed.origin);
    default:
      return stop(a.failed.unexpected);
  }
}

export function LoginScreen() {
  const { t } = useI18n();
  const a = t.common.auth;
  const login = useLogin();
  const end = useSessionEnd();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<EmailError | null>(null);
  const [passwordEmpty, setPasswordEmpty] = useState(false);
  // What the form was last told. Until then the reason the session ended stands; a field error
  // clears both (`code: null`). `n` makes the same answer twice two alerts for a screen reader.
  const [told, setTold] = useState<{ code: ErrorCode | null; n: number } | null>(null);
  const tell = (code: ErrorCode | null) => setTold((last) => ({ code, n: (last?.n ?? 0) + 1 }));

  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const sentByButton = useRef(false);

  // The button is disabled while the request runs and so loses the focus; give it back, unless
  // the user has gone somewhere else meanwhile.
  useEffect(() => {
    if (login.isPending || !sentByButton.current) return;
    sentByButton.current = false;
    if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
  }, [login.isPending]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (login.isPending) return;
    const badEmail = checkEmail(email);
    if (badEmail !== null || password === "") {
      // The error is on the page before the focus arrives, so it is read with its field.
      flushSync(() => {
        setEmailError(badEmail);
        setPasswordEmpty(password === "");
        tell(null);
      });
      (badEmail !== null ? emailInput : passwordInput).current?.focus();
      return;
    }
    sentByButton.current = document.activeElement === button.current;
    login.mutate({ email, password }, { onError: (err) => tell(errorCodeOf(err)) });
  };

  const onEmail = (value: string) => {
    setEmail(value);
    const fixed = emailError === "emailEmpty" ? value.trim() !== "" : checkEmail(value) === null;
    if (fixed) setEmailError(null);
  };

  const onPassword = (value: string) => {
    setPassword(value);
    if (value !== "") setPasswordEmpty(false);
  };

  const what = told === null ? end : told.code;
  const notice = what === null ? null : noticeOf(what, t);
  return (
    <SvPage>
      <div className="sv-login">
        <form className="sv-login-form" aria-label={a.title} noValidate onSubmit={onSubmit}>
          <h1 className="sv-login-title">{a.title}</h1>
          <p className="sv-soft">{a.intro}</p>
          {notice && (
            <SvNotice key={told?.n ?? 0} tone={notice.tone}>
              {notice.text}
            </SvNotice>
          )}
          <div className="sv-login-fields">
            <SvField
              ref={emailInput}
              label={a.email}
              error={emailError && a.field[emailError]}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => onEmail(e.target.value)}
              required
            />
            <SvField
              ref={passwordInput}
              label={a.password}
              error={passwordEmpty ? a.field.passwordEmpty : null}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => onPassword(e.target.value)}
              required
            />
          </div>
          <SvButton ref={button} type="submit" size="decision" disabled={login.isPending}>
            {t.common.actions.login.label}
          </SvButton>
          <p className="sv-login-running" role="status">
            {login.isPending && a.running}
          </p>
          <p className="sv-login-note sv-soft">{a.note}</p>
        </form>
      </div>
    </SvPage>
  );
}
