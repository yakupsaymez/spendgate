import { assertMigrationsApplied } from "./migration-gate";

// `npm run db:check`: the AC12.4 gate on its own (restore drill, E2E start). Exit 1 on drift.
try {
  await assertMigrationsApplied();
  console.log("migration gate: database matches the journal");
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
