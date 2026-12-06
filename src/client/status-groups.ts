import type { DocumentStatus } from "./i18n/contract-types";

/** "Where is the sheet?" — the stub filter groups, derived from who holds the document. */
export const STATUS_GROUPS = ["all", "desk", "transit", "ledger", "closed"] as const;
export type StatusGroup = (typeof STATUS_GROUPS)[number];

const GROUP_OF: Record<DocumentStatus, Exclude<StatusGroup, "all">> = {
  UPLOADED: "desk",
  EXTRACTED: "desk",
  QUARANTINED: "desk",
  EXPIRED: "desk",
  RESERVED: "transit",
  POSTED: "ledger",
  REVERSED: "ledger",
  REJECTED: "closed",
  DISCARDED: "closed",
};

export const inGroup = (status: DocumentStatus, group: StatusGroup) =>
  group === "all" || GROUP_OF[status] === group;
