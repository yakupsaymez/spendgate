import { QueryClient, QueryClientProvider, useMutation, useQuery } from "@tanstack/react-query";
import { hc } from "hono/client";
import { type FormEvent, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import type { AppType } from "../server/app";
import { ApprovalPage } from "./approval-page";
import { EnvelopePanel } from "./budget";
import { DocumentsPage } from "./documents";

const api = hc<AppType>("/");
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const ME_KEY = ["auth", "me"] as const;

function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async () => {
      const res = await api.auth.me.$get();
      if (res.ok) return res.json();
      // 401 comes from requireSession middleware, which hc does not include in the route type.
      if ((res.status as number) === 401) return null;
      throw new Error(`GET /auth/me failed: ${res.status}`);
    },
  });
}

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useMutation({
    mutationFn: async () => {
      const res = await api.auth.login.$post({ json: { email, password } });
      if (!res.ok) throw new Error("Geçersiz e-posta veya şifre");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ME_KEY }),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate();
  };

  return (
    <form onSubmit={onSubmit}>
      <h1>SpendGate</h1>
      <label>
        E-posta
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <label>
        Şifre
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </label>
      <button type="submit" disabled={login.isPending}>
        Giriş yap
      </button>
      {login.isError && <p role="alert">{login.error.message}</p>}
    </form>
  );
}

function App() {
  const me = useMe();
  const logout = useMutation({
    mutationFn: () => api.auth.logout.$post(),
    onSuccess: () => queryClient.setQueryData(ME_KEY, null),
  });

  if (me.isPending) return <p>Yükleniyor…</p>;
  if (!me.data) return <LoginForm />;
  return (
    <main>
      <p>
        {me.data.email} ({me.data.role})
      </p>
      <button type="button" onClick={() => logout.mutate()} disabled={logout.isPending}>
        Çıkış yap
      </button>
      {me.data.role === "FINANCE" && <EnvelopePanel />}
      <DocumentsPage role={me.data.role} />
    </main>
  );
}

// The approval link opens without a session: the token is the APPROVER's only credential (A1).
const approvalToken = /^\/approve\/([A-Za-z0-9_-]+)$/.exec(window.location.pathname)?.[1];

const root = document.getElementById("root");
if (!root) throw new Error("#root missing");
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {approvalToken ? <ApprovalPage token={approvalToken} /> : <App />}
    </QueryClientProvider>
  </StrictMode>,
);
