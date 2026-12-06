import "./tokens.css";
import "./base.css";
import "./ui/ui.css";
import "./ui/controls.css";
import "./ui/kocan.css";
import "./ui/cells.css";
import "./screens/screens.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { LangProvider, useI18n } from "./i18n/provider";
import { approvalTokenFromPath } from "./route";
import { ApprovalScreen } from "./screens/approval-page";
import { LoginScreen } from "./screens/login";
import { Shell } from "./screens/shell";
import { Workspace } from "./screens/workspace";
import { createQueryClient, useLogout, useMe } from "./session";
import { Button } from "./ui/controls";
import { Loading } from "./ui/notice";

function App() {
  const { t } = useI18n();
  const me = useMe();
  const logout = useLogout();

  if (me.isPending) {
    return (
      <Shell>
        <Loading />
      </Shell>
    );
  }
  if (!me.data) {
    return (
      <Shell>
        <LoginScreen />
      </Shell>
    );
  }
  const identity = (
    <>
      <p className="identity">
        {t.common.auth.identity(me.data.email, t.common.roles[me.data.role])}
      </p>
      <Button variant="text" onClick={() => logout.mutate()} disabled={logout.isPending}>
        {t.common.actions.logout.label}
      </Button>
    </>
  );
  return (
    <Shell identity={identity}>
      <Workspace role={me.data.role} />
    </Shell>
  );
}

// The approval link opens without a session: the token is the APPROVER's only credential (A1).
const approvalToken = approvalTokenFromPath(window.location.pathname);

const root = document.getElementById("root");
if (!root) throw new Error("#root missing");
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={createQueryClient()}>
      <LangProvider>
        {approvalToken ? (
          <Shell>
            <ApprovalScreen token={approvalToken} />
          </Shell>
        ) : (
          <App />
        )}
      </LangProvider>
    </QueryClientProvider>
  </StrictMode>,
);
