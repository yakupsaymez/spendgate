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

describe("env (R1): one Zod module; production fails fast, development has local defaults", () => {
  it("rejects production without SMTP_HOST", () => {
    expect(() => loadEnv({ NODE_ENV: "production", APP_ORIGIN: ORIGIN })).toThrow(/SMTP_HOST/);
  });

  it("rejects production without APP_ORIGIN", () => {
    expect(() => loadEnv({ NODE_ENV: "production", SMTP_HOST: "smtp" })).toThrow(/APP_ORIGIN/);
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
    const env = loadEnv({ NODE_ENV: "production", APP_ORIGIN: ORIGIN, SMTP_HOST: "smtp" });
    expect(env.smtp?.port).toBe(587);
  });

  it("rejects an APP_ORIGIN that is not a bare origin", () => {
    expect(() =>
      loadEnv({ NODE_ENV: "production", SMTP_HOST: "smtp", APP_ORIGIN: `${ORIGIN}/app` }),
    ).toThrow(/APP_ORIGIN/);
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
    const env = loadEnv({ NODE_ENV: "production", APP_ORIGIN: ORIGIN, SMTP_HOST: "smtp" });
    if (!env.smtp) throw new Error("expected SMTP config");
    expect(smtpTransportOptions(env.smtp)).toMatchObject({
      connectionTimeout: SMTP_TIMEOUTS.connectionMs,
      greetingTimeout: SMTP_TIMEOUTS.greetingMs,
      socketTimeout: SMTP_TIMEOUTS.socketMs,
    });
  });
});
