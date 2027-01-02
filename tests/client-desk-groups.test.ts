import { describe, expect, it } from "vitest";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import {
  deskGroups,
  duplicateNoteOf,
  firstOpenGroup,
  type GroupKey,
  isUrgent,
  nextJob,
} from "../src/client/screens/desk/desk-groups";
import { type DeskRow, DUPLICATE_KEYS, type RegisteredDocument } from "../src/contracts/desk";
import {
  DOCUMENT_SOURCES,
  DOCUMENT_STATUSES,
  type DocumentStatus,
  QUARANTINE_REASONS,
} from "../src/contracts/documents";
import { BLOCKS, precheck, row, uuid } from "./desk-group-rows";

const held = (
  status: DocumentStatus,
  key: RegisteredDocument["key"] = "D1",
): RegisteredDocument => ({ id: uuid(888_888), status, invoiceDate: "2026-11-02", key });

const duplicate = (
  source: DeskRow["source"],
  registeredDocument: RegisteredDocument | null,
): DeskRow =>
  row({
    status: "QUARANTINED",
    quarantineReason: "DUPLICATE_CONFLICT",
    source,
    registeredDocument,
  });

const keyOf = (r: DeskRow): GroupKey | undefined => deskGroups([r])[0]?.key;

const failure = { role: "PRIMARY" as const, recipient: "a@x.test", errorClass: "TIMEOUT" as const };

