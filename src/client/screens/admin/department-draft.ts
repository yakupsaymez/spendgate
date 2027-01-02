import { departmentChanges, departmentInputSchema, sameApprovers } from "../../../contracts/admin";
import { emailSchema } from "../../../contracts/auth";

/** What the form holds against: the row as it was when the form opened. */
export type Opened = {
  name: string;
  approverEmail: string;
  backupApproverEmail: string | null;
};
/** The three inputs' text. */
export type Draft = { name: string; approverEmail: string; backupApproverEmail: string };

export const EMPTY: Opened = { name: "", approverEmail: "", backupApproverEmail: null };

/** A copy, so that a list which refreshes behind the form does not move it (AC37.1). */
export const openingCopy = (row: Opened): Opened => ({
  name: row.name,
  approverEmail: row.approverEmail,
  backupApproverEmail: row.backupApproverEmail,
});

export const draftOf = (opened: Opened): Draft => ({
  ...opened,
  backupApproverEmail: opened.backupApproverEmail ?? "",
});

const values = (draft: Draft) => ({
  ...draft,
  backupApproverEmail: draft.backupApproverEmail.trim() === "" ? null : draft.backupApproverEmail,
});

/** The body of a new department; only for a draft without field errors. */
export const inputOf = (draft: Draft) => departmentInputSchema.parse(values(draft));

/** The body of an update: what is typed, and what the form was opened with (ADR-0024 §3). */
export const updateBody = (opened: Opened, draft: Draft) => ({
  ...inputOf(draft),
  expected: opened,
});

type FieldError =
  | "nameRequired"
  | "nameTaken"
  | "emailRequired"
  | "emailInvalid"
  | "sameAsApprover";
export type FieldErrors = Partial<Record<keyof Draft, FieldError>>;

const emailError = (text: string): FieldError | undefined => {
  if (text.trim() === "") return "emailRequired";
  return emailSchema.safeParse(text).success ? undefined : "emailInvalid";
};

/** What the browser can tell before anything is sent; the name being taken is the server's. */
export function fieldErrors(draft: Draft): FieldErrors {
  const errors: FieldErrors = {};
  if (draft.name.trim() === "") errors.name = "nameRequired";
  const approver = emailError(draft.approverEmail);
  if (approver) errors.approverEmail = approver;
  const backup =
    draft.backupApproverEmail.trim() === "" ? undefined : emailError(draft.backupApproverEmail);
  if (backup) errors.backupApproverEmail = backup;
  if (!approver && !backup) {
    const parsed = departmentInputSchema.safeParse(values(draft));
    if (parsed.success && sameApprovers(parsed.data)) errors.backupApproverEmail = "sameAsApprover";
  }
  return errors;
}

export type Note = "moved" | "removed" | "added" | "approverAndRemoved" | "approverAndAdded";

/** Which sentence about links already sent the change calls for; none for a new name alone. */
export function noteOf(opened: Opened, draft: Draft): Note | null {
  const changed = departmentChanges(opened, draft);
  const approver = changed.includes("approverEmail");
  const backup = changed.includes("backupApproverEmail");
  const added = backup && opened.backupApproverEmail === null;
  const removed = backup && draft.backupApproverEmail.trim() === "";
  if (approver && added) return "approverAndAdded";
  if (approver && removed) return "approverAndRemoved";
  if (approver || (backup && !added && !removed)) return "moved";
  if (removed) return "removed";
  return added ? "added" : null;
}
