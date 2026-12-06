import { type FormEvent, useState } from "react";
import { errorCodeOf } from "../api-error";
import { useI18n } from "../i18n/provider";
import { useLogin, useSessionExpired } from "../session";
import { Button, Field } from "../ui/controls";
import { Perforation } from "../ui/kocan";
import { Stack } from "../ui/layout";
import { ErrorNotice } from "../ui/notice";

export function LoginScreen() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useLogin();
  const expired = useSessionExpired();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password });
  };

  const form = (
    <form onSubmit={onSubmit} className="login-form">
      <Stack gap={4}>
        <h1>{t.common.auth.title}</h1>
        <p className="muted">{t.common.auth.intro}</p>
        {expired && !login.isError && <ErrorNotice code="UNAUTHENTICATED" />}
        <Field label={t.common.auth.email}>
          {(p) => (
            <input
              {...p}
              className="input"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          )}
        </Field>
        <Field label={t.common.auth.password}>
          {(p) => (
            <input
              {...p}
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          )}
        </Field>
        <div>
          <Button type="submit" variant="primary" disabled={login.isPending}>
            {t.common.actions.login.label}
          </Button>
        </div>
        {login.isError && <ErrorNotice code={errorCodeOf(login.error)} />}
      </Stack>
    </form>
  );

  return (
    <div className="login-sheet">
      <Perforation direction="vertical" />
      {form}
    </div>
  );
}
