import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApproverRole } from "../../contracts/budget";
import type { DocumentFields } from "../../contracts/documents";
import { api, type DocumentDetail } from "../api";
import { ApiError, call, failure } from "../api-error";

const DESK_KEY = ["desk"] as const;

/**
 * AC9.5: the stored file's same-origin URL, typed from the route (no request is made here).
 * Staff rely on their session cookie; the approver's page passes its link token.
 */
export function fileHref(id: string, approval?: string): string {
  const path = api.documents[":id"].file.$path({ param: { id } });
  return approval === undefined ? path : `${path}?approval=${encodeURIComponent(approval)}`;
}
export const detailKey = (id: string) => ["documents", id] as const;

export function useDepartments({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    enabled,
    queryKey: ["departments"],
    queryFn: async () => {
      const res = await call(() => api.departments.$get());
      if (!res.ok) throw await failure(res);
      return res.json();
    },
    staleTime: 60_000,
  });
}

/**
 * Without a connection a refresh must fail, not wait, so the screen can say how old it is; and it
 * must run again when the connection is back, which "always" alone would switch off.
 */
const SAYS_OFFLINE = { networkMode: "always", refetchOnReconnect: true } as const;

/** The desk read model (rows, gate verdict, budget pre-check); see `src/server/desk-store.ts`. */
export function useDesk() {
  return useQuery({
    ...SAYS_OFFLINE,
    queryKey: DESK_KEY,
    queryFn: async () => {
      const res = await call(() => api.desk.$get());
      if (!res.ok) throw await failure(res);
      return res.json();
    },
  });
}

export function useDocument(id: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    ...SAYS_OFFLINE,
    enabled,
    queryKey: detailKey(id),
    queryFn: async () => {
      const res = await call(() => api.documents[":id"].$get({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      return (await res.json()) as DocumentDetail;
    },
  });
}

/**
 * Slice 29: what moves money or sends mail is never queued. Without a connection it fails at once;
 * the library's default would hold it and send it by itself when the connection returns.
 */
const NEVER_QUEUED = { networkMode: "always" } as const;

/** Every document mutation answers with the fresh detail: write it, then refresh the desk. */
function useDocumentMutation<V>(
  request: (vars: V) => Promise<DocumentDetail>,
  options: { networkMode?: "always"; onError?: () => void } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: request,
    onSuccess: (doc) => {
      qc.setQueryData(detailKey(doc.id), doc);
      void qc.invalidateQueries({ queryKey: DESK_KEY });
    },
  });
}

export function useUpload() {
  return useDocumentMutation(async (form: { departmentId: string; file: File }) => {
    const res = await call(() => api.documents.$post({ form }));
    if (res.status !== 201) throw await failure(res);
    return (await res.json()) as DocumentDetail;
  });
}

export function useCorrect(id: string) {
  return useDocumentMutation(async (fields: DocumentFields) => {
    const res = await call(() =>
      api.documents[":id"].correct.$post({ param: { id }, json: fields }),
    );
    if (res.status !== 200) throw await failure(res);
    return (await res.json()) as DocumentDetail;
  });
}

export function useDiscard(id: string) {
  const qc = useQueryClient();
  return useDocumentMutation(
    async () => {
      const res = await call(() => api.documents[":id"].discard.$post({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      return (await res.json()) as DocumentDetail;
    },
    // Refused or unanswered, the document may not be what the list shows.
    { ...NEVER_QUEUED, onError: () => void qc.invalidateQueries({ queryKey: DESK_KEY }) },
  );
}

/**
 * A2: the raw approval link exists only in this response. `gcTime: 0` keeps it out of the
 * mutation cache; the caller moves it into component state and resets the mutation.
 */
export function useSubmit(id: string) {
  const qc = useQueryClient();
  return useMutation({
    ...NEVER_QUEUED,
    gcTime: 0,
    mutationFn: async () => {
      const res = await call(() => api.documents[":id"].submit.$post({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      const body = await res.json();
      if (!("approvalLink" in body)) throw new ApiError(res.status, "UNEXPECTED");
      return body;
    },
    onSuccess: ({ document }) => {
      qc.setQueryData(detailKey(id), document);
      void qc.invalidateQueries({ queryKey: DESK_KEY });
      void qc.invalidateQueries({ queryKey: ["envelopes"] });
    },
    // 409 under the lock (precheck was only a preview): the desk must show the new balance.
    onError: () => void qc.invalidateQueries({ queryKey: DESK_KEY }),
  });
}

/**
 * ADR-0011 (AC18.2, AC18.3): renews one recipient's link. Same rule as `useSubmit`: the new raw
 * link lives only in this response, so the caller moves it into state and resets the mutation.
 */
export function useResend(id: string) {
  const qc = useQueryClient();
  return useMutation({
    ...NEVER_QUEUED,
    gcTime: 0,
    mutationFn: async (role: ApproverRole) => {
      const res = await call(() =>
        api.documents[":id"].resend.$post({ param: { id }, json: { role } }),
      );
      if (res.status !== 200) throw await failure(res);
      const body = await res.json();
      if (!("link" in body)) throw new ApiError(res.status, "UNEXPECTED");
      return body;
    },
    onSuccess: ({ document }) => {
      qc.setQueryData(detailKey(id), document);
      void qc.invalidateQueries({ queryKey: DESK_KEY });
    },
    // A 409 may have expired the reservation (ADR-0011 §2): refresh what the desk shows.
    onError: () => {
      void qc.invalidateQueries({ queryKey: DESK_KEY });
      void qc.invalidateQueries({ queryKey: detailKey(id) });
    },
  });
}
