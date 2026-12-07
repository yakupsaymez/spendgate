import { type FormEvent, useState } from "react";
import { errorCodeOf } from "../api-error";
import { useI18n } from "../i18n/provider";
import { useLogin, usePasswordChanged, useSessionExpired } from "../session";
import { Button, Field } from "../ui/controls";
import { DoneNotice, ErrorNotice } from "../ui/notice";

export function LoginScreen() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useLogin();
  const expired = useSessionExpired();
  const passwordChanged = usePasswordChanged();
  const a = t.common.auth;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password });
  };

  return (
    <section className="login" aria-labelledby="login-title">
      <h1 id="login-title">{a.title}</h1>
      <p className="mute">{a.intro}</p>
      <form onSubmit={onSubmit}>
        {expired && !login.isError && <ErrorNotice code="UNAUTHENTICATED" />}
        {passwordChanged && !login.isError && <DoneNotice>{t.admin.passwordChanged}</DoneNotice>}
        <Field label={a.email}>
          {(p) => (
            <input
              {...p}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          )}
        </Field>
        <Field label={a.password}>
          {(p) => (
            <input
              {...p}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          )}
        </Field>
        <Button type="submit" variant="primary" disabled={login.isPending}>
          {t.common.actions.login.label}
        </Button>
        {login.isError && <ErrorNotice code={errorCodeOf(login.error)} />}
      </form>
    </section>
  );
}
