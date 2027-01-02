import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdminEvent, AdminSubjectKind } from "../../contracts/admin";
import type { Role } from "../../contracts/auth";
import { type AdminDepartment, api } from "../api";
import { call, errorCodeOf, failure } from "../api-error";
import { type SessionEnd, signOutLocally } from "../session";

const USERS_KEY = ["admin", "users"] as const;
const DEPARTMENTS_KEY = ["admin", "departments"] as const;
// Every administration action adds a row to the trail (ADR-0012), so each one refreshes it.
const EVENTS_KEY = ["admin", "events"] as const;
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
  for (const key of [DEPARTMENTS_KEY, EVENTS_KEY, ["departments"], ["envelopes"], ["desk"]]) {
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

/** `expected` is what the form held when it was opened (ADR-0024 §3). */
export function useUpdateDepartment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (json: DepartmentInput & { expected: DepartmentInput }) => {
      const res = await call(() => api.admin.departments[":id"].$put({ param: { id }, json }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: (saved) => {
      // The next form must open with what was just saved, before the list arrives again (AC37.1).
      qc.setQueryData<AdminDepartment[]>(DEPARTMENTS_KEY, (rows) =>
        rows?.map((row) => (row.id === id ? saved : row)),
      );
      refreshDepartments(qc);
    },
    onError: (error) => {
      if (errorCodeOf(error) === "DEPARTMENT_CHANGED") refreshDepartments(qc);
    },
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

/** AC19.5: an archived department takes documents again. */
export function useUnarchiveDepartment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await call(() => api.admin.departments[":id"].unarchive.$post({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: () => refreshDepartments(qc),
  });
}

const refreshUsers = (qc: QueryClient) => {
  for (const key of [USERS_KEY, EVENTS_KEY]) void qc.invalidateQueries({ queryKey: key });
};

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (json: { email: string; role: Role; password: string }) => {
      const res = await call(() => api.admin.users.$post({ json }));
      if (res.status !== 201) throw await failure(res);
      return res.json();
    },
    onSuccess: () => refreshUsers(qc),
  });
}

/** AC19.4: a disabled account comes back only with a new password. */
export function useEnableUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (password: string) => {
      const res = await call(() =>
        api.admin.users[":id"].enable.$post({ param: { id }, json: { password } }),
      );
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: () => refreshUsers(qc),
  });
}

/** An admin action that ended the caller's own session signs the browser out at once. */
const afterAccountChange = (qc: QueryClient, ended: boolean, why: SessionEnd) => {
  if (ended) signOutLocally(qc, why);
  else refreshUsers(qc);
};

type EventQuery = {
  page: string;
  pageSize: string;
  event?: AdminEvent;
  subjectKind?: AdminSubjectKind;
};

/**
 * AC19.6: one page of the administration trail, newest first. Offline, the request runs and fails
 * (`networkMode`), so the log can say so; the section keeps the page it had.
 */
export function useAdminEvents(query: EventQuery) {
  return useQuery({
    queryKey: [...EVENTS_KEY, query],
    networkMode: "always",
    queryFn: async () => {
      const res = await call(() => api.admin.events.$get({ query }));
      if (res.status !== 200) throw await failure(res);
      const body = await res.json();
      if (!("rows" in body)) throw await failure(res);
      return body;
    },
  });
}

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
    onSuccess: (body) => afterAccountChange(qc, body.endedOwnSession, "passwordChanged"),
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
    onSuccess: (body) => afterAccountChange(qc, body.endedOwnSession, "disabled"),
  });
}
