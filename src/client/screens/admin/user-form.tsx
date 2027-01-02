import { type FormEvent, useId, useLayoutEffect, useState } from "react";
import { createUserSchema, newPasswordSchema } from "../../../contracts/admin";
import { emailSchema, ROLES, type Role } from "../../../contracts/auth";
import { errorCodeOf } from "../../api-error";
import { useI18n } from "../../i18n/provider";
import { useCreateUser, useEnableUser, useResetPassword } from "../../queries/admin";
import { SvField } from "../../ui/savak";
import { StepBar, useStepState, useUnsaved } from "./step-bar";
import type { AdminOpen } from "./use-admin-open";

type EmailError = "emailRequired" | "emailInvalid" | "emailTaken";
type PasswordError = "passwordRequired" | "passwordShort";

const emailError = (text: string): EmailError | undefined => {
  if (text.trim() === "") return "emailRequired";
  return emailSchema.safeParse(text).success ? undefined : "emailInvalid";
};
const passwordError = (text: string): PasswordError | undefined => {
  if (text === "") return "passwordRequired";
  return newPasswordSchema.safeParse(text).success ? undefined : "passwordShort";
};

/** A password starts hidden, and hidden again every time its form is opened. */
function PasswordField({
  label,
  value,
  error,
  disabled,
  focusKey,
  onChange,
}: {
  label: string;
  value: string;
  error: PasswordError | undefined;
  disabled: boolean;
  focusKey: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const f = t.admin.userForm;
  return (
    <SvField
      label={label}
      error={error ? t.admin.userErrors[error] : null}
      hint={f.passwordHint}
      counter
      reveal={{ show: f.show, hide: f.hide }}
      maxLength={256}
      autoComplete="new-password"
      value={value}
      disabled={disabled}
      data-focus={focusKey}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** The role, as one radio group: the arrows move inside it. It never changes after this. */
function RoleField({
  value,
  disabled,
  onChange,
}: {
  value: Role;
  disabled: boolean;
  onChange: (role: Role) => void;
}) {
  const { t } = useI18n();
  const f = t.admin.userForm;
  const name = useId();
  return (
    <fieldset className="sv-adm-roles" aria-describedby={`${name}-note`} disabled={disabled}>
      <legend className="sv-field-label">{f.role}</legend>
      <div>
        {ROLES.map((role) => (
          <label key={role}>
            <input
              type="radio"
              name={name}
              checked={value === role}
              onChange={() => onChange(role)}
            />
            {t.common.roles[role]}
          </label>
        ))}
      </div>
      <span className="sv-field-hint sv-soft" id={`${name}-note`}>
        {f.roleHint}
      </span>
    </fieldset>
  );
}

/** AC8.1: FINANCE opens an OPERATOR or FINANCE account with a first password. */
export function NewUserForm({ admin }: { admin: AdminOpen }) {
  const { t } = useI18n();
  const a = t.admin;
  const f = a.userForm;
  const s = a.userSteps;
  const create = useCreateUser();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("OPERATOR");
  const [password, setPassword] = useState("");
  // Kept as keys, not words: they follow the language.
  const [errors, setErrors] = useState<{ email?: EmailError; password?: PasswordError }>({});
  const state = useStepState(admin, "users", create, {
    running: s.running.new,
    noAnswer: s.noAnswer.new,
    meanwhile: {},
  });
  // The role is a choice that starts made: only what is written counts.
  const typed = [email.trim(), password].filter((value) => value !== "").length;
  const first = email.trim() === "" ? "users:field:password" : "users:field:email";
  useUnsaved(admin, state.spent ? 0 : typed, first);
  const { focus } = admin;
  useLayoutEffect(() => focus("users:field:email"), [focus]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (state.locked) return;
    const found = { email: emailError(email), password: passwordError(password) };
    setErrors(found);
    if (found.email) return focus("users:field:email");
    if (found.password) return focus("users:field:password");
    create.mutate(createUserSchema.parse({ email, role, password }), {
      onSuccess: (saved) => admin.finish("users", saved.id, "new"),
      onError: (err) => {
        if (errorCodeOf(err) !== "EMAIL_ALREADY_EXISTS") return;
        setErrors({ email: "emailTaken" });
        focus("users:field:email");
      },
    });
  };

  return (
    <form className="sv-adm-form" onSubmit={submit} noValidate>
      <div className="sv-adm-fields">
        <SvField
          label={f.email}
          error={errors.email ? a.userErrors[errors.email] : null}
          counter
          type="email"
          maxLength={254}
          autoComplete="off"
          spellCheck={false}
          value={email}
          disabled={state.locked}
          data-focus="users:field:email"
          onChange={(e) => {
            setEmail(e.target.value);
            setErrors((now) => ({ ...now, email: undefined }));
          }}
        />
        <RoleField value={role} disabled={state.locked} onChange={setRole} />
        <PasswordField
          label={f.password}
          value={password}
          error={errors.password}
          disabled={state.locked}
          focusKey="users:field:password"
          onChange={(value) => {
            setPassword(value);
            setErrors((now) => ({ ...now, password: undefined }));
          }}
        />
      </div>
      <StepBar admin={admin} section="users" state={state} main={f.create} />
    </form>
  );
}

/**
 * A new password for an account: AC8.5 resets it and ends every session, the caller's own included;
 * AC19.4 brings a disabled account back, only with a new password (ADR-0012 §7).
 */
export function PasswordForm({
  admin,
  id,
  step,
  own,
}: {
  admin: AdminOpen;
  id: string;
  step: "reset" | "enable";
  own: boolean;
}) {
  const { t } = useI18n();
  const s = t.admin.userSteps;
  const reset = useResetPassword(id);
  const enable = useEnableUser(id);
  const request = step === "reset" ? reset : enable;
  const [password, setPassword] = useState("");
  const [error, setError] = useState<PasswordError>();
  const state = useStepState(admin, "users", request, {
    running: s.running[step],
    noAnswer: s.noAnswer[step],
    meanwhile:
      step === "reset"
        ? { USER_DISABLED: s.meanwhile.resetDisabled }
        : { USER_ACTIVE: s.meanwhile.enableActive },
  });
  useUnsaved(admin, state.spent || password === "" ? 0 : 1, "users:field:password");
  const { focus } = admin;
  useLayoutEffect(() => focus("users:field:password"), [focus]);
  const q = s.confirm[step === "reset" && own ? "resetOwn" : step];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (state.locked) return;
    const found = passwordError(password);
    setError(found);
    if (found) return focus("users:field:password");
    request.mutate(password, { onSuccess: () => admin.finish("users", id, step) });
  };

  return (
    <form className="sv-adm-form" onSubmit={submit} noValidate>
      <p>
        <b>{q.question}</b> {q.body}
      </p>
      <div className="sv-adm-one">
        <PasswordField
          label={t.admin.userForm.newPassword}
          value={password}
          error={error}
          disabled={state.locked}
          focusKey="users:field:password"
          onChange={(value) => {
            setPassword(value);
            setError(undefined);
          }}
        />
      </div>
      <StepBar admin={admin} section="users" state={state} main={q.ok} />
    </form>
  );
}
