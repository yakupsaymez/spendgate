/**
 * AC21.6 (ADR-0014 §9). The root of the local certificate authority is the certificate a person
 * must act on (every device that trusts it needs the new one); the leaf (12 h) and the
 * intermediate (7 d) renew themselves, so for them only "does the served chain verify now" counts.
 * Time arrives as a parameter (PRODUCT A5).
 */
export const ROOT_WARN_DAYS = 30;

type CertStatus = "OK" | "WARN" | "FAIL";

export type CertAssessment = { status: CertStatus; rootDaysLeft: number; leafHoursLeft: number };

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export function assessCertificates(input: {
  now: Date;
  rootNotAfter: Date;
  leafNotAfter: Date;
  chainValid: boolean;
}): CertAssessment {
  const now = input.now.getTime();
  const rootDaysLeft = Math.floor((input.rootNotAfter.getTime() - now) / DAY_MS);
  const leafHoursLeft = Math.floor((input.leafNotAfter.getTime() - now) / HOUR_MS);
  const expired = input.rootNotAfter.getTime() <= now || input.leafNotAfter.getTime() <= now;
  let status: CertStatus = "OK";
  if (!input.chainValid || expired) status = "FAIL";
  else if (rootDaysLeft <= ROOT_WARN_DAYS) status = "WARN";
  return { status, rootDaysLeft, leafHoursLeft };
}
