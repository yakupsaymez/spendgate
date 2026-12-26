import { readFileSync } from "node:fs";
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
  ANTHROPIC_API_KEY: "sk-prod",
  ANTHROPIC_MODEL: "claude-opus-5-5",
  COMPANY_TAX_ID: "1234567890",
  ALERT_CHANNEL: "disabled",
};
/** ADR-0015 §5 (E3): a configured operations alert channel, instead of ALERT_CHANNEL=disabled. */
const ALERTS = {
  ALERT_CHANNEL: undefined,
  ALERT_SMTP_HOST: "smtp.gmail.com",
  ALERT_SMTP_USER: "alerts@example.com",
  ALERT_SMTP_PASS: "alert-app-password",
  ALERT_SMTP_FROM: "SpendGate Ops <alerts@example.com>",
  ALERT_EMAIL_TO: "alerts@example.com",
};

describe("ADR-0015 §5 (E3, B11): the operations alert channel", () => {
  it("production refuses to start without it and names every missing variable at once", () => {
    expect(() => loadEnv({ ...PROD, ALERT_CHANNEL: undefined })).toThrow(
      /ALERT_SMTP_HOST, ALERT_SMTP_FROM, ALERT_EMAIL_TO required in production \(or ALERT_CHANNEL=disabled\)/,
    );
    expect(() => loadEnv({ ...PROD, ...ALERTS, ALERT_EMAIL_TO: "" })).toThrow(
      /ALERT_EMAIL_TO required in production/,
    );
  });

  it("ALERT_CHANNEL=disabled is the only explicit opt-out", () => {
    expect(loadEnv(PROD).alerts).toBe("disabled");
    expect(() => loadEnv({ ...PROD, ALERT_CHANNEL: "off" })).toThrow(/ALERT_CHANNEL/);
  });

  it("a configured channel is its own sender (port 587 by default), apart from SMTP_*", () => {
    const env = loadEnv({ ...PROD, ...ALERTS });
    expect(env.alerts).toEqual({
      to: "alerts@example.com",
      smtp: {
        host: "smtp.gmail.com",
        port: 587,
        user: "alerts@example.com",
        pass: "alert-app-password",
        from: "SpendGate Ops <alerts@example.com>",
        allowPlaintext: false,
      },
    });
    expect(env.smtp?.host).toBe("smtp");
  });

  it("development without any ALERT_* is disabled; a partial setup is refused by name", () => {
    expect(loadEnv({ NODE_ENV: "development", LLM_ADAPTER: "fake" }).alerts).toBe("disabled");
    expect(() =>
      loadEnv({ NODE_ENV: "development", LLM_ADAPTER: "fake", ALERT_SMTP_HOST: "mail" }),
    ).toThrow(/ALERT_SMTP_FROM, ALERT_EMAIL_TO required/);
  });

  it("tests never build an alert sender", () => {
    expect(loadEnv({ NODE_ENV: "test", ...ALERTS }).alerts).toBeNull();
  });
});

