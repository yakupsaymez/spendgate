import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { connect } from "node:tls";
import { assessCertificates, type CertAssessment } from "../domain/cert-expiry";
import { describeError } from "./log-safe";

/**
 * AC21.6 (ADR-0014 §9): `npm run cert:check -- --url https://<host> --ca <root.crt>
 * [--address <ip>]`. Dials the TLS proxy, verifies the served chain against the given root (the
 * one the devices trust) and reports the root's days left; the leaf's hours left are information.
 * Exit 0 OK, 1 WARN, 2 FAIL or error. `/healthz` stays as it is: the API does not hold TLS.
 */
export type CertReport = CertAssessment & { chainValid: boolean; error: string | null };

export async function checkCertificate(opts: {
  url: string;
  ca: string;
  /** Dial this address instead of resolving the host (SNI and the name check stay on the host). */
  address?: string;
  now?: Date;
}): Promise<CertReport> {
  const url = new URL(opts.url);
  if (url.protocol !== "https:") throw new Error("--url must be an https:// address");
  const caPem = readFileSync(opts.ca);
  const root = new X509Certificate(caPem);
  const { leafNotAfter, authorized, error } = await new Promise<{
    leafNotAfter: Date;
    authorized: boolean;
    error: string | null;
  }>((resolve, reject) => {
    // Measure, do not trust: the handshake completes either way and `authorized` says whether
    // the chain verified against `ca`; the host name is checked separately below.
    const socket = connect({
      host: opts.address ?? url.hostname,
      port: Number(url.port || 443),
      servername: url.hostname,
      ca: caPem,
      rejectUnauthorized: false,
      timeout: 10_000,
    });
    socket.once("secureConnect", () => {
      const leaf = socket.getPeerX509Certificate();
      socket.end();
      if (!leaf) return reject(new Error("the server sent no certificate"));
      const nameOk = leaf.checkHost(url.hostname) !== undefined;
      const authError = socket.authorizationError ? String(socket.authorizationError) : null;
      resolve({
        leafNotAfter: new Date(leaf.validTo),
        authorized: socket.authorized && nameOk,
        error: authError ?? (nameOk ? null : "HOST_MISMATCH"),
      });
    });
    socket.once("timeout", () => socket.destroy(new Error("TLS connection timed out")));
    socket.once("error", reject);
  });
  const assessment = assessCertificates({
    now: opts.now ?? new Date(),
    rootNotAfter: new Date(root.validTo),
    leafNotAfter,
    chainValid: authorized,
  });
  return { ...assessment, chainValid: authorized, error };
}

function arg(argv: string[], name: string): string | undefined {
  const at = argv.indexOf(name);
  return at === -1 ? undefined : argv[at + 1];
}

async function main(argv: string[]): Promise<number> {
  const url = arg(argv, "--url");
  const ca = arg(argv, "--ca");
  if (!url || !ca) {
    console.error("usage: cert:check -- --url https://<host> --ca <root.crt> [--address <ip>]");
    return 2;
  }
  const report = await checkCertificate({ url, ca, address: arg(argv, "--address") });
  console.log(
    `cert: ${report.status} root ${report.rootDaysLeft} days left, leaf ${report.leafHoursLeft} hours left, chain ${report.chainValid ? "verified" : `NOT verified (${report.error})`}`,
  );
  return { OK: 0, WARN: 1, FAIL: 2 }[report.status];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      console.error(`cert check failed: ${describeError(err)}`);
      process.exitCode = 2;
    },
  );
}
