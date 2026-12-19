import nodemailer, { type Transporter } from "nodemailer";
import { SMTP_TIMEOUTS } from "../domain/outbox";
import type { AppEnv, SmtpConfig } from "./env";

export type EmailMessage = { to: string; subject: string; text: string; messageId: string };
export type SendResult = { ok: true } | { ok: false; error: string };

/**
 * ADR-0005: like `LLMExtractorPort`, a sender reports failure as a value and never throws; the
 * outbox worker still guards against a broken adapter. Called outside any DB transaction.
 */
export type EmailSenderPort = { send(message: EmailMessage): Promise<SendResult> };

/** NODE_ENV=test only: records messages in memory; never touches the network. */
export class CapturingEmailSender implements EmailSenderPort {
  readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<SendResult> {
    this.sent.push(message);
    return { ok: true };
  }
}

const isLoopback = (host: string) =>
  host === "localhost" || host === "::1" || host === "[::1]" || /^127(\.\d{1,3}){3}$/.test(host);

/**
 * R5: every timeout comes from the domain, so one whole send fits inside one outbox lease.
 * PRODUCT S16 (ADR-0015 §9): port 465 is implicit TLS; any other port to a non-loopback host
 * must upgrade with STARTTLS before AUTH, unless plain text was allowed for a credential-less
 * catcher (env.ts refuses SMTP_ALLOW_PLAINTEXT together with credentials). Both senders use it.
 */
export function smtpTransportOptions(cfg: SmtpConfig) {
  const secure = cfg.port === 465;
  return {
    host: cfg.host,
    port: cfg.port,
    secure,
    requireTLS: !secure && !cfg.allowPlaintext && !isLoopback(cfg.host),
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass ?? "" } : undefined,
    connectionTimeout: SMTP_TIMEOUTS.connectionMs,
    greetingTimeout: SMTP_TIMEOUTS.greetingMs,
    socketTimeout: SMTP_TIMEOUTS.socketMs,
  };
}

export class SmtpEmailSender implements EmailSenderPort {
  private readonly transport: Transporter;

  constructor(private readonly cfg: SmtpConfig) {
    this.transport = nodemailer.createTransport(smtpTransportOptions(cfg));
  }

  async send(message: EmailMessage): Promise<SendResult> {
    try {
      await this.transport.sendMail({
        from: this.cfg.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        messageId: message.messageId,
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}

export function createEmailSender(env: AppEnv): EmailSenderPort {
  return env.smtp ? new SmtpEmailSender(env.smtp) : new CapturingEmailSender();
}