describe("ADR-0015 §5, B10: monitor thresholds, state directories and the heartbeat", () => {
  const HB = "https://hc-ping.com/0b8f6c2e-heartbeat-secret";

  it("has the B10 defaults and no heartbeat unless HEARTBEAT_URL is set", () => {
    expect(loadEnv(PROD).monitor).toEqual({
      heartbeatUrl: undefined,
      intervalMs: 300_000,
      probeEveryMs: 3_600_000,
      maxBackupAgeMs: 26 * 3_600_000,
      workerFailedToursLimit: 3,
      opsStateDir: "var/ops",
      stateDir: "var/monitor",
    });
  });

  it("reads every override", () => {
    const env = loadEnv({
      ...PROD,
      HEARTBEAT_URL: HB,
      MONITOR_INTERVAL_MS: "60000",
      ALERT_SMTP_PROBE_MS: "600000",
      BACKUP_MAX_AGE_HOURS: "720",
      MONITOR_WORKER_FAILED_TOURS: "100",
      OPS_STATE_DIR: "/app/var/ops",
      MONITOR_STATE_DIR: "/app/var/monitor",
    });
    expect(env.monitor).toEqual({
      heartbeatUrl: HB,
      intervalMs: 60_000,
      probeEveryMs: 600_000,
      maxBackupAgeMs: 720 * 3_600_000,
      workerFailedToursLimit: 100,
      opsStateDir: "/app/var/ops",
      stateDir: "/app/var/monitor",
    });
  });

  it("refuses out-of-range thresholds by name", () => {
    for (const [name, value] of [
      ["BACKUP_MAX_AGE_HOURS", "0"],
      ["BACKUP_MAX_AGE_HOURS", "721"],
      ["MONITOR_WORKER_FAILED_TOURS", "0"],
      ["MONITOR_WORKER_FAILED_TOURS", "101"],
      ["MONITOR_INTERVAL_MS", "999"],
      ["ALERT_SMTP_PROBE_MS", "59999"],
    ] as const) {
      expect(() => loadEnv({ ...PROD, [name]: value })).toThrow(new RegExp(name));
    }
  });

  it("refuses a HEARTBEAT_URL that is not http(s), without echoing the value", () => {
    for (const bad of ["hc-ping.com/heartbeat-secret", "ftp://hc-ping.com/heartbeat-secret"]) {
      let message = "";
      try {
        loadEnv({ ...PROD, HEARTBEAT_URL: bad });
      } catch (err) {
        message = String(err);
      }
      expect(message).toMatch(/HEARTBEAT_URL/);
      expect(message).not.toContain("heartbeat-secret");
    }
  });
});

describe("AC27.11: the approval e-mail's default sender", () => {
  it("is Savak when SMTP_FROM is unset or empty; a set one is kept", () => {
    const sender = "Savak <no-reply@spendgate.local>";
    expect(loadEnv(PROD).smtp?.from).toBe(sender);
    expect(loadEnv({ ...PROD, SMTP_FROM: "" }).smtp?.from).toBe(sender);
    expect(loadEnv({ ...PROD, SMTP_FROM: "Onay <a@b.example>" }).smtp?.from).toBe(
      "Onay <a@b.example>",
    );
  });

  it("is the same in the compose file and the example environment", () => {
    expect(readFileSync("docker-compose.yml", "utf8")).toContain(
      `SMTP_FROM: \${SMTP_FROM:-Savak <no-reply@spendgate.local>}`,
    );
    expect(readFileSync(".env.example", "utf8")).toContain(
      "\nSMTP_FROM=Savak <no-reply@spendgate.local>\n",
    );
  });

  it("the smoke client waits for the alert under its new subject", () => {
    expect(readFileSync("scripts/smoke-chain.mjs", "utf8")).toContain(
      `"Savak alert: signature_test_root"`,
    );
  });
});

describe("PRODUCT S16 (ADR-0015 §9): plain-text SMTP only without credentials", () => {
  it("SMTP_ALLOW_PLAINTEXT=true is refused together with SMTP_USER or SMTP_PASS", () => {
    expect(() => loadEnv({ ...PROD, SMTP_ALLOW_PLAINTEXT: "true", SMTP_USER: "u" })).toThrow(
      /SMTP_ALLOW_PLAINTEXT/,
    );
    expect(() => loadEnv({ ...PROD, SMTP_ALLOW_PLAINTEXT: "true", SMTP_PASS: "p" })).toThrow(
      /SMTP_ALLOW_PLAINTEXT/,
    );
  });

  it("ALERT_SMTP_ALLOW_PLAINTEXT=true is refused together with credentials", () => {
    expect(() => loadEnv({ ...PROD, ...ALERTS, ALERT_SMTP_ALLOW_PLAINTEXT: "true" })).toThrow(
      /ALERT_SMTP_ALLOW_PLAINTEXT/,
    );
  });

  it("without credentials it is accepted (Mailpit in compose) and off by default", () => {
    const env = loadEnv({ ...PROD, SMTP_HOST: "mailpit", SMTP_ALLOW_PLAINTEXT: "true" });
    expect(env.smtp?.allowPlaintext).toBe(true);
    expect(loadEnv(PROD).smtp?.allowPlaintext).toBe(false);
  });
});

