import { z } from "zod";
import { emailSchema, roleSchema } from "./auth";

/** New passwords; the 256 cap bounds the scrypt input like the login schema does. */
export const newPasswordSchema = z.string().min(12).max(256);

export const createUserSchema = z.object({
  email: emailSchema,
  role: roleSchema,
  password: newPasswordSchema,
});

export const resetPasswordSchema = z.object({ password: newPasswordSchema });

/**
 * Display name: trimmed, inner whitespace collapsed, case kept. Uniqueness is case-insensitive in
 * the database (`departments_name_ci_idx`).
 */
const departmentName = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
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

/** AC18.8: both addresses are already trimmed and lower-cased by `emailSchema`. */
export const sameApprovers = (d: { approverEmail: string; backupApproverEmail: string | null }) =>
  d.backupApproverEmail !== null && d.backupApproverEmail === d.approverEmail;

export const adminIdParamSchema = z.object({ id: z.uuid() });