describe("desk groups: which group a document is in", () => {
  it.each([
    ["undelivered", { status: "RESERVED", deliveryFailures: [failure] }],
    ["pending", { status: "RESERVED" }],
    ["expired", { status: "EXPIRED" }],
    ["gatePassed", { status: "EXTRACTED", precheck: precheck("OK") }],
    ["quarantine", { status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" }],
    [
      "uncorrectable",
      { status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH", source: "EINVOICE_XML" },
    ],
    ["uncorrectable", { status: "QUARANTINED", quarantineReason: "PARSE_FAILED" }],
    ["uncorrectable", { status: "QUARANTINED", quarantineReason: null }],
    ["uncorrectable", { status: "QUARANTINED", quarantineReason: "SIGNATURE_INVALID" }],
    ["uncorrectable", { status: "QUARANTINED", quarantineReason: "UNSUPPORTED_CONTENT" }],
    ["unsubmittable", { status: "UPLOADED" }],
    ["posted", { status: "POSTED" }],
    ["reversed", { status: "REVERSED" }],
    ["rejected", { status: "REJECTED" }],
    ["discarded", { status: "DISCARDED" }],
  ] as const)("%s: %o", (key, overrides) => {
    expect(keyOf(row(overrides as Partial<DeskRow>))).toBe(key);
  });

  it("puts a duplicate without a found recorded document in Quarantine (PDF) or Cannot be corrected (e-Fatura)", () => {
    expect(keyOf(duplicate("LLM", null))).toBe("quarantine");
    expect(keyOf(duplicate("EINVOICE_XML", null))).toBe("uncorrectable");
  });

  it("keeps only a PDF duplicate of a live tax id + invoice number record fixable", () => {
    for (const status of ["EXTRACTED", "RESERVED", "EXPIRED", "POSTED"] as const) {
      expect(keyOf(duplicate("LLM", held(status)))).toBe("quarantine");
      expect(keyOf(duplicate("EINVOICE_XML", held(status)))).toBe("uncorrectable");
    }
    for (const status of ["REJECTED", "DISCARDED", "REVERSED"] as const) {
      expect(keyOf(duplicate("LLM", held(status)))).toBe("uncorrectable");
    }
    expect(keyOf(duplicate("LLM", held("POSTED", "FILE")))).toBe("uncorrectable");
    expect(keyOf(duplicate("EINVOICE_XML", held("POSTED", "ETTN")))).toBe("uncorrectable");
  });

  it("never drops or repeats a row, for any status, reason, source, record and block", () => {
    const records: (RegisteredDocument | null)[] = [
      null,
      ...DUPLICATE_KEYS.flatMap((key) =>
        (
          [
            "EXTRACTED",
            "RESERVED",
            "EXPIRED",
            "POSTED",
            "REJECTED",
            "DISCARDED",
            "REVERSED",
          ] as const
        ).map((status) => held(status, key)),
      ),
    ];
    const blocks = [{ precheck: precheck("OK") }, ...BLOCKS.map((b) => b.overrides)];
    const rows: DeskRow[] = [];
    for (const status of DOCUMENT_STATUSES)
      for (const quarantineReason of [null, ...QUARANTINE_REASONS])
        for (const source of DOCUMENT_SOURCES)
          for (const registeredDocument of records)
            for (const block of blocks)
              for (const deliveryFailures of [[], [failure]])
                rows.push(
                  row({
                    status,
                    quarantineReason,
                    source,
                    registeredDocument,
                    deliveryFailures,
                    ...block,
                  }),
                );
    const listed = deskGroups(rows).flatMap((g) => g.rows.map((r) => r.id));
    expect(listed).toHaveLength(rows.length);
    expect(new Set(listed)).toEqual(new Set(rows.map((r) => r.id)));
  });
});

describe("desk groups: what a duplicate says (duplicateNoteOf)", () => {
  const AGAIN = {
    tr: "Bu belgeyi elden çıkarıp dosyayı yeniden yükleyin.",
    en: "Discard this document and upload the file again.",
  };
  const LIVE = {
    D1: {
      tr: "Aynı VKN ve fatura no kayıtlı.",
      en: "The same tax ID and invoice no are on record.",
    },
    ETTN: { tr: "Aynı ETTN kayıtlı.", en: "The same ETTN is on record." },
    FILE: {
      tr: "Aynı dosya kayıtlı bir belgede. Bu belge yalnız elden çıkarılır.",
      en: "The same file belongs to a recorded document. This one can only be discarded.",
    },
  };
  const GONE = {
    REJECTED: { tr: "Kayıtlı belge reddedildi.", en: "The recorded document was rejected." },
    DISCARDED: {
      tr: "Kayıtlı belge elden çıkarıldı.",
      en: "The recorded document was discarded.",
    },
    REVERSED: {
      tr: "Kayıtlı belgenin ters kaydı yapıldı.",
      en: "The recorded document was reversed.",
    },
  };

  it.each(["tr", "en"] as const)("every key and status, and none found (%s)", (lang) => {
    const t = DICTIONARIES[lang];
    for (const key of DUPLICATE_KEYS) {
      for (const status of ["EXTRACTED", "RESERVED", "EXPIRED", "POSTED"] as const) {
        expect(duplicateNoteOf(duplicate("LLM", held(status, key)), t)).toEqual([LIVE[key][lang]]);
      }
      for (const status of ["REJECTED", "DISCARDED", "REVERSED"] as const) {
        expect(duplicateNoteOf(duplicate("LLM", held(status, key)), t)).toEqual([
          GONE[status][lang],
          AGAIN[lang],
        ]);
      }
    }
    const missing = {
      tr: ["Kayıtlı belge bulunamadı.", "Bu belge yalnız elden çıkarılır."],
      en: ["The recorded document could not be found.", "This document can only be discarded."],
    }[lang];
    expect(duplicateNoteOf(duplicate("LLM", null), t)).toEqual(missing.slice(0, 1));
    expect(duplicateNoteOf(duplicate("EINVOICE_XML", null), t)).toEqual(missing);
  });
});

describe("desk groups: order", () => {
  const ids = (rows: readonly DeskRow[]) =>
    deskGroups(rows).flatMap((g) => g.rows.map((r) => r.id));

  it("orders the groups Sizde, Başkasında, Kapandı and leaves empty ones out", () => {
    const rows = [
      row({ status: "DISCARDED" }),
      row({ status: "REJECTED" }),
      row({ status: "REVERSED" }),
      row({ status: "POSTED" }),
      row({ status: "RESERVED" }),
      row({ departmentArchived: true }),
      row(),
      row({ status: "QUARANTINED", quarantineReason: "PARSE_FAILED" }),
      row({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" }),
      row({ status: "EXPIRED" }),
      row({ status: "RESERVED", deliveryFailures: [failure] }),
    ];
    expect(deskGroups(rows).map((g) => g.key)).toEqual([
      "undelivered",
      "expired",
      "quarantine",
      "uncorrectable",
      "gatePassed",
      "unsubmittable",
      "pending",
      "posted",
      "reversed",
      "rejected",
      "discarded",
    ]);
    expect(deskGroups([row()]).map((g) => g.key)).toEqual(["gatePassed"]);
  });

  it.each([[[]], [[failure]]])(
    "puts the nearest deadline first (delivery failures: %o)",
    (deliveryFailures) => {
      const at = (expiresAt: string | null) =>
        row({ status: "RESERVED", deliveryFailures, expiresAt });
      const late = at("2026-12-20T10:00:00.000Z");
      const unknown = at(null);
      const soon = at("2026-12-18T10:00:00.000Z");
      expect(ids([late, unknown, soon])).toEqual([soon.id, late.id, unknown.id]);
    },
  );

  it("puts the newest closing first, an unwritten one last", () => {
    const closed = (closedAt: string | null) =>
      row({
        status: "POSTED",
        closing: { closedAt, decidedAt: null, decidedByRole: null, reversalReason: null },
      });
    const old = closed("2026-12-01T10:00:00.000Z");
    const unknown = closed(null);
    const recent = closed("2026-12-17T10:00:00.000Z");
    expect(ids([old, unknown, recent])).toEqual([recent.id, old.id, unknown.id]);
  });

  it("puts the newest upload first in the other groups", () => {
    const older = row({ createdAt: "2026-12-02T09:00:00.000Z" });
    const newer = row({ createdAt: "2026-12-05T09:00:00.000Z" });
    expect(ids([older, newer])).toEqual([newer.id, older.id]);
  });

  it("opens the first Sizde group that has documents, and none for Onayda alone", () => {
    const groups = deskGroups([row(), row({ status: "EXPIRED" }), row({ status: "RESERVED" })]);
    expect(firstOpenGroup(groups)).toBe("expired");
    expect(firstOpenGroup(deskGroups([row({ status: "RESERVED" })]))).toBeNull();
  });
});

describe("desk groups: urgency", () => {
  const now = new Date("2026-12-17T10:00:00.000Z");
  const pending = (expiresAt: string | null) => row({ status: "RESERVED", expiresAt });

  it("is urgent under 12 hours, not at 12", () => {
    expect(isUrgent(pending("2026-12-17T21:59:59.000Z"), now)).toBe(true);
    expect(isUrgent(pending("2026-12-17T22:00:00.000Z"), now)).toBe(false);
    expect(isUrgent(pending("2026-12-17T09:00:00.000Z"), now)).toBe(true);
    expect(isUrgent(pending(null), now)).toBe(false);
  });
});

describe("desk groups: next job (N)", () => {
  const undelivered = row({ status: "RESERVED", deliveryFailures: [failure] });
  const expired = row({ status: "EXPIRED", precheck: precheck("OK") });
  const blockedExpired = row({ status: "EXPIRED", precheck: precheck("SHORT") });
  const quarantine = row({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" });
  const dead = row({ status: "QUARANTINED", quarantineReason: "PARSE_FAILED" });
  const passed = row({ precheck: precheck("OK") });
  const blocked = row({ departmentArchived: true });
  const pending = row({ status: "RESERVED" });
  const posted = row({ status: "POSTED" });
  const rows = [
    posted,
    pending,
    blocked,
    passed,
    dead,
    quarantine,
    blockedExpired,
    expired,
    undelivered,
  ];

  it("walks Sizde in screen order, skips what cannot be submitted, and wraps", () => {
    const walked: string[] = [];
    let current: string | null = null;
    for (let i = 0; i < 6; i += 1) {
      current = nextJob(rows, current)?.id ?? null;
      walked.push(current ?? "");
    }
    const order = [undelivered, expired, quarantine, dead, passed].map((r) => r.id);
    expect(walked).toEqual([...order, undelivered.id]);
  });

  it("starts from the top when the open document is not a job, and finds none in an idle desk", () => {
    expect(nextJob(rows, posted.id)?.id).toBe(undelivered.id);
    expect(nextJob([pending, posted, blocked], null)).toBeUndefined();
  });
});
