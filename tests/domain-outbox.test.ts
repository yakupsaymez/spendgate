import { describe, expect, it } from "vitest";
import {
  absoluteApprovalText,
  afterFailure,
  messageIdOf,
  OUTBOX_LEASE_MS,
  OUTBOX_MAX_ATTEMPTS,
  redactApprovalLink,
  retryDelayMs,
  SMTP_TIMEOUTS,
} from "../src/domain/outbox";

const TOKEN = "A".repeat(43);
const BODY = `Onay bekleyen fatura INV-1: /approve/${TOKEN}`;
const NOW = new Date("2026-12-08T09:00:00Z");

describe("outbox delivery rules (ADR-0005)", () => {
  it("the whole SMTP budget (connection + greeting + socket) fits inside one lease", () => {
    const total = SMTP_TIMEOUTS.connectionMs + SMTP_TIMEOUTS.greetingMs + SMTP_TIMEOUTS.socketMs;
    expect(total).toBeLessThan(OUTBOX_LEASE_MS);
  });

  it("retry delay grows exponentially and is capped", () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(2)).toBe(120_000);
    expect(retryDelayMs(3)).toBe(240_000);
    expect(retryDelayMs(30)).toBe(3_600_000);
  });

  it("a failure before MAX schedules a retry and keeps the link; the last one closes and redacts", () => {
    expect(afterFailure(1, NOW)).toEqual({
      nextAttemptAtMs: NOW.getTime() + 60_000,
      redact: false,
    });
    expect(afterFailure(OUTBOX_MAX_ATTEMPTS, NOW)).toEqual({ nextAttemptAtMs: null, redact: true });
  });

  it("the emailed text carries the absolute link on APP_ORIGIN", () => {
    expect(absoluteApprovalText(BODY, "https://spendgate.example")).toBe(
      `Onay bekleyen fatura INV-1: https://spendgate.example/approve/${TOKEN}`,
    );
  });

  it("redaction removes the raw token and is idempotent", () => {
    const once = redactApprovalLink(BODY);
    expect(once).not.toContain(TOKEN);
    expect(once).toContain("INV-1");
    expect(redactApprovalLink(once)).toBe(once);
  });

  it("Message-ID is deterministic per outbox row", () => {
    expect(messageIdOf("6f1c-row")).toBe("<6f1c-row@spendgate>");
    expect(messageIdOf("6f1c-row")).toBe(messageIdOf("6f1c-row"));
  });
});
