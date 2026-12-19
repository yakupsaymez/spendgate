import { describe, expect, it } from "vitest";
import {
  isCertCheckDue,
  isDue,
  type LocalBackup,
  selectLocalPrune,
} from "../src/domain/backup-policy";

const TZ = "Europe/Istanbul";
/** Istanbul is UTC+3 all year: 03:00 local is 00:00Z. */
const at = (iso: string) => new Date(iso);
const due = (now: string, lastSuccessAt: string | null, lastAttemptAt: string | null) =>
  isDue({
    now: at(now),
    lastSuccessAt: lastSuccessAt ? at(lastSuccessAt) : null,
    lastAttemptAt: lastAttemptAt ? at(lastAttemptAt) : null,
    dailyAt: "03:00",
    timeZone: TZ,
  });

describe("ADR-0015 §3 (B6): isDue — a 60 s tour, never one long timer", () => {
  it("runs at the daily time and not again the same day", () => {
    expect(due("2026-12-17T00:00:30Z", "2026-12-16T00:01:00Z", "2026-12-16T00:00:30Z")).toBe(true);
    // Same day 03:01, after the 03:00 run: no second run.
    expect(due("2026-12-17T00:01:00Z", "2026-12-17T00:00:40Z", "2026-12-17T00:00:30Z")).toBe(false);
  });

  it("is not due before the daily time when yesterday's run succeeded", () => {
    expect(due("2026-12-17T23:59:00Z", "2026-12-17T00:01:00Z", "2026-12-17T00:00:30Z")).toBe(false);
  });

  it("a clock jump from 02:59 to 09:00 next day gives exactly one catch-up run", () => {
    const before = "2026-12-16T23:59:00Z"; // 02:59 local on the 17th
    expect(due(before, "2026-12-16T00:01:00Z", "2026-12-16T00:00:30Z")).toBe(false);
    const after = "2026-12-18T06:00:00Z"; // 09:00 local on the 18th
    expect(due(after, "2026-12-16T00:01:00Z", "2026-12-16T00:00:30Z")).toBe(true);
    // The catch-up run is recorded at 09:00; the next tour a minute later does not run again.
    expect(due("2026-12-18T06:01:00Z", "2026-12-18T06:00:40Z", "2026-12-18T06:00:00Z")).toBe(false);
  });

  it("at start-up a last success older than 24 h runs at once (catch-up)", () => {
    expect(due("2026-12-17T12:00:00Z", "2026-12-16T11:00:00Z", "2026-12-17T00:00:10Z")).toBe(true);
    expect(due("2026-12-17T12:00:00Z", null, null)).toBe(true);
  });

  it("a failed catch-up is retried after an hour, not on every tour", () => {
    expect(due("2026-12-17T12:30:00Z", "2026-12-16T00:01:00Z", "2026-12-17T12:00:00Z")).toBe(false);
    expect(due("2026-12-17T13:00:00Z", "2026-12-16T00:01:00Z", "2026-12-17T12:00:00Z")).toBe(true);
  });

  it("refuses a daily time that is not HH:MM", () => {
    expect(() =>
      isDue({
        now: at("2026-12-17T00:00:00Z"),
        lastSuccessAt: null,
        lastAttemptAt: null,
        dailyAt: "3am",
        timeZone: TZ,
      }),
    ).toThrow(/dailyAt/);
  });

  // Review D-b (B6): a success and attempt recorded while the clock ran ahead are not trusted once
  // they lie more than a minute in the future; up to a minute ahead they count as before.
  it("ignores a last success and attempt more than a minute in the future (the clock stepped back)", () => {
    const now = "2026-12-17T12:00:00Z";
    expect(due(now, "2026-12-20T00:01:00Z", "2026-12-20T00:00:30Z")).toBe(true);
    expect(due(now, "2026-12-17T12:01:01Z", "2026-12-17T12:01:01Z")).toBe(true);
    // Within the minute: the attempt is after today's slot, the success fresh, so not due.
    expect(due(now, "2026-12-17T12:00:59Z", "2026-12-17T12:00:59Z")).toBe(false);
  });
});

const b = (stamp: string, ok: boolean): LocalBackup => ({ stamp, ok });

describe("AC22.9: the newest successful local backup is never pruned", () => {
  it("keeps the newest `keep` backups and prunes the older ones", () => {
    const list = ["20261210T000000Z", "20261211T000000Z", "20261212T000000Z"].map((s) =>
      b(s, true),
    );
    expect(selectLocalPrune(list, 2)).toEqual(["20261210T000000Z"]);
  });

  it("never selects the newest success, even when newer runs failed or were INCOMPLETE", () => {
    const list = [
      b("20261210T000000Z", true),
      b("20261211T000000Z", true),
      b("20261212T000000Z", false),
      b("20261213T000000Z", false),
    ];
    expect(selectLocalPrune(list, 2)).toEqual(["20261210T000000Z"]);
  });

  it("keep=0 still keeps the newest success", () => {
    const list = [b("20261211T000000Z", true), b("20261212T000000Z", false)];
    expect(selectLocalPrune(list, 0)).toEqual(["20261212T000000Z"]);
  });

  it("input order does not matter", () => {
    const list = [
      b("20261212T000000Z", true),
      b("20261210T000000Z", true),
      b("20261211T000000Z", true),
    ];
    expect(selectLocalPrune(list, 1).sort()).toEqual(["20261210T000000Z", "20261211T000000Z"]);
  });
});

describe("ADR-0015 §7 (review 5): the certificate is checked hourly, independent of the backup", () => {
  const certDue = (now: string, last: string | null) =>
    isCertCheckDue({ now: at(now), lastCheckedAt: last ? at(last) : null });

  it("never checked → due", () => {
    expect(certDue("2026-12-17T10:00:00Z", null)).toBe(true);
  });

  it("due an hour after the last check, not before", () => {
    expect(certDue("2026-12-17T10:59:59Z", "2026-12-17T10:00:00Z")).toBe(false);
    expect(certDue("2026-12-17T11:00:00Z", "2026-12-17T10:00:00Z")).toBe(true);
  });

  it("a check from the future (the clock stepped back) is not trusted: due (B6)", () => {
    expect(certDue("2026-12-17T10:00:00Z", "2026-12-17T12:00:00Z")).toBe(true);
  });
});
