import type { AddressInfo, Socket } from "node:net";
import { createServer, type Server } from "node:net";

/**
 * AC20.2: a minimal SMTP server that accepts the session and refuses every recipient with a
 * `550` naming the address, the way a real relay does. The rejection text therefore carries a
 * personal value, which must reach `outbox_messages.last_error` but never a log line.
 */
export async function startRejectingSmtp(): Promise<{ port: number; close: () => Promise<void> }> {
  const server: Server = createServer((socket) => {
    socket.setEncoding("utf8");
    socket.write("220 fake-smtp ready\r\n");
    let buffer = "";
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      let end = buffer.indexOf("\r\n");
      while (end >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        socket.write(reply(line));
        if (/^QUIT/i.test(line)) socket.end();
        end = buffer.indexOf("\r\n");
      }
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/**
 * PRODUCT S16 (ADR-0015 §9): a server that offers AUTH but never STARTTLS, and records every
 * command line it receives, so a test can prove no credential byte was sent in plain text.
 */
export async function startPlaintextAuthSmtp(): Promise<{
  port: number;
  lines: string[];
  close: () => Promise<void>;
}> {
  const lines: string[] = [];
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.setEncoding("utf8");
    socket.write("220 plaintext-smtp ready\r\n");
    let buffer = "";
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      let end = buffer.indexOf("\r\n");
      while (end >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        lines.push(line);
        socket.write(plaintextReply(line));
        if (/^QUIT/i.test(line)) socket.end();
        end = buffer.indexOf("\r\n");
      }
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    port,
    lines,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

function plaintextReply(line: string): string {
  if (/^EHLO/i.test(line)) return "250-plaintext-smtp\r\n250 AUTH PLAIN LOGIN\r\n";
  if (/^AUTH/i.test(line)) return "235 2.7.0 Authentication successful\r\n";
  if (/^MAIL FROM/i.test(line) || /^RCPT TO/i.test(line)) return "250 2.1.0 Ok\r\n";
  if (/^DATA/i.test(line)) return "354 End data with <CR><LF>.<CR><LF>\r\n";
  if (line === ".") return "250 2.0.0 Ok: queued\r\n";
  if (/^QUIT/i.test(line)) return "221 2.0.0 Bye\r\n";
  // Inside DATA only the lone "." gets an answer; every other command is refused.
  if (/^[A-Z]{4,8}( |$)/.test(line)) return "502 5.5.2 Command not recognized\r\n";
  return "";
}

function reply(line: string): string {
  const rcpt = /^RCPT TO:\s*<([^>]*)>/i.exec(line);
  if (rcpt) return `550 5.1.1 <${rcpt[1]}>: Recipient address rejected: User unknown\r\n`;
  if (/^(EHLO|HELO)/i.test(line)) return "250 fake-smtp\r\n";
  if (/^MAIL FROM/i.test(line)) return "250 2.1.0 Ok\r\n";
  if (/^RSET/i.test(line)) return "250 2.0.0 Ok\r\n";
  if (/^QUIT/i.test(line)) return "221 2.0.0 Bye\r\n";
  return "502 5.5.2 Command not recognized\r\n";
}
