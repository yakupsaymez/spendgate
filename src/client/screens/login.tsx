import { type FormEvent, useState } from "react";
import { errorCodeOf } from "../api-error";
import { useI18n } from "../i18n/provider";
import { useLogin, useSessionExpired } from "../session";
import { Button } from "../ui/controls";
import { FormCellInput } from "../ui/form-cell";
import { Perforation } from "../ui/kocan";
import { Stack } from "../ui/layout";
import { ErrorNotice } from "../ui/notice";

/** A small sign-in slip: the stub names the gate, the slip below the perforation is filled in. */
export function LoginScreen() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useLogin();
  const expired = useSessionExpired();
  const a = t.common.auth;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password });
  };

  return (
    <section className="login-slip" aria-labelledby="login-title">
      <div className="login-stub">
        <h1 id="login-title">{a.title}</h1>
        <p className="muted">{a.intro}</p>
      </div>
      <Perforation direction="horizontal" papers={["stub", "sheet"]} />
      <form onSubmit={onSubmit} className="login-form">
        <Stack gap={4}>
          {expired && !login.isError && <ErrorNotice code="UNAUTHENTICATED" />}
          <div className="form-cells form-cells--stacked">
            <FormCellInput label={a.email}>
              {(p) => (
                <input
                  {...p}
                  className="input input--cell"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              )}
            </FormCellInput>
            <FormCellInput label={a.password}>
              {(p) => (
                <input
                  {...p}
                  className="input input--cell"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              )}
            </FormCellInput>
          </div>
          <div>
            <Button type="submit" variant="primary" disabled={login.isPending}>
              {t.common.actions.login.label}
            </Button>
          </div>
          {login.isError && <ErrorNotice code={errorCodeOf(login.error)} />}
        </Stack>
      </form>
    </section>
  );
}
