import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/server/env";

// #124 (D3b): a live check's alert subject carries a fixed tag. The only accepted value is
// `livecheck`, set by docker-compose.livecheck.yml; the default compose never passes the name.
const PROD = {
  NODE_ENV: "production",
  APP_ORIGIN: "https://spendgate.example",
  SMTP_HOST: "smtp",
  DATABASE_URL: "postgres://db:5432/spendgate",
  FILE_STORAGE_DIR: "/app/var/storage",
  ANTHROPIC_API_KEY: "sk-prod",
  ANTHROPIC_MODEL: "claude-opus-5-5",
  COMPANY_TAX_ID: "1234567890",
  ALERT_CHANNEL: "disabled",
};

describe("ALERT_SUBJECT_TAG (#124)", () => {
  it("is unset unless given, and an empty value counts as unset", () => {
    expect(loadEnv(PROD).monitor.subjectTag).toBeUndefined();
    expect(loadEnv({ ...PROD, ALERT_SUBJECT_TAG: "" }).monitor.subjectTag).toBeUndefined();
  });

  it("accepts livecheck only and refuses any other value by name", () => {
    expect(loadEnv({ ...PROD, ALERT_SUBJECT_TAG: "livecheck" }).monitor.subjectTag).toBe(
      "livecheck",
    );
    for (const bad of ["prod", "livecheck]: x", "LIVECHECK"]) {
      expect(() => loadEnv({ ...PROD, ALERT_SUBJECT_TAG: bad })).toThrow(/ALERT_SUBJECT_TAG/);
    }
  });
});