describe("AC15.10 COMPANY_TAX_ID (ADR-0010 §6): the e-Fatura recipient", () => {
  it("production requires it and names it", () => {
    expect(() => loadEnv({ ...PROD, COMPANY_TAX_ID: undefined })).toThrow(
      /COMPANY_TAX_ID required in production/,
    );
    expect(() => loadEnv({ ...PROD, COMPANY_TAX_ID: "" })).toThrow(/COMPANY_TAX_ID/);
  });

  it("must be a VKN (10) or TCKN (11) of digits", () => {
    expect(loadEnv(PROD).companyTaxId).toBe("1234567890");
    expect(loadEnv({ ...PROD, COMPANY_TAX_ID: "12345678901" }).companyTaxId).toBe("12345678901");
    for (const bad of ["123456789", "123456789012", "12345 67890", "VKN1234567"]) {
      expect(() => loadEnv({ ...PROD, COMPANY_TAX_ID: bad })).toThrow(/COMPANY_TAX_ID/);
    }
  });

  it("development and test may leave it unset (XML then quarantines RECIPIENT_UNCONFIGURED)", () => {
    expect(loadEnv({ NODE_ENV: "test" }).companyTaxId).toBeUndefined();
    expect(loadEnv({ NODE_ENV: "development", LLM_ADAPTER: "fake" }).companyTaxId).toBeUndefined();
    expect(loadEnv({ NODE_ENV: "test", COMPANY_TAX_ID: "1234567890" }).companyTaxId).toBe(
      "1234567890",
    );
  });
});

describe("env (R1): one Zod module; production fails fast, development has local defaults", () => {
  it("rejects production without SMTP_HOST", () => {
    expect(() => loadEnv({ ...PROD, SMTP_HOST: undefined })).toThrow(/SMTP_HOST/);
  });

  it("rejects production without APP_ORIGIN", () => {
    expect(() => loadEnv({ ...PROD, APP_ORIGIN: undefined })).toThrow(/APP_ORIGIN/);
  });

  it("development (also when NODE_ENV is unset) defaults to the dev host and Mailpit", () => {
    for (const raw of [{ NODE_ENV: "development", LLM_ADAPTER: "fake" }, { LLM_ADAPTER: "fake" }]) {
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
      LLM_ADAPTER: "fake",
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
    expect(loadEnv({ NODE_ENV: "development", LLM_ADAPTER: "fake" }).trustProxy).toBe(false);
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
    expect(() => loadEnv({ NODE_ENV: "development", LLM_ADAPTER: "fake" })).not.toThrow();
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
    expect(loadEnv({ NODE_ENV: "development", LLM_ADAPTER: "fake" }).uiDistDir).toBeNull();
  });
});

describe("env (ADR-0002 §8, ADR-0007): no FakeLLMAdapter in production", () => {
  it("rejects production without ANTHROPIC_API_KEY or ANTHROPIC_MODEL", () => {
    expect(() => loadEnv({ ...PROD, ANTHROPIC_API_KEY: undefined })).toThrow(/ANTHROPIC_API_KEY/);
    expect(() => loadEnv({ ...PROD, ANTHROPIC_MODEL: "" })).toThrow(/ANTHROPIC_MODEL/);
  });

  it("rejects LLM_ADAPTER=fake in production, even with key and model set", () => {
    expect(() => loadEnv({ ...PROD, LLM_ADAPTER: "fake" })).toThrow(/not allowed in production/);
  });

  it("production uses the Anthropic adapter", () => {
    expect(loadEnv(PROD).llm).toEqual({
      adapter: "anthropic",
      apiKey: "sk-prod",
      model: "claude-opus-5-5",
      timeoutMs: 60_000,
    });
  });

  it("development needs key and model, or the explicit LLM_ADAPTER=fake choice", () => {
    expect(() => loadEnv({ NODE_ENV: "development" })).toThrow(/LLM_ADAPTER=fake/);
    expect(loadEnv({ NODE_ENV: "development", LLM_ADAPTER: "fake" }).llm).toEqual({
      adapter: "fake",
    });
    expect(
      loadEnv({ NODE_ENV: "development", ANTHROPIC_API_KEY: "k", ANTHROPIC_MODEL: "m" }).llm,
    ).toMatchObject({ adapter: "anthropic" });
  });

  it("LLM_ADAPTER=anthropic insists on key and model everywhere", () => {
    expect(() => loadEnv({ NODE_ENV: "test", LLM_ADAPTER: "anthropic" })).toThrow(
      /ANTHROPIC_API_KEY, ANTHROPIC_MODEL required/,
    );
  });
});
