import { z } from "zod";
import { emailSchema, roleSchema } from "./auth";

/** New passwords; the 256 cap bounds the scrypt input like the login schema does. */
export const newPasswordSchema = z.string().min(12).max(256);

export const createUserSchema = z.object({
  email: emailSchema,
  role: roleSchema,
  password: newPasswordSchema,
});

/** Password reset, and re-enabling a disabled account (always with a new password, ADR-0012 §7). */
export const resetPasswordSchema = z.object({ password: newPasswordSchema });

/**
 * Display name: trimmed, inner whitespace collapsed, case kept. Uniqueness is case-insensitive in
 * the database (`departments_name_ci_idx`).
 */
const collapse = (s: string) => s.trim().replace(/\s+/g, " ");
const departmentName = z
  .string()
  .transform(collapse)
  .pipe(
    z
      .string()
      .min(1)
      .max(100)
      .refine((s) => !s.includes("\u0000"), "NUL byte"),
  );

export const departmentInputSchema = z.object({
  name: departmentName,
  approverEmail: emailSchema,
  /** ADR-0008 §7: optional; null (or absent) means the department has one approver. */
  backupApproverEmail: emailSchema.nullable().default(null),
});

/**
 * ADR-0024 §3: an update also says what the form held when it was opened. `expected` is compared
 * exactly as sent, so it has no transform and no default.
 */
export const departmentUpdateSchema = departmentInputSchema.extend({
  expected: z.object({
    name: z.string(),
    approverEmail: z.string(),
    backupApproverEmail: z.string().nullable(),
  }),
});

type DepartmentValues = {
  name: string;
  approverEmail: string;
  backupApproverEmail: string | null;
};

/**
 * AC37.2: the fields whose typed text would change what the form was opened with, normalized as
 * `departmentInputSchema` normalizes them. The text need not be valid yet; "" is no backup.
 */
export function departmentChanges(
  opened: DepartmentValues,
  typed: DepartmentValues,
): (keyof DepartmentValues)[] {
  const address = (s: string | null) => (s ?? "").trim().toLowerCase();
  const changed = {
    name: collapse(typed.name) !== collapse(opened.name),
    approverEmail: address(typed.approverEmail) !== address(opened.approverEmail),
    backupApproverEmail: address(typed.backupApproverEmail) !== address(opened.backupApproverEmail),
  };
  return (["name", "approverEmail", "backupApproverEmail"] as const).filter((k) => changed[k]);
}

/** AC18.8: both addresses are already trimmed and lower-cased by `emailSchema`. */
export const sameApprovers = (d: { approverEmail: string; backupApproverEmail: string | null }) =>
  d.backupApproverEmail !== null && d.backupApproverEmail === d.approverEmail;

export const adminIdParamSchema = z.object({ id: z.uuid() });

/** ADR-0012 §1: the administration events, in the order of `admin_event`. */
export const ADMIN_EVENTS = [
  "USER_CREATED",
  "USER_PASSWORD_RESET",
  "USER_DISABLED",
  "USER_ENABLED",
  "DEPARTMENT_CREATED",
  "DEPARTMENT_UPDATED",
  "DEPARTMENT_ARCHIVED",
  "DEPARTMENT_UNARCHIVED",
] as const;
export type AdminEvent = (typeof ADMIN_EVENTS)[number];
export const ADMIN_SUBJECT_KINDS = ["USER", "DEPARTMENT"] as const;
export type AdminSubjectKind = (typeof ADMIN_SUBJECT_KINDS)[number];

/**
 * ADR-0012 §5: the only shapes `before`/`after` ever take. No password or hash field exists, and
 * parsing strips any other key, so the list never hands out raw jsonb (§9).
 */
const userSnapshotSchema = z.object({
  email: z.string(),
  role: roleSchema,
  disabledAt: z.string().nullable(),
});
const departmentSnapshotSchema = z.object({
  name: z.string(),
  approverEmail: z.string(),
  backupApproverEmail: z.string().nullable(),
  archivedAt: z.string().nullable(),
});
export type UserSnapshot = z.infer<typeof userSnapshotSchema>;
export type DepartmentSnapshot = z.infer<typeof departmentSnapshotSchema>;

export const adminEventPageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  event: z.enum(ADMIN_EVENTS).optional(),
  subjectKind: z.enum(ADMIN_SUBJECT_KINDS).optional(),
});

const snapshotSchema = z.union([userSnapshotSchema, departmentSnapshotSchema]).nullable();
export const adminEventRowSchema = z.object({
  id: z.number().int(),
  createdAt: z.string(),
  /** NULL = SYSTEM (the production seed's first FINANCE account, ADR-0012 §2). */
  actorEmail: z.string().nullable(),
  event: z.enum(ADMIN_EVENTS),
  subjectKind: z.enum(ADMIN_SUBJECT_KINDS),
  subjectId: z.uuid(),
  /** Current e-mail or department name; null if the subject row is gone. */
  subjectLabel: z.string().nullable(),
  before: snapshotSchema,
  after: snapshotSchema,
});
export type AdminEventRow = z.infer<typeof adminEventRowSchema>;
