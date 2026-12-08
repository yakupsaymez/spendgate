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
});

export const adminIdParamSchema = z.object({ id: z.uuid() });
