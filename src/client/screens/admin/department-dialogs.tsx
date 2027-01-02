import { useState } from "react";
import { departmentInputSchema, sameApprovers } from "../../../contracts/admin";
import type { AdminDepartment } from "../../api";
import { type ErrorCode, errorCodeOf } from "../../api-error";
import { useI18n } from "../../i18n/provider";
import {
  useArchiveDepartment,
  useCreateDepartment,
  useUnarchiveDepartment,
  useUpdateDepartment,
} from "../../queries/admin";
import { Field } from "../../ui/controls";
import { ConfirmDialog } from "../../ui/dialog";

type Done = (message: string) => void;
type Props = { onClose: () => void; onDone: Done };
type Values = { name: string; approverEmail: string; backupApproverEmail: string | null };
type Save = {
  mutate: (v: Values, o: { onSuccess: () => void }) => void;
  isPending: boolean;
  error: unknown;
};

/**
 * Name + approver (+ optional backup, ADR-0011) form; the contract schema normalizes and validates
 * before anything is sent. The same address twice is refused here and by the server (AC18.8).
 */
function DepartmentForm({
  title,
  ok,
  initial,
  save,
  done,
  onClose,
  onDone,
}: Props & {
  title: string;
  ok: string;
  initial: Values;
  save: Save;
  done: string;
}) {
  const { t } = useI18n();
  const f = t.admin.departmentForm;
  const [name, setName] = useState(initial.name);
  const [approverEmail, setApproverEmail] = useState(initial.approverEmail);
  const [backup, setBackup] = useState(initial.backupApproverEmail ?? "");
  const [invalid, setInvalid] = useState<ErrorCode | null>(null);
  const error: ErrorCode | null = invalid ?? (save.error ? errorCodeOf(save.error) : null);
  const onConfirm = () => {
    const parsed = departmentInputSchema.safeParse({
      name,
      approverEmail,
      backupApproverEmail: backup.trim() === "" ? null : backup,
    });
    if (!parsed.success) return setInvalid("VALIDATION_FAILED");
    if (sameApprovers(parsed.data)) return setInvalid("BACKUP_SAME_AS_PRIMARY");
    setInvalid(null);
    save.mutate(parsed.data, { onSuccess: () => onDone(done) });
  };
  return (
    <ConfirmDialog
      title={title}
      ok={ok}
      onConfirm={onConfirm}
      onClose={onClose}
      pending={save.isPending}
      error={error}
    >
      <Field label={f.name}>
        {(p) => <input {...p} value={name} onChange={(e) => setName(e.target.value)} required />}
      </Field>
      <Field label={f.approverEmail} hint={f.approverHint}>
        {(p) => (
          <input
            {...p}
            type="email"
            value={approverEmail}
            onChange={(e) => setApproverEmail(e.target.value)}
            required
          />
        )}
      </Field>
      <Field label={f.backupEmail} hint={f.backupHint}>
        {(p) => (
          <input {...p} type="email" value={backup} onChange={(e) => setBackup(e.target.value)} />
        )}
      </Field>
    </ConfirmDialog>
  );
}

export function NewDepartmentDialog(props: Props) {
  const { t } = useI18n();
  const f = t.admin.departmentForm;
  const save = useCreateDepartment();
  return (
    <DepartmentForm
      {...props}
      title={f.newTitle}
      ok={f.create}
      initial={{ name: "", approverEmail: "", backupApproverEmail: null }}
      save={save}
      done={t.admin.done.departmentCreated}
    />
  );
}

export function EditDepartmentDialog({
  department,
  ...props
}: Props & { department: AdminDepartment }) {
  const { t } = useI18n();
  const f = t.admin.departmentForm;
  const update = useUpdateDepartment(department.id);
  // The copy taken when the form opened; a list that refreshes behind it does not move it.
  const [opened] = useState(() => ({
    name: department.name,
    approverEmail: department.approverEmail,
    backupApproverEmail: department.backupApproverEmail,
  }));
  const save: Save = {
    mutate: (values, o) => update.mutate({ ...values, expected: opened }, o),
    isPending: update.isPending,
    error: update.error,
  };
  return (
    <DepartmentForm
      {...props}
      title={f.editTitle(opened.name)}
      ok={f.save}
      initial={opened}
      save={save}
      done={t.admin.done.departmentSaved}
    />
  );
}

/** AC19.5: restore an archived department; a plain confirmation (DESIGN §8.8). */
export function UnarchiveDepartmentDialog({
  department,
  onClose,
  onDone,
}: Props & { department: AdminDepartment }) {
  const { t } = useI18n();
  const f = t.admin.unarchiveForm;
  const restore = useUnarchiveDepartment(department.id);
  return (
    <ConfirmDialog
      title={f.title(department.name)}
      ok={f.ok}
      onConfirm={() =>
        restore.mutate(undefined, { onSuccess: () => onDone(t.admin.done.departmentUnarchived) })
      }
      onClose={onClose}
      pending={restore.isPending}
      error={restore.isError ? errorCodeOf(restore.error) : null}
    >
      <p>{f.body}</p>
    </ConfirmDialog>
  );
}

/** Archive (AC8.4); confirmation like every money-stopping action (DESIGN §8.5). */
export function ArchiveDepartmentDialog({
  department,
  onClose,
  onDone,
}: Props & { department: AdminDepartment }) {
  const { t } = useI18n();
  const f = t.admin.archiveForm;
  const archive = useArchiveDepartment(department.id);
  return (
    <ConfirmDialog
      title={f.title(department.name)}
      ok={f.ok}
      onConfirm={() =>
        archive.mutate(undefined, { onSuccess: () => onDone(t.admin.done.departmentArchived) })
      }
      onClose={onClose}
      pending={archive.isPending}
      error={archive.isError ? errorCodeOf(archive.error) : null}
    >
      <p>{f.body}</p>
    </ConfirmDialog>
  );
}
