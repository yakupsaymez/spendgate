import "./tokens.css";
import "./base.css";
import "./ui/ui.css";
import "./screens/screens.css";
import "./ui/savak.css";
import "./screens/login/login.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { LangProvider } from "./i18n/provider";
import { approvalTokenFromPath, navigate, useUrlState } from "./route";
import { Admin } from "./screens/admin/admin";
import { ApprovalScreen } from "./screens/approver/approval-page";
import { Budget } from "./screens/budget/budget";
import { Desk } from "./screens/desk/desk";
import { currentScreen, PlainFrame } from "./screens/frame";
import { LoginScreen, OpeningScreen } from "./screens/login/login";
import { createQueryClient, useMe } from "./session";

/** DESIGN §6.1: OPERATOR → Desk; FINANCE → Budget, or Admin under `?view=admin` (§8.8). */
function App() {
  const me = useMe();
  const [url] = useUrlState();
  const view = url.get("view");
  const role = me.data?.role ?? null;
  // A view the role does not have (OPERATOR on ?view=admin) is dropped from the URL.
  useEffect(() => {
    if (role !== null && view !== null && currentScreen(role, view) !== "admin")
      navigate("/", true);
  }, [role, view]);
  // No answer yet is not "signed out": a cut network must not look like a login form (AC25.7).
  if (me.data === undefined) return <OpeningScreen />;
  if (me.data === null) return <LoginScreen />;
  const screen = currentScreen(me.data.role, view);
  return screen === "admin" ? <Admin /> : screen === "budget" ? <Budget /> : <Desk />;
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
          <PlainFrame>
            <ApprovalScreen token={approvalToken} />
          </PlainFrame>
        ) : (
          <App />
        )}
      </LangProvider>
    </QueryClientProvider>
  </StrictMode>,
);
