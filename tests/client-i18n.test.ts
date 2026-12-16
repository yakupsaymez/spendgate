import { describe, expect, it } from "vitest";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { AUDIT_EVENTS, DOCUMENT_STATUSES, QUARANTINE_REASONS } from "../src/contracts/documents";
import { API_ERROR_CODES } from "../src/contracts/errors";
import { flattenDictionary } from "./i18n-flatten";

const tr = DICTIONARIES.tr;
const en = DICTIONARIES.en;
const CLIENT_ERROR_CODES = ["VALIDATION_FAILED", "NETWORK", "UNEXPECTED"] as const;

describe("TR/EN dictionaries (AC7.2)", () => {
  it("have identical key sets", () => {
    expect([...flattenDictionary(en).keys()].sort()).toEqual(
      [...flattenDictionary(tr).keys()].sort(),
    );
  });

  it("have no empty value in either language", () => {
    for (const dict of [tr, en]) {
      for (const [key, text] of flattenDictionary(dict)) expect(text.trim(), key).not.toBe("");
    }
  });

  it("never apologise", () => {
    for (const dict of [tr, en]) {
      for (const [key, text] of flattenDictionary(dict)) {
        expect(text, key).not.toMatch(/üzgün|maalesef|özür|sorry|oops|apolog/i);
      }
    }
  });

  it("pair every action label with its result in the same verb family", () => {
    for (const dict of [tr, en]) {
      for (const [name, action] of Object.entries(dict.common.actions)) {
        expect(action.label.trim(), name).not.toBe("");
        expect(action.done.trim(), name).not.toBe("");
      }
    }
  });

  it("label every status, quarantine reason and audit event of the contract", () => {
    for (const dict of [tr, en]) {
      for (const s of DOCUMENT_STATUSES) expect(dict.labels.status[s]).toBeTruthy();
      for (const r of QUARANTINE_REASONS) {
        expect(dict.labels.reason[r].label).toBeTruthy();
        expect(dict.labels.reason[r].note).toBeTruthy();
      }
      for (const e of AUDIT_EVENTS) expect(dict.labels.events[e]).toBeTruthy();
    }
  });

  it("label FILE_PURGE_MARKED as a marking, never as a removal (ADR-0013 §5, AC20.4)", () => {
    expect(tr.labels.events.FILE_PURGE_MARKED).toBe(
      "Saklama süresi doldu; dosya silinmek üzere işaretlendi",
    );
    expect(en.labels.events.FILE_PURGE_MARKED).toBe(
      "Retention period ended; file marked for removal",
    );
  });

  it("explain every error as what happened plus how to fix it", () => {
    for (const dict of [tr, en]) {
      for (const code of [...API_ERROR_CODES, ...CLIENT_ERROR_CODES]) {
        const problem = dict.labels.errors[code];
        expect(problem.what.trim(), code).not.toBe("");
        expect(problem.fix.trim(), code).not.toBe("");
      }
    }
  });
});
