import { describe, expect, it } from "vitest";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { eventLine, eventsOf, fieldLabel } from "../src/client/screens/admin/event-line";
import type { AdminEvent, AdminEventRow, DepartmentSnapshot } from "../src/contracts/admin";

const { tr, en } = DICTIONARIES;

const FINANCE = "finans@ornek.com.tr";

const row = (
  event: AdminEvent,
  before: AdminEventRow["before"],
  after: AdminEventRow["after"],
  actorEmail: string | null = FINANCE,
): AdminEventRow => ({
  id: 1,
  createdAt: "2026-03-02T06:00:00.000Z",
  actorEmail,
  event,
  subjectKind: event.startsWith("USER_") ? "USER" : "DEPARTMENT",
  subjectId: "00000000-0000-4000-8000-000000000001",
  subjectLabel: "x",
  before,
  after,
});

const user = { email: "a@ornek.com.tr", role: "FINANCE" as const, disabledAt: null };
const dept: DepartmentSnapshot = {
  name: "Tesis",
  approverEmail: "asil@ornek.com.tr",
  backupApproverEmail: "yedek@ornek.com.tr",
  archivedAt: null,
};
const updated = (change: Partial<DepartmentSnapshot>) =>
  row("DEPARTMENT_UPDATED", dept, { ...dept, ...change });

describe("AC37.4: the second line of an event", () => {
  it('names the actor by e-mail, and what the system did "sistem"', () => {
    expect(eventLine(row("USER_CREATED", null, user), tr)).toBe(`Rol: Finans · ${FINANCE}`);
    expect(eventLine(row("USER_CREATED", null, user, null), tr)).toBe("Rol: Finans · sistem");
    expect(eventLine(row("USER_CREATED", null, user, null), en)).toBe("Role: Finance · system");
  });

  it("shows the backup beside the approver when a department is created (L91)", () => {
    expect(eventLine(row("DEPARTMENT_CREATED", null, dept), tr)).toBe(
      `Onaycı: asil@ornek.com.tr; Yedek: yedek@ornek.com.tr · ${FINANCE}`,
    );
    const alone = { ...dept, backupApproverEmail: null };
    expect(eventLine(row("DEPARTMENT_CREATED", null, alone), tr)).toBe(
      `Onaycı: asil@ornek.com.tr · ${FINANCE}`,
    );
  });

  it('writes a change as "x yerine y", an empty value as "yok"', () => {
    expect(eventLine(updated({ name: "Bakım", backupApproverEmail: null }), tr)).toBe(
      `Ad: Tesis yerine Bakım; Yedek: yedek@ornek.com.tr yerine yok · ${FINANCE}`,
    );
    expect(eventLine(updated({ approverEmail: "yeni@ornek.com.tr" }), en)).toBe(
      `Approver: yeni@ornek.com.tr instead of asil@ornek.com.tr · ${FINANCE}`,
    );
    const added = row("DEPARTMENT_UPDATED", { ...dept, backupApproverEmail: null }, dept);
    expect(eventLine(added, en)).toBe(`Backup: yedek@ornek.com.tr instead of none · ${FINANCE}`);
  });

  it('reads an update that changed nothing as "Değişiklik yok" (AC37.3)', () => {
    expect(eventLine(updated({}), tr)).toBe(`Değişiklik yok · ${FINANCE}`);
    expect(eventLine(updated({}), en)).toBe(`No change · ${FINANCE}`);
  });

  it("has no detail that only repeats the event's name", () => {
    const off = { ...user, disabledAt: "2026-03-02T06:00:00.000Z" };
    const shut = { ...dept, archivedAt: "2026-03-02T06:00:00.000Z" };
    for (const silent of [
      row("USER_PASSWORD_RESET", user, user),
      row("USER_DISABLED", user, off),
      row("USER_ENABLED", off, user),
      row("DEPARTMENT_ARCHIVED", dept, shut),
      row("DEPARTMENT_UNARCHIVED", shut, dept),
    ]) {
      expect(eventLine(silent, tr), silent.event).toBe(FINANCE);
    }
  });
});

describe("#98: every snapshot field has a label", () => {
  it("names each field of both snapshots, in both languages", () => {
    for (const t of [tr, en]) {
      for (const key of Object.keys({ ...user, ...dept }) as (keyof typeof user)[]) {
        expect(fieldLabel(key, t), key).toEqual(expect.any(String));
      }
    }
  });

  it("does not compile for a key without a label", () => {
    // @ts-expect-error a field the label map does not have
    expect(fieldLabel("limitMinor", tr)).toBeUndefined();
  });
});

describe("AC37.4: the events a subject kind can have", () => {
  it("narrows to the kind's own, and is all of them without one", () => {
    expect(eventsOf(undefined)).toHaveLength(8);
    expect(eventsOf("USER")).toEqual([
      "USER_CREATED",
      "USER_PASSWORD_RESET",
      "USER_DISABLED",
      "USER_ENABLED",
    ]);
    expect(eventsOf("DEPARTMENT").every((e) => e.startsWith("DEPARTMENT_"))).toBe(true);
    expect(eventsOf("DEPARTMENT")).toHaveLength(4);
  });
});
