import type { AUDIT_EVENTS } from "../../contracts/documents";

export type { CheckKind, PrecheckKind } from "../../contracts/desk";
export type { DocumentStatus, QuarantineReason } from "../../contracts/documents";
export type AuditEvent = (typeof AUDIT_EVENTS)[number];
