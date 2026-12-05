import { hashPassword } from "../server/password";
import { createDb, type Db } from "./client";
import { departments, users } from "./schema";

export type SeedCredentials = {
  operator: { email: string; password: string };
  finance: { email: string; password: string };
};

/** Idempotent: inserts 1 OPERATOR, 1 FINANCE and 1 department, skipping existing rows. */
export async function seed(db: Db, creds: SeedCredentials): Promise<void> {
  await db
    .insert(users)
    .values([
      {
        email: creds.operator.email.toLowerCase(),
        passwordHash: await hashPassword(creds.operator.password),
        role: "OPERATOR",
      },
      {
        email: creds.finance.email.toLowerCase(),
        passwordHash: await hashPassword(creds.finance.password),
        role: "FINANCE",
      },
    ])
    .onConflictDoNothing({ target: users.email });
  await db
    .insert(departments)
    .values({ name: "Operations", approverEmail: "approver@spendgate.local" })
    .onConflictDoNothing({ target: departments.name });
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env: ${name}`);
  return value;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { db, close } = createDb();
  try {
    await seed(db, {
      operator: {
        email: requiredEnv("SEED_OPERATOR_EMAIL"),
        password: requiredEnv("SEED_OPERATOR_PASSWORD"),
      },
      finance: {
        email: requiredEnv("SEED_FINANCE_EMAIL"),
        password: requiredEnv("SEED_FINANCE_PASSWORD"),
      },
    });
    console.log("seed applied");
  } finally {
    await close();
  }
}
