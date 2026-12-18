import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isCertCheckDue } from "../domain/backup-policy";
import { checkCertificate } from "../server/cert-check";
import type { log as defaultLog } from "../server/log";
import { describeError } from "../server/log-safe";
import { writeJson } from "./ops-local";

type CertConfig = { CERT_CHECK_URL?: string; CERT_CHECK_CA: string; CERT_CHECK_ADDRESS?: string };

/** ADR-0015 §7, B17: the result goes to cert.json; no URL means "unconfigured". */
async function certCheck(cfg: CertConfig, dir: string, now: Date): Promise<string> {
  let result: Record<string, unknown> = { status: "unconfigured" };
  if (cfg.CERT_CHECK_URL) {
    result = await checkCertificate({
      url: cfg.CERT_CHECK_URL,
      ca: cfg.CERT_CHECK_CA,
      address: cfg.CERT_CHECK_ADDRESS,
      now,
    }).catch((err: unknown) => ({ status: "FAIL", error: describeError(err) }));
  }
  await writeJson(dir, "cert.json", { checkedAt: now.toISOString(), ...result });
  return String(result.status);
}

async function lastCheckedAt(dir: string): Promise<Date | null> {
  try {
    const at = (
      JSON.parse(await readFile(join(dir, "cert.json"), "utf8")) as { checkedAt?: unknown }
    ).checkedAt;
    const ms = typeof at === "string" ? Date.parse(at) : Number.NaN;
    return Number.isNaN(ms) ? null : new Date(ms);
  } catch {
    // Missing or unreadable: check now.
    return null;
  }
}

/**
 * ADR-0015 §7 (review 5): every ops tour checks the certificate when the last check is an hour
 * old, whether or not a backup is due; a fixed root.crt closes the condition within an hour.
 */
export async function certTour(
  cfg: CertConfig,
  dir: string,
  now: Date,
  log: typeof defaultLog,
): Promise<void> {
  try {
    if (!isCertCheckDue({ now, lastCheckedAt: await lastCheckedAt(dir) })) return;
    log("info", "ops.cert", { status: await certCheck(cfg, dir, now) });
  } catch (err) {
    log("error", "ops.cert_failed", { err: describeError(err) });
  }
}
