import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Role } from "../../contracts/auth";
import { api } from "../api";
import { call, failure } from "../api-error";
import { signOutLocally } from "../session";

const USERS_KEY = ["admin", "users"] as const;
const DEPARTMENTS_KEY = ["admin", "departments"] as const;
type DepartmentInput = { name: string; approverEmail: string; backupApproverEmail: string | null };

export function useAdminUsers() {
  return useQuery({
    queryKey: USERS_KEY,
    queryFn: async () => {
      const res = await call(() => api.admin.users.$get());
      if (!res.ok) throw await failure(res);
      return res.json();
    },
  });
}

export function useAdminDepartments() {
  return useQuery({
    queryKey: DEPARTMENTS_KEY,
    queryFn: async () => {
      const res = await call(() => api.admin.departments.$get());
      if (!res.ok) throw await failure(res);
      return res.json();
    },
  });
}

/** A department change shows up in every selector and read model that names departments. */
const refreshDepartments = (qc: QueryClient) => {
  for (const key of [DEPARTMENTS_KEY, ["departments"], ["envelopes"], ["desk"]]) {
    void qc.invalidateQueries({ queryKey: key });
  }
};

export function useCreateDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (json: DepartmentInput) => {
      const res = await call(() => api.admin.departments.$post({ json }));
      if (res.status !== 201) throw await failure(res);
      return res.json();
    },
    onSuccess: () => refreshDepartments(qc),
  });
}

export function useUpdateDepartment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (json: DepartmentInput) => {
      const res = await call(() => api.admin.departments[":id"].$put({ param: { id }, json }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: () => refreshDepartments(qc),
  });
}

export function useArchiveDepartment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await call(() => api.admin.departments[":id"].archive.$post({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: () => refreshDepartments(qc),
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (json: { email: string; role: Role; password: string }) => {
      const res = await call(() => api.admin.users.$post({ json }));
      if (res.status !== 201) throw await failure(res);
      return res.json();
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: USERS_KEY }),
  });
}

/** An admin action that ended the caller's own session signs the browser out at once. */
const afterAccountChange = (qc: QueryClient, ended: boolean, passwordChanged: boolean) => {
  if (ended) signOutLocally(qc, passwordChanged);
  else void qc.invalidateQueries({ queryKey: USERS_KEY });
};

export function useResetPassword(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (password: string) => {
      const res = await call(() =>
        api.admin.users[":id"].password.$post({ param: { id }, json: { password } }),
      );
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: (body) => afterAccountChange(qc, body.endedOwnSession, true),
  });
}

export function useDisableUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await call(() => api.admin.users[":id"].disable.$post({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: (body) => afterAccountChange(qc, body.endedOwnSession, false),
  });
}
