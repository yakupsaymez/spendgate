import type { AUDIT_EVENTS } from "../../contracts/documents";

export type { DocumentStatus, QuarantineReason } from "../../contracts/documents";
export type AuditEvent = (typeof AUDIT_EVENTS)[number];
