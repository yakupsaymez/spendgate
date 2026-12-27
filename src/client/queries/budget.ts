import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LedgerFilter } from "../../contracts/budget";
import { type ApprovalView, api, type DocumentDetail } from "../api";
import { ApiError, call, failure } from "../api-error";

const ENVELOPES_KEY = ["envelopes"] as const;
const LEDGER_KEY = ["ledger"] as const;

export function useEnvelopes() {
  return useQuery({
    queryKey: ENVELOPES_KEY,
    queryFn: async () => {
      const res = await call(() => api.envelopes.$get());
      if (!res.ok) throw await failure(res);
      return res.json();
    },
  });
}

/** FINANCE: posted documents and reversals per envelope (`GET /budget/ledger`). */
export function useLedger() {
  return useQuery({
    queryKey: LEDGER_KEY,
    queryFn: async () => {
      const res = await call(() => api.budget.ledger.$get());
      if (!res.ok) throw await failure(res);
      return res.json();
    },
  });
}

type LedgerQuery = LedgerFilter & { page: string; pageSize: string };

/** AC10.5: one page of the filtered ledger with the filter's count and kuruş total. */
export function useLedgerPage(query: LedgerQuery) {
  return useQuery({
    queryKey: [...LEDGER_KEY, "entries", query],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await call(() => api.budget.entries.$get({ query }));
      if (res.status !== 200) throw await failure(res);
      const body = await res.json();
      if (!("rows" in body)) throw await failure(res);
      return body;
    },
  });
}

/** AC10.5: the CSV is a same-origin link for the whole filter (no request is made here). */
export function ledgerCsvHref(filter: LedgerFilter): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filter)) if (v) params.set(k, v);
  const path = api.budget["entries.csv"].$path();
  return params.size > 0 ? `${path}?${params}` : path;
}

export function useSaveLimit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (json: { departmentId: string; period: string; limitMinor: number }) => {
      const res = await call(() => api.envelopes.$put({ json }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: (rows) => qc.setQueryData(ENVELOPES_KEY, rows),
  });
}

/** AC10.3: closing a period returns the refreshed envelope list. */
export function useClosePeriod(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await call(() => api.envelopes[":id"].close.$post({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: (rows) => qc.setQueryData(ENVELOPES_KEY, rows),
  });
}

/** Row 17: the document, the list and the refunded envelope (E2) all change. */
export function useReverse(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (reason: string) => {
      const res = await call(() =>
        api.documents[":id"].reverse.$post({ param: { id }, json: { reason } }),
      );
      if (res.status !== 200) throw await failure(res);
      return (await res.json()) as DocumentDetail;
    },
    onSuccess: (doc) => {
      qc.setQueryData(["documents", id], doc);
      void qc.invalidateQueries({ queryKey: ENVELOPES_KEY });
      void qc.invalidateQueries({ queryKey: LEDGER_KEY });
    },
  });
}

/**
 * Q2 view; 410/404 arrive as ApiError codes so the page can explain them. It is asked once: after
 * the decision the link is dead, and asking again on a window or network return would put that
 * answer in place of the receipt. Without a network it fails at once instead of waiting (K4).
 */
export function useApproval(token: string) {
  return useQuery({
    queryKey: ["approval", token],
    networkMode: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const res = await call(() => api.approvals[":token"].$get({ param: { token } }));
      if (res.status === 200) return (await res.json()) as ApprovalView;
      if (res.status === 400) throw new ApiError(400, "NOT_FOUND");
      throw await failure(res);
    },
  });
}

export type Decision = "approve" | "reject";

/** The decision with the server's own time; a cut network is an error, never a queued decision. */
export function useDecide(token: string) {
  return useMutation({
    networkMode: "always",
    mutationFn: async (decision: Decision) => {
      const res = await call(() => api.approvals[":token"][decision].$post({ param: { token } }));
      if (res.status !== 200) throw await failure(res);
      const { decidedAt } = await res.json();
      return { decision, decidedAt };
    },
  });
}
