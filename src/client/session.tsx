import {
  MutationCache,
  QueryCache,
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./api";
import { ApiError, call, failure } from "./api-error";
import { navigate } from "./route";

const ME_KEY = ["auth", "me"] as const;
const EXPIRED_KEY = ["auth", "expired"] as const;
const PASSWORD_CHANGED_KEY = ["auth", "passwordChanged"] as const;

/**
 * Ends the session in the browser: the live ME query first, so every observer (App, Frame) sees
 * the sign-out, then everything of the previous user; the URL drops back to the root screen.
 * Used by logout and when an admin action ended the caller's own session (AC8.2, AC8.5).
 */
export function signOutLocally(qc: QueryClient, passwordChanged = false): void {
  qc.setQueryData(PASSWORD_CHANGED_KEY, passwordChanged);
  qc.setQueryData(ME_KEY, null);
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
  navigate("/", true);
}

/** The caller's own password was just changed: the login form says why the session ended. */
export function usePasswordChanged(): boolean {
  return (
    useQuery({ queryKey: PASSWORD_CHANGED_KEY, queryFn: () => false, staleTime: Infinity }).data ??
    false
  );
}

/**
 * Global session drop: any UNAUTHENTICATED answer (cookie expired, logged out elsewhere) sends
 * the user back to the login form with an explanation. A wrong password is INVALID_CREDENTIALS,
 * and the APPROVER page has no session, so neither triggers it.
 */
export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
    queryCache: new QueryCache({ onError: (err) => onSessionError(err) }),
    mutationCache: new MutationCache({ onError: (err) => onSessionError(err) }),
  });
  const onSessionError = (err: unknown) => {
    if (!(err instanceof ApiError) || err.code !== "UNAUTHENTICATED") return;
    if (client.getQueryData(ME_KEY) === null) return;
    client.setQueryData(EXPIRED_KEY, true);
    client.setQueryData(ME_KEY, null);
  };
  return client;
}

export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async () => {
      const res = await call(() => api.auth.me.$get());
      if (res.ok) return res.json();
      // 401 comes from the requireSession middleware, which hc leaves out of the route type.
      if ((res.status as number) === 401) return null;
      throw await failure(res);
    },
  });
}

export function useSessionExpired(): boolean {
  return (
    useQuery({ queryKey: EXPIRED_KEY, queryFn: () => false, staleTime: Infinity }).data ?? false
  );
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (creds: { email: string; password: string }) => {
      const res = await call(() => api.auth.login.$post({ json: creds }));
      if (!res.ok) throw await failure(res);
      return res.json();
    },
    onSuccess: (me) => {
      qc.setQueryData(EXPIRED_KEY, false);
      qc.setQueryData(PASSWORD_CHANGED_KEY, false);
      qc.setQueryData(ME_KEY, me);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call(() => api.auth.logout.$post()),
    onSettled: () => signOutLocally(qc),
  });
}
