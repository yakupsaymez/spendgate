import { hc, type InferResponseType } from "hono/client";
import type { AppType } from "../server/app";

/** The single typed RPC client; raw fetch is forbidden in the client (ADR-0001). */
export const api = hc<AppType>("/");

export type DocumentDetail = InferResponseType<(typeof api.documents)[":id"]["$get"], 200>;
export type EnvelopeRow = InferResponseType<typeof api.envelopes.$get, 200>[number];
export type ApprovalView = InferResponseType<(typeof api.approvals)[":token"]["$get"], 200>;
export type Role = InferResponseType<typeof api.auth.me.$get, 200>["role"];
export type AdminUser = InferResponseType<typeof api.admin.users.$get, 200>[number];
export type AdminDepartment = InferResponseType<typeof api.admin.departments.$get, 200>[number];
