import { type FormEvent, useLayoutEffect, useState } from "react";
import { departmentChanges } from "../../../contracts/admin";
import type { AdminDepartment } from "../../api";
import { errorCodeOf } from "../../api-error";
import { useI18n } from "../../i18n/provider";
import { useCreateDepartment, useUpdateDepartment } from "../../queries/admin";
import { SvField } from "../../ui/savak";
import {
  type Draft,
  draftOf,
  EMPTY,
  type FieldErrors,
  fieldErrors,
  inputOf,
  noteOf,
  type Opened,
  openingCopy,
  updateBody,
} from "./department-draft";
import { StepBar, useStepState, useUnsaved } from "./step-bar";
import type { AdminOpen } from "./use-admin-open";

const FIELDS = ["name", "approverEmail", "backupApproverEmail"] as const;
const focusKey = (field: keyof Draft) => `departments:field:${field}`;

type Request = {
  send: (draft: Draft, onError: (err: unknown) => void) => void;
  isPending: boolean;
  error: unknown;
};

function useDraft(admin: AdminOpen, opened: Opened) {
  const [draft, setDraft] = useState(() => draftOf(opened));
  // Kept as keys, not words: they follow the language.
  const [errors, setErrors] = useState<FieldErrors>({});
  const { focus } = admin;
  useLayoutEffect(() => focus(focusKey("name")), [focus]);

  const type = (field: keyof Draft, value: string) => {
    const next = { ...draft, [field]: value };
    setDraft(next);
    setErrors((now) => {
      const left = { ...now };
      delete left[field];
      const same = left.backupApproverEmail === "sameAsApprover";
      if (same && !fieldErrors(next).backupApproverEmail) delete left.backupApproverEmail;
      return left;
    });
  };
  const show = (found: FieldErrors) => {
    setErrors(found);
    const first = FIELDS.find((f) => found[f]);
    if (first) focus(focusKey(first));
  };
  return { draft, type, errors, show };
}

/** The three fields, the sentence about links, and the buttons; for a new and an old department. */
function Fields({
  admin,
  opened,
  step,
  request,
}: {
  admin: AdminOpen;
  opened: Opened;
  step: "new" | "edit";
  request: Request;
}) {
  const { t } = useI18n();
  const a = t.admin;
  const f = a.departmentForm;
  const { draft, type, errors, show } = useDraft(admin, opened);
  const s = a.departmentSteps;
  const state = useStepState(admin, "departments", request, {
    running: s.running[step],
    noAnswer: s.noAnswer[step],
    meanwhile: {
      DEPARTMENT_CHANGED: s.meanwhile.editChanged,
      DEPARTMENT_ARCHIVED: s.meanwhile.editArchived,
    },
  });
  // An edit counts what differs from the row, a new department what is written.
  const typed =
    step === "edit"
      ? departmentChanges(opened, draft)
      : FIELDS.filter((name) => draft[name].trim() !== "");
  useUnsaved(admin, state.spent ? 0 : typed.length, focusKey(typed[0] ?? "name"));
  // AC37.2: nothing to save, nothing to send.
  const unchanged = step === "edit" && typed.length === 0;
  const note = step === "edit" && !state.locked ? noteOf(opened, draft) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (state.locked || unchanged) return;
    const found = fieldErrors(draft);
    show(found);
    if (Object.keys(found).length > 0) return;
    request.send(draft, (err) => {
      const code = errorCodeOf(err);
      if (code === "DEPARTMENT_ALREADY_EXISTS") show({ name: "nameTaken" });
      if (code === "BACKUP_SAME_AS_PRIMARY") show({ backupApproverEmail: "sameAsApprover" });
    });
  };

  const field = (name: keyof Draft, label: string, max: number, hint?: string) => {
    const error = errors[name];
    return (
      <SvField
        label={label}
        error={error ? a.fieldErrors[error] : null}
        hint={hint}
        counter
        type={name === "name" ? "text" : "email"}
        maxLength={max}
        autoComplete="off"
        spellCheck={false}
        value={draft[name]}
        disabled={state.locked}
        data-focus={focusKey(name)}
        onChange={(e) => type(name, e.target.value)}
      />
    );
  };

  return (
    <form className="sv-adm-form" onSubmit={submit} noValidate>
      <div className="sv-adm-fields">
        {field("name", f.name, 100)}
        {field("approverEmail", f.approverEmail, 254, f.approverHint)}
        {field("backupApproverEmail", f.backupEmail, 254, f.backupHint)}
      </div>
      {step === "edit" && (
        <p className="sv-adm-note" role="status">
          {note && a.departmentNotes[note]}
        </p>
      )}
      <StepBar
        admin={admin}
        section="departments"
        state={state}
        main={step === "new" ? f.create : f.save}
        mainDisabled={unchanged}
      />
    </form>
  );
}

export function NewDepartmentForm({ admin }: { admin: AdminOpen }) {
  const create = useCreateDepartment();
  return (
    <Fields
      admin={admin}
      opened={EMPTY}
      step="new"
      request={{
        send: (draft, onError) =>
          create.mutate(inputOf(draft), {
            onSuccess: (saved) => admin.finish("departments", saved.id, "new"),
            onError,
          }),
        isPending: create.isPending,
        error: create.error,
      }}
    />
  );
}

export function EditDepartmentForm({
  admin,
  department,
}: {
  admin: AdminOpen;
  department: AdminDepartment;
}) {
  const update = useUpdateDepartment(department.id);
  // The copy taken when the form opened; a list that refreshes behind it does not move it.
  const [opened] = useState(() => openingCopy(department));
  return (
    <Fields
      admin={admin}
      opened={opened}
      step="edit"
      request={{
        send: (draft, onError) =>
          update.mutate(updateBody(opened, draft), {
            onSuccess: (saved) => admin.finish("departments", saved.id, "edit"),
            onError,
          }),
        isPending: update.isPending,
        error: update.error,
      }}
    />
  );
}
