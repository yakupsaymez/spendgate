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
const END_KEY = ["auth", "end"] as const;

/** Why the last session ended, when it was not the user's own "sign out" (AC25.10). */
export type SessionEnd = "expired" | "passwordChanged" | "disabled";

const setSessionEnd = (qc: QueryClient, end: SessionEnd | null) => qc.setQueryData(END_KEY, end);

/**
 * Ends the session in the browser: the live ME query first, so every observer (App, Frame) sees
 * the sign-out, then everything of the previous user; the URL drops back to the root screen.
 * Used by logout and when an admin action ended the caller's own session (AC8.2, AC8.5).
 */
export function signOutLocally(qc: QueryClient, end: SessionEnd | null): void {
  setSessionEnd(qc, end);
  qc.setQueryData(ME_KEY, null);
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
  navigate("/", true);
}

/** The login form says why the session ended. */
export function useSessionEnd(): SessionEnd | null {
  const end = useQuery<SessionEnd | null>({
    queryKey: END_KEY,
    queryFn: () => null,
    staleTime: Infinity,
  });
  return end.data ?? null;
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
    setSessionEnd(client, "expired");
    client.setQueryData(ME_KEY, null);
  };
  return client;
}

/**
 * `data` is undefined until the server has answered once, null when nobody is signed in. Offline,
 * the request runs and fails (`networkMode`), so the page can say so instead of waiting.
 */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    networkMode: "always",
    queryFn: async () => {
      const res = await call(() => api.auth.me.$get());
      if (res.ok) return res.json();
      // 401 comes from the requireSession middleware, which hc leaves out of the route type.
      if ((res.status as number) === 401) return null;
      throw await failure(res);
    },
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (creds: { email: string; password: string }) => {
      const res = await call(() => api.auth.login.$post({ json: creds }));
      if (!res.ok) throw await failure(res);
      return res.json();
    },
    onSuccess: (me) => {
      setSessionEnd(qc, null);
      qc.setQueryData(ME_KEY, me);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call(() => api.auth.logout.$post()),
    onSettled: () => signOutLocally(qc, null),
  });
}
