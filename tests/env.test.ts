import { describe, expect, it } from "vitest";
import { SMTP_TIMEOUTS } from "../src/domain/outbox";
import {
  CapturingEmailSender,
  createEmailSender,
  SmtpEmailSender,
  smtpTransportOptions,
} from "../src/server/email";
import { loadEnv } from "../src/server/env";

const ORIGIN = "https://spendgate.example";
/** Everything production requires (R1 + AC12.1). */
const PROD = {
  NODE_ENV: "production",
  APP_ORIGIN: ORIGIN,
  SMTP_HOST: "smtp",
  DATABASE_URL: "postgres://db:5432/spendgate",
  FILE_STORAGE_DIR: "/app/var/storage",
};

describe("env (R1): one Zod module; production fails fast, development has local defaults", () => {
  it("rejects production without SMTP_HOST", () => {
    expect(() => loadEnv({ ...PROD, SMTP_HOST: undefined })).toThrow(/SMTP_HOST/);
  });

  it("rejects production without APP_ORIGIN", () => {
    expect(() => loadEnv({ ...PROD, APP_ORIGIN: undefined })).toThrow(/APP_ORIGIN/);
  });

  it("development (also when NODE_ENV is unset) defaults to the dev host and Mailpit", () => {
    for (const raw of [{ NODE_ENV: "development" }, {}]) {
      const env = loadEnv(raw);
      expect(env).toMatchObject({
        nodeEnv: "development",
        appOrigin: "http://spendgate.localhost:5175",
        smtp: { host: "localhost", port: 1025 },
      });
      expect(createEmailSender(env)).toBeInstanceOf(SmtpEmailSender);
    }
  });

  it("explicit development values win over the defaults", () => {
    const env = loadEnv({
      NODE_ENV: "development",
      APP_ORIGIN: ORIGIN,
      SMTP_HOST: "mail",
      SMTP_PORT: "2525",
    });
    expect(env).toMatchObject({ appOrigin: ORIGIN, smtp: { host: "mail", port: 2525 } });
  });

  it("production SMTP_PORT defaults to 587", () => {
    const env = loadEnv(PROD);
    expect(env.smtp?.port).toBe(587);
  });

  it("rejects an APP_ORIGIN that is not a bare origin", () => {
    expect(() => loadEnv({ ...PROD, APP_ORIGIN: `${ORIGIN}/app` })).toThrow(/APP_ORIGIN/);
  });

  it("uses the capturing sender only under NODE_ENV=test, even if SMTP_HOST is set", () => {
    const env = loadEnv({ NODE_ENV: "test", SMTP_HOST: "smtp.example" });
    expect(env.smtp).toBeNull();
    expect(createEmailSender(env)).toBeInstanceOf(CapturingEmailSender);
  });

  it("TRUST_PROXY is off unless set to true", () => {
    expect(loadEnv({ NODE_ENV: "development" }).trustProxy).toBe(false);
    expect(loadEnv({ NODE_ENV: "test", TRUST_PROXY: "true" }).trustProxy).toBe(true);
  });

  it("R5: the SMTP transport uses the lease-bounded timeouts", () => {
    const env = loadEnv(PROD);
    if (!env.smtp) throw new Error("expected SMTP config");
    expect(smtpTransportOptions(env.smtp)).toMatchObject({
      connectionTimeout: SMTP_TIMEOUTS.connectionMs,
      greetingTimeout: SMTP_TIMEOUTS.greetingMs,
      socketTimeout: SMTP_TIMEOUTS.socketMs,
    });
  });
});

describe("env (AC12.1): production needs its database and file store; worker and UI switches", () => {
  it("rejects production without DATABASE_URL (no silent localhost default)", () => {
    expect(() => loadEnv({ ...PROD, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
    expect(() => loadEnv({ ...PROD, DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
  });

  it("rejects production without FILE_STORAGE_DIR (no silent var/storage/<db> default)", () => {
    expect(() => loadEnv({ ...PROD, FILE_STORAGE_DIR: undefined })).toThrow(/FILE_STORAGE_DIR/);
  });

  it("names every missing production variable at once", () => {
    expect(() => loadEnv({ NODE_ENV: "production" })).toThrow(
      /SMTP_HOST, APP_ORIGIN, DATABASE_URL, FILE_STORAGE_DIR/,
    );
  });

  it("development and test keep their defaults without DATABASE_URL or FILE_STORAGE_DIR", () => {
    expect(() => loadEnv({ NODE_ENV: "development" })).not.toThrow();
    expect(() => loadEnv({ NODE_ENV: "test" })).not.toThrow();
  });

  it("the worker runs by default and WORKER_ENABLED=false turns it off", () => {
    expect(loadEnv(PROD).workerEnabled).toBe(true);
    expect(loadEnv({ ...PROD, WORKER_ENABLED: "false" }).workerEnabled).toBe(false);
    expect(() => loadEnv({ ...PROD, WORKER_ENABLED: "no" })).toThrow(/WORKER_ENABLED/);
  });

  it("production serves the built UI from dist/ unless UI_DIST_DIR is set empty (API only)", () => {
    expect(loadEnv(PROD).uiDistDir).toBe("dist");
    expect(loadEnv({ ...PROD, UI_DIST_DIR: "/srv/ui" }).uiDistDir).toBe("/srv/ui");
    expect(loadEnv({ ...PROD, UI_DIST_DIR: "" }).uiDistDir).toBeNull();
    expect(loadEnv({ NODE_ENV: "development" }).uiDistDir).toBeNull();
  });
});
