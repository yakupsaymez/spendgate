import { defineConfig } from "drizzle-kit";
import { databaseUrl } from "./src/db/client";

export default defineConfig({
  dialect: "postgresql",
  // Leaf files only: `schema.ts` is a barrel that re-exports them (#34).
  schema: ["./src/db/schema-core.ts", "./src/db/schema-documents.ts", "./src/db/schema-budget.ts"],
  out: "./drizzle",
  dbCredentials: { url: databaseUrl() },
});
