import nodemailer from "nodemailer";
import { afterEach, describe, expect, it } from "vitest";
import { smtpTransportOptions } from "../src/server/email";
import type { SmtpConfig } from "../src/server/env";
import { startPlaintextAuthSmtp } from "./fake-smtp";

const cfg = (over: Partial<SmtpConfig> = {}): SmtpConfig => ({
  host: "smtp.example",
  port: 587,
  user: "sender@example.com",
  pass: "s16-test-password",
  from: "SpendGate <sender@example.com>",
  allowPlaintext: false,
  ...over,
});

describe("PRODUCT S16 (ADR-0015 §9): SMTP transport is encrypted", () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await close?.();
    close = undefined;
  });

  it("a remote server without STARTTLS fails the send and never sees an AUTH line", async () => {
    const server = await startPlaintextAuthSmtp();
    close = server.close;
    // The options are built for a remote host; only the socket is pointed at the fake server.
    const options = { ...smtpTransportOptions(cfg({ port: server.port })), host: "127.0.0.1" };
    const transport = nodemailer.createTransport(options);
    await expect(
      transport.sendMail({ from: "a@example.com", to: "b@example.com", subject: "s", text: "t" }),
    ).rejects.toThrow();
    expect(server.lines.some((l) => /^AUTH/i.test(l))).toBe(false);
    expect(server.lines.join("\n")).not.toContain("s16-test-password");
  });

  it("port 465 uses implicit TLS", () => {
    expect(smtpTransportOptions(cfg({ port: 465 }))).toMatchObject({ secure: true });
  });

  it("other ports to a remote host require STARTTLS", () => {
    expect(smtpTransportOptions(cfg())).toMatchObject({ secure: false, requireTLS: true });
  });

  it.each(["localhost", "127.0.0.1", "127.8.9.10", "::1"])(
    "loopback %s may speak plain text",
    (host) => {
      expect(smtpTransportOptions(cfg({ host })).requireTLS).toBe(false);
    },
  );

  it("SMTP_ALLOW_PLAINTEXT (no credentials) lets a remote catcher such as Mailpit speak plain text", () => {
    const options = smtpTransportOptions(
      cfg({ host: "mailpit", port: 1025, user: undefined, pass: undefined, allowPlaintext: true }),
    );
    expect(options.requireTLS).toBe(false);
    expect(options.auth).toBeUndefined();
  });
});
