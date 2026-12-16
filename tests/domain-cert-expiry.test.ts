import { describe, expect, it } from "vitest";
import { assessCertificates, ROOT_WARN_DAYS } from "../src/domain/cert-expiry";

// AC21.6 (ADR-0014 §9): the root is the certificate a person must act on; leaf and intermediate
// renew themselves, so for them only "does the chain verify now" matters.
const NOW = new Date("2026-12-16T12:00:00Z");
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);

describe("assessCertificates (AC21.6)", () => {
  it("OK: root far from expiry, chain verifies", () => {
    expect(
      assessCertificates({
        now: NOW,
        rootNotAfter: days(3600),
        leafNotAfter: hours(11),
        chainValid: true,
      }),
    ).toEqual({ status: "OK", rootDaysLeft: 3600, leafHoursLeft: 11 });
  });

  it(`WARN: root within ${ROOT_WARN_DAYS} days, reported in whole days`, () => {
    expect(
      assessCertificates({
        now: NOW,
        rootNotAfter: new Date(days(ROOT_WARN_DAYS).getTime() + 3_600_000),
        leafNotAfter: hours(5),
        chainValid: true,
      }),
    ).toMatchObject({ status: "WARN", rootDaysLeft: ROOT_WARN_DAYS });
    expect(
      assessCertificates({
        now: NOW,
        rootNotAfter: days(31),
        leafNotAfter: hours(5),
        chainValid: true,
      }).status,
    ).toBe("OK");
  });

  it("FAIL: the chain does not verify, the leaf or the root has expired", () => {
    const base = { now: NOW, rootNotAfter: days(3600), leafNotAfter: hours(11), chainValid: true };
    expect(assessCertificates({ ...base, chainValid: false }).status).toBe("FAIL");
    expect(assessCertificates({ ...base, leafNotAfter: hours(-1) })).toMatchObject({
      status: "FAIL",
      leafHoursLeft: -1,
    });
    expect(assessCertificates({ ...base, rootNotAfter: days(-2) })).toMatchObject({
      status: "FAIL",
      rootDaysLeft: -2,
    });
  });
});
