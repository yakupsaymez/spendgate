import { useState } from "react";
import { createUserSchema, resetPasswordSchema } from "../../../contracts/admin";
import { ROLES, type Role } from "../../../contracts/auth";
import type { AdminUser } from "../../api";
import { type ErrorCode, errorCodeOf } from "../../api-error";
import { useI18n } from "../../i18n/provider";
import {
  useCreateUser,
  useDisableUser,
  useEnableUser,
  useResetPassword,
} from "../../queries/admin";
import { Field } from "../../ui/controls";
import { ConfirmDialog } from "../../ui/dialog";

type Props = { onClose: () => void; onDone: (message: string) => void };

/** Local schema failure first, then the server's contract code. */
const problem = (invalid: boolean, err: unknown): ErrorCode | null =>
  invalid ? "VALIDATION_FAILED" : err ? errorCodeOf(err) : null;

function PasswordField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const { t } = useI18n();
  return (
    <Field label={label} hint={t.admin.userForm.passwordHint}>
      {(p) => (
        <input
          {...p}
          type="password"
          autoComplete="new-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
        />
      )}
    </Field>
  );
}

/** AC8.1: FINANCE opens an OPERATOR or FINANCE account with a first password. */
export function NewUserDialog({ onClose, onDone }: Props) {
  const { t } = useI18n();
  const f = t.admin.userForm;
  const create = useCreateUser();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("OPERATOR");
  const [password, setPassword] = useState("");
  const [invalid, setInvalid] = useState(false);
  const onConfirm = () => {
    const parsed = createUserSchema.safeParse({ email, role, password });
    setInvalid(!parsed.success);
    if (parsed.success)
      create.mutate(parsed.data, { onSuccess: () => onDone(t.admin.done.userCreated) });
  };
  return (
    <ConfirmDialog
      title={f.title}
      ok={f.ok}
      onConfirm={onConfirm}
      onClose={onClose}
      pending={create.isPending}
      error={problem(invalid, create.error)}
    >
      <Field label={f.email}>
        {(p) => (
          <input
            {...p}
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        )}
      </Field>
      <Field label={f.role}>
        {(p) => (
          <select {...p} value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t.common.roles[r]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <PasswordField label={f.password} value={password} onChange={setPassword} />
    </ConfirmDialog>
  );
}

/** AC8.5: a new password ends every session of the account, the caller's own included. */
export function ResetPasswordDialog({ user, onClose, onDone }: Props & { user: AdminUser }) {
  const { t } = useI18n();
  const f = t.admin.passwordForm;
  const reset = useResetPassword(user.id);
  const [password, setPassword] = useState("");
  const [invalid, setInvalid] = useState(false);
  const onConfirm = () => {
    const parsed = resetPasswordSchema.safeParse({ password });
    setInvalid(!parsed.success);
    if (parsed.success) {
      reset.mutate(parsed.data.password, { onSuccess: () => onDone(t.admin.done.passwordReset) });
    }
  };
  return (
    <ConfirmDialog
      title={f.title(user.email)}
      ok={f.ok}
      onConfirm={onConfirm}
      onClose={onClose}
      pending={reset.isPending}
      error={problem(invalid, reset.error)}
    >
      <p>{f.body}</p>
      <PasswordField label={f.password} value={password} onChange={setPassword} />
    </ConfirmDialog>
  );
}

/** AC19.4: a disabled account comes back only with a new password (ADR-0012 §7). */
export function EnableUserDialog({ user, onClose, onDone }: Props & { user: AdminUser }) {
  const { t } = useI18n();
  const f = t.admin.enableForm;
  const enable = useEnableUser(user.id);
  const [password, setPassword] = useState("");
  const [invalid, setInvalid] = useState(false);
  const onConfirm = () => {
    const parsed = resetPasswordSchema.safeParse({ password });
    setInvalid(!parsed.success);
    if (parsed.success) {
      enable.mutate(parsed.data.password, { onSuccess: () => onDone(t.admin.done.userEnabled) });
    }
  };
  return (
    <ConfirmDialog
      title={f.title(user.email)}
      ok={f.ok}
      onConfirm={onConfirm}
      onClose={onClose}
      pending={enable.isPending}
      error={problem(invalid, enable.error)}
    >
      <p>{f.body}</p>
      <PasswordField label={f.password} value={password} onChange={setPassword} />
    </ConfirmDialog>
  );
}

/** AC8.2/AC8.3: disable; the last active FINANCE account answers 409 here. */
export function DisableUserDialog({ user, onClose, onDone }: Props & { user: AdminUser }) {
  const { t } = useI18n();
  const f = t.admin.disableForm;
  const disable = useDisableUser(user.id);
  return (
    <ConfirmDialog
      title={f.title(user.email)}
      ok={f.ok}
      onConfirm={() =>
        disable.mutate(undefined, { onSuccess: () => onDone(t.admin.done.userDisabled) })
      }
      onClose={onClose}
      pending={disable.isPending}
      error={problem(false, disable.error)}
    >
      <p>{f.body}</p>
    </ConfirmDialog>
  );
}
