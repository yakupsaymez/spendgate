import { z } from "zod";

export const ROLES = ["OPERATOR", "FINANCE"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

/** One email rule for login, user accounts and approver addresses: trimmed and lower-cased. */
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const loginInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(256),
});
