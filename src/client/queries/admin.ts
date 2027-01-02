import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdminEvent, AdminSubjectKind } from "../../contracts/admin";
import type { Role } from "../../contracts/auth";
import { type AdminDepartment, type AdminUser, api } from "../api";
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
    networkMode: "always",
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
    networkMode: "always",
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

/** The refusals that mean someone else got there first; the row is asked for again. */
const MOVED = ["DEPARTMENT_CHANGED", "DEPARTMENT_ARCHIVED", "DEPARTMENT_ACTIVE"];
const refreshIfMoved = (qc: QueryClient) => (error: unknown) => {
  if (MOVED.includes(errorCodeOf(error))) refreshDepartments(qc);
};

/**
 * The row on screen takes what the server answered, so the next form opens with it even before the
 * list arrives again (AC37.1).
 */
const putDepartment = (qc: QueryClient) => (saved: AdminDepartment) => {
  qc.setQueryData<AdminDepartment[]>(DEPARTMENTS_KEY, (rows) =>
    rows?.map((row) => (row.id === saved.id ? saved : row)),
  );
  refreshDepartments(qc);
};

/** It stays pending until the list holds the new row, which then comes open in its sorted place. */
export function useCreateDepartment() {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (json: DepartmentInput) => {
      const res = await call(() => api.admin.departments.$post({ json }));
      if (res.status !== 201) throw await failure(res);
      return res.json();
    },
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: DEPARTMENTS_KEY });
      // A list that could not be fetched again still gets the row, at its end.
      qc.setQueryData<AdminDepartment[]>(DEPARTMENTS_KEY, (rows) =>
        rows?.some((row) => row.id === saved.id) ? rows : rows && [...rows, saved],
      );
      refreshDepartments(qc);
    },
  });
}

/** `expected` is what the form held when it was opened (ADR-0024 §3). */
export function useUpdateDepartment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (json: DepartmentInput & { expected: DepartmentInput }) => {
      const res = await call(() => api.admin.departments[":id"].$put({ param: { id }, json }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: putDepartment(qc),
    onError: refreshIfMoved(qc),
  });
}

export function useArchiveDepartment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const res = await call(() => api.admin.departments[":id"].archive.$post({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: putDepartment(qc),
    onError: refreshIfMoved(qc),
  });
}

/** AC19.5: an archived department takes documents again. */
export function useUnarchiveDepartment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const res = await call(() => api.admin.departments[":id"].unarchive.$post({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: putDepartment(qc),
    onError: refreshIfMoved(qc),
  });
}

/** After a request without an answer: everything the screen shows is asked for again. */
export function useRefreshAdmin() {
  const qc = useQueryClient();
  return () => {
    refreshDepartments(qc);
    void qc.invalidateQueries({ queryKey: USERS_KEY });
  };
}

const refreshUsers = (qc: QueryClient) => {
  for (const key of [USERS_KEY, EVENTS_KEY]) void qc.invalidateQueries({ queryKey: key });
};

/** The refusals about an account that mean someone else got there first. */
const USER_MOVED = ["USER_DISABLED", "USER_ACTIVE", "LAST_FINANCE_ADMIN"];
const refreshIfUserMoved = (qc: QueryClient) => (error: unknown) => {
  if (USER_MOVED.includes(errorCodeOf(error))) refreshUsers(qc);
};

/** The row on screen takes what the server answered, without waiting for the list. */
const putUser = (qc: QueryClient, saved: AdminUser) => {
  qc.setQueryData<AdminUser[]>(USERS_KEY, (rows) =>
    rows?.map((row) => (row.id === saved.id ? saved : row)),
  );
  refreshUsers(qc);
};

/** It stays pending until the list holds the new row, which then comes open in its sorted place. */
export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (json: { email: string; role: Role; password: string }) => {
      const res = await call(() => api.admin.users.$post({ json }));
      if (res.status !== 201) throw await failure(res);
      return res.json();
    },
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: USERS_KEY });
      // A list that could not be fetched again still gets the row, at its end.
      qc.setQueryData<AdminUser[]>(USERS_KEY, (rows) =>
        rows?.some((row) => row.id === saved.id) ? rows : rows && [...rows, saved],
      );
      refreshUsers(qc);
    },
  });
}

/** AC19.4: a disabled account comes back only with a new password. */
export function useEnableUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (password: string) => {
      const res = await call(() =>
        api.admin.users[":id"].enable.$post({ param: { id }, json: { password } }),
      );
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: (saved) => putUser(qc, saved),
    onError: refreshIfUserMoved(qc),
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
    networkMode: "always",
    mutationFn: async (password: string) => {
      const res = await call(() =>
        api.admin.users[":id"].password.$post({ param: { id }, json: { password } }),
      );
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: (body) => afterAccountChange(qc, body.endedOwnSession, "passwordChanged"),
    onError: refreshIfUserMoved(qc),
  });
}

export function useDisableUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const res = await call(() => api.admin.users[":id"].disable.$post({ param: { id } }));
      if (res.status !== 200) throw await failure(res);
      return res.json();
    },
    onSuccess: (body) => {
      if (body.endedOwnSession) signOutLocally(qc, "disabled");
      else putUser(qc, body.user);
    },
    onError: refreshIfUserMoved(qc),
  });
}
