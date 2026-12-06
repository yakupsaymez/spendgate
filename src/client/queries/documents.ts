import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DocumentFields } from "../../contracts/documents";
import { api, type DocumentDetail } from "../api";
import { ApiError, call, failure } from "../api-error";

const LIST_KEY = ["documents"] as const;
const detailKey = (id: string) => ["documents", id] as const;

export function useDepartments() {
  return useQuery({
    queryKey: ["departments"],
    queryFn: async () => {
      const res = await call(() => api.departments.$get());
      if (!res.ok) throw await failure(res);
      return res.json();
    },
    staleTime: 60_000,
  });
}

export function useDocuments() {
  return useQuery({
    queryKey: LIST_KEY,
    queryFn: async () => {
      const res = await call(() => api.documents.$get());
      if (!res.ok) throw await failure(res);
      return res.json();
    },
  });
}

export function useDocument(id: string) {
  return useQuery({
    queryKey: detailKey(id),
    queryFn: async () => {
      const res = await call(() => api.documents[":id"].$get({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      return (await res.json()) as DocumentDetail;
    },
  });
}

/** Every document mutation answers with the fresh detail: write it, then refresh the stub list. */
function useDocumentMutation<V>(request: (vars: V) => Promise<DocumentDetail>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: (doc) => {
      qc.setQueryData(detailKey(doc.id), doc);
      void qc.invalidateQueries({ queryKey: LIST_KEY, exact: true });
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
  return useDocumentMutation(async () => {
    const res = await call(() => api.documents[":id"].discard.$post({ param: { id } }));
    if (res.status !== 200) throw await failure(res);
    return (await res.json()) as DocumentDetail;
  });
}

/**
 * A2: the raw approval link exists only in this response. `gcTime: 0` keeps it out of the
 * mutation cache; the caller moves it into component state and resets the mutation.
 */
export function useSubmit(id: string) {
  const qc = useQueryClient();
  return useMutation({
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
      void qc.invalidateQueries({ queryKey: LIST_KEY, exact: true });
      void qc.invalidateQueries({ queryKey: ["envelopes"] });
    },
  });
}
