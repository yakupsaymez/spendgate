import { describe, expect, it } from "vitest";
import {
  draftOf,
  fieldErrors,
  noteOf,
  openingCopy,
  updateBody,
} from "../src/client/screens/admin/department-draft";
import { keepPlaces } from "../src/client/screens/admin/places";
import { departmentChanges } from "../src/contracts/admin";

const LEAD = "selin.aydin@ornek.com.tr";
const BACKUP = "burak.demir@ornek.com.tr";
const row = () => ({
  id: "d1",
  name: "Tesis ve İdari İşler",
  approverEmail: LEAD,
  backupApproverEmail: BACKUP as string | null,
  archivedAt: null as string | null,
});

describe("AC37.2: what counts as a change", () => {
  it("is nothing for the values the form opened with", () => {
    const opened = openingCopy(row());
    expect(departmentChanges(opened, draftOf(opened))).toEqual([]);
  });

  it("ignores outer and doubled spaces and capitals in an address", () => {
    const opened = openingCopy(row());
    const typed = {
      name: "  Tesis ve   İdari İşler ",
      approverEmail: ` ${LEAD.toUpperCase()} `,
      backupApproverEmail: "Burak.Demir@Ornek.com.tr",
    };
    expect(departmentChanges(opened, typed)).toEqual([]);
  });

  it("names each field that differs, also a removed backup and a capital in the name", () => {
    const opened = openingCopy(row());
    const typed = {
      name: "Tesis ve idari İşler",
      approverEmail: "yeni@x.co",
      backupApproverEmail: "",
    };
    expect(departmentChanges(opened, typed)).toEqual([
      "name",
      "approverEmail",
      "backupApproverEmail",
    ]);
  });

  it("does not see an empty backup as a change of no backup", () => {
    const opened = openingCopy({ ...row(), backupApproverEmail: null });
    expect(departmentChanges(opened, { ...draftOf(opened), backupApproverEmail: "  " })).toEqual(
      [],
    );
  });
});

describe("AC37.1: the change and `expected` come from the same opening copy", () => {
  it("keeps the copy when the list row changes afterwards", () => {
    const listed = row();
    const opened = openingCopy(listed);
    const typed = { ...draftOf(opened), approverEmail: "Yeni@Ornek.com.tr" };
    listed.approverEmail = "someone.else@ornek.com.tr";
    listed.backupApproverEmail = null;

    expect(departmentChanges(opened, typed)).toEqual(["approverEmail"]);
    expect(updateBody(opened, typed)).toEqual({
      name: "Tesis ve İdari İşler",
      approverEmail: "yeni@ornek.com.tr",
      backupApproverEmail: BACKUP,
      expected: { name: "Tesis ve İdari İşler", approverEmail: LEAD, backupApproverEmail: BACKUP },
    });
  });
});

describe("AC37.5 and the field errors", () => {
  const empty = { name: "", approverEmail: "", backupApproverEmail: "" };

  it("asks for a name and an address; the backup may stay empty", () => {
    expect(fieldErrors({ ...empty, name: "   " })).toEqual({
      name: "nameRequired",
      approverEmail: "emailRequired",
    });
  });

  it("says an address is not valid", () => {
    const typed = { name: "A", approverEmail: "a@b", backupApproverEmail: "c" };
    expect(fieldErrors(typed)).toEqual({
      approverEmail: "emailInvalid",
      backupApproverEmail: "emailInvalid",
    });
  });

  it("puts the same address twice under the backup", () => {
    const typed = { name: "A", approverEmail: LEAD, backupApproverEmail: LEAD.toUpperCase() };
    expect(fieldErrors(typed)).toEqual({ backupApproverEmail: "sameAsApprover" });
  });
});

describe("the sentence about links already sent", () => {
  const without = openingCopy({ ...row(), backupApproverEmail: null });
  const withBackup = openingCopy(row());
  const other = "ece.tan@ornek.com.tr";

  it.each([
    ["nothing", withBackup, {}, null],
    ["only the name", withBackup, { name: "Yeni" }, null],
    ["the approver", withBackup, { approverEmail: other }, "moved"],
    ["a replaced backup", withBackup, { backupApproverEmail: other }, "moved"],
    ["a removed backup", withBackup, { backupApproverEmail: "" }, "removed"],
    ["an added backup", without, { backupApproverEmail: other }, "added"],
    [
      "approver and removed backup",
      withBackup,
      { approverEmail: other, backupApproverEmail: "" },
      "approverAndRemoved",
    ],
    [
      "approver and added backup",
      without,
      { approverEmail: other, backupApproverEmail: BACKUP },
      "approverAndAdded",
    ],
  ] as const)("for %s", (_, opened, change, note) => {
    expect(noteOf(opened, { ...draftOf(opened), ...change })).toBe(note);
  });
});

describe("rows keep their places until the page is reloaded", () => {
  it("keeps a renamed row where it is and puts a new one where the list has it", () => {
    expect(keepPlaces([], ["a", "b", "c"])).toEqual(["a", "b", "c"]);
    expect(keepPlaces(["a", "b", "c"], ["c", "a", "b"])).toEqual(["a", "b", "c"]);
    expect(keepPlaces(["a", "c"], ["a", "b", "c"])).toEqual(["a", "b", "c"]);
    expect(keepPlaces(["a", "c"], ["z", "a", "c"])).toEqual(["z", "a", "c"]);
    expect(keepPlaces(["a", "b", "c"], ["a", "c"])).toEqual(["a", "c"]);
  });
});
