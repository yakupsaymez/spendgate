import { describe, expect, it } from "vitest";
import { decideResend, RESEND_LIMIT } from "../src/domain/approval-resend";
import { deliveryErrorClass, isDeadLetter } from "../src/domain/outbox";

const now = new Date("2026-12-13T12:00:00Z");
const later = new Date("2026-12-14T12:00:00Z");

describe("AC18.1 isDeadLetter: only a closed, never-sent row that did not close for a dead token", () => {
  const base = { sentAt: null, nextAttemptAt: null, lastError: "Connection timeout" };
  it.each([
    ["closed after the last failure", base, true],
    ["fifth attempt still leased (next_attempt_at set)", { ...base, nextAttemptAt: later }, false],
    ["waiting for a retry", { ...base, nextAttemptAt: later, lastError: "x" }, false],
    ["sent", { ...base, sentAt: now, lastError: null }, false],
    ["token used up", { ...base, lastError: "TOKEN_INACTIVE" }, false],
    ["pre-v2 row", { ...base, lastError: "LEGACY_PRE_V2" }, false],
  ])("%s", (_, row, dead) => {
    expect(isDeadLetter(row)).toBe(dead);
  });
});

describe("AC18.1 deliveryErrorClass: the raw SMTP text never reaches the desk", () => {
  it.each([
    ["Connection timeout", "TIMEOUT"],
    ["Greeting never received", "TIMEOUT"],
    ["read ETIMEDOUT", "TIMEOUT"],
    ["connect ECONNREFUSED 127.0.0.1:1025", "CONNECTION"],
    ["getaddrinfo ENOTFOUND smtp.example", "CONNECTION"],
    ["Invalid login: 535 5.7.8 Authentication failed", "AUTH"],
    [
      "Can't send mail - all recipients were rejected: 550 5.1.1 <x@y>: unknown",
      "RECIPIENT_REJECTED",
    ],
    ["Message failed: 421 try later", "OTHER"],
    [null, "OTHER"],
  ] as const)("%s → %s", (raw, cls) => {
    expect(deliveryErrorClass(raw)).toBe(cls);
  });
});

describe("ADR-0011 decideResend", () => {
  const ok = {
    documentStatus: "RESERVED" as const,
    reservationActive: true,
    expiresAt: later,
    hasUsableToken: true,
    issuedForRole: 1,
    recipient: "a@test.local",
  };
  it.each([
    ["live link", ok, "OK"],
    ["not reserved", { ...ok, documentStatus: "POSTED" as const }, "NOT_RESERVED"],
    ["reservation released", { ...ok, reservationActive: false }, "NOT_RESERVED"],
    ["deadline reached (A3)", { ...ok, expiresAt: now }, "EXPIRED"],
    ["expiry beats a missing recipient", { ...ok, expiresAt: now, recipient: null }, "EXPIRED"],
    ["no usable link for the role", { ...ok, hasUsableToken: false }, "RECIPIENT_UNAVAILABLE"],
    ["no address for the role", { ...ok, recipient: null }, "RECIPIENT_UNAVAILABLE"],
    ["last allowed resend", { ...ok, issuedForRole: RESEND_LIMIT }, "OK"],
    ["limit reached", { ...ok, issuedForRole: RESEND_LIMIT + 1 }, "RESEND_LIMIT_REACHED"],
  ] as const)("%s → %s", (_, state, verdict) => {
    expect(decideResend(state, now)).toBe(verdict);
  });
});
