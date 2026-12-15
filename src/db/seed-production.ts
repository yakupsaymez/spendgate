import { count, sql } from "drizzle-orm";
import { z } from "zod";
import { newPasswordSchema } from "../contracts/admin";
import { emailSchema } from "../contracts/auth";
import { recordAdminEvent, userSnapshot } from "../server/admin-events";
import { hashPassword } from "../server/password";
import { createDb, type Db } from "./client";
import { users } from "./schema";

const adminSchema = z.object({ email: emailSchema, password: newPasswordSchema });

/** AC14.6: errors name the environment variable the operator sets, not the internal field. */
const ENV_NAME: Record<string, string> = {
  email: "SPENDGATE_ADMIN_EMAIL",
  password: "SPENDGATE_ADMIN_PASSWORD",
};

/** The rule each variable broke, never its value (the password must not reach logs). */
function brokenRules(error: z.ZodError): string {
  const byField = new Map<string, string>();
  for (const issue of error.issues) {
    const path = issue.path.join(".");
    const field = ENV_NAME[path] ?? path;
    if (byField.has(field)) continue;
    if (path === "email") byField.set(field, "must be a valid e-mail address");
    else if (issue.code === "too_small")
      byField.set(field, `must be at least ${issue.minimum} characters`);
    else if (issue.code === "too_big")
      byField.set(field, `must be at most ${issue.maximum} characters`);
    else byField.set(field, "is invalid");
  }
  return [...byField].map(([field, rule]) => `${field}: ${rule}`).join("; ");
}

/**
 * ADR-0007: the only production seed. Opens exactly one FINANCE account whose password comes from
 * the environment, and only into an empty `users` table; FINANCE then creates departments and the
 * other accounts in the UI (Slice 8). No demo account with a known password ever exists.
 */
export async function seedFirstFinance(
  db: Db,
  input: { email: string; password: string },
): Promise<void> {
  const parsed = adminSchema.safeParse(input);
  if (!parsed.success)
    throw new Error(`invalid first FINANCE account: ${brokenRules(parsed.error)}`);
  const { email, password } = parsed.data;
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    // Two concurrent seeds must not both see an empty table.
    await tx.execute(sql`LOCK TABLE ${users} IN SHARE ROW EXCLUSIVE MODE`);
    const [row] = await tx.select({ n: count() }).from(users);
    const existing = row?.n ?? 0;
    if (existing > 0) {
      throw new Error(`refusing to seed: the database already has ${existing} user(s)`);
    }
    const [user] = await tx
      .insert(users)
      .values({ email: email.toLowerCase(), passwordHash, role: "FINANCE" })
      .returning({
        id: users.id,
        email: users.email,
        role: users.role,
        disabledAt: users.disabledAt,
      });
    if (!user) throw new Error("user insert returned no row");
    // ADR-0012 §2: the only event with no actor (SYSTEM); the snapshot carries no password.
    await recordAdminEvent(tx, {
      actorId: null,
      subjectKind: "USER",
      subjectId: user.id,
      event: "USER_CREATED",
      before: null,
      after: userSnapshot(user),
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { db, close } = createDb();
  try {
    await seedFirstFinance(db, {
      email: process.env.SPENDGATE_ADMIN_EMAIL ?? "",
      password: process.env.SPENDGATE_ADMIN_PASSWORD ?? "",
    });
    console.log("first FINANCE account created");
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  } finally {
    await close();
  }
}
