import { useState } from "react";
import { departmentInputSchema } from "../../../contracts/admin";
import type { AdminDepartment } from "../../api";
import { type ErrorCode, errorCodeOf } from "../../api-error";
import { useI18n } from "../../i18n/provider";
import {
  useArchiveDepartment,
  useCreateDepartment,
  useUpdateDepartment,
} from "../../queries/admin";
import { Field } from "../../ui/controls";
import { ConfirmDialog } from "../../ui/dialog";

type Done = (message: string) => void;
type Props = { onClose: () => void; onDone: Done };
type Save = {
  mutate: (v: { name: string; approverEmail: string }, o: { onSuccess: () => void }) => void;
  isPending: boolean;
  error: unknown;
};

/** Name + approver form; the contract schema normalizes and validates before anything is sent. */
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
  initial: { name: string; approverEmail: string };
  save: Save;
  done: string;
}) {
  const { t } = useI18n();
  const f = t.admin.departmentForm;
  const [name, setName] = useState(initial.name);
  const [approverEmail, setApproverEmail] = useState(initial.approverEmail);
  const [invalid, setInvalid] = useState(false);
  const error: ErrorCode | null = invalid
    ? "VALIDATION_FAILED"
    : save.error
      ? errorCodeOf(save.error)
      : null;
  const onConfirm = () => {
    const parsed = departmentInputSchema.safeParse({ name, approverEmail });
    setInvalid(!parsed.success);
    if (parsed.success) save.mutate(parsed.data, { onSuccess: () => onDone(done) });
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
      initial={{ name: "", approverEmail: "" }}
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
  const save = useUpdateDepartment(department.id);
  return (
    <DepartmentForm
      {...props}
      title={f.editTitle(department.name)}
      ok={f.save}
      initial={department}
      save={save}
      done={t.admin.done.departmentSaved}
    />
  );
}

/** One-way archive (AC8.4); confirmation like every irreversible action (DESIGN §8.5). */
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
