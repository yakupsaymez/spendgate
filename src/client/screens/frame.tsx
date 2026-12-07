import type { ReactNode } from "react";
import type { Role } from "../api";
import { useI18n } from "../i18n/provider";
import { useLogout, useMe } from "../session";
import { Brand } from "../ui/brand";
import { Button, Kbd } from "../ui/controls";
import { LangSwitch } from "../ui/lang-switch";

const MOD = typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl";
export const modKey = (k: string) => `${MOD} ${k}`;

/** One screen per role: OPERATOR works the Desk, FINANCE the Budget (DESIGN §4.1). */
const SCREEN: Record<Role, "desk" | "budget"> = { OPERATOR: "desk", FINANCE: "budget" };

/** Top bar for signed-in screens: brand, the role's screen, search, who, language, help. */
export function Frame({
  onFind,
  onHelp,
  children,
}: {
  onFind: () => void;
  onHelp: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const me = useMe().data;
  const logout = useLogout();
  const screen = me ? SCREEN[me.role] : "desk";
  return (
    <>
      <a className="skip" href="#main">
        {t.common.skipToContent}
      </a>
      <header id="top">
        <Brand />
        <nav aria-label={t.common.screens.label}>
          <a href="/" aria-current="page">
            {t.common.screens[screen]}
          </a>
        </nav>
        <button type="button" className="find" onClick={onFind}>
          <span>{t.common.find}</span>
          <Kbd>{modKey("K")}</Kbd>
        </button>
        {me && (
          <span className="who">{t.common.auth.identity(me.email, t.common.roles[me.role])}</span>
        )}
        <LangSwitch />
        <Button small kbd="?" onClick={onHelp} aria-label={t.common.shortcuts} />
        <Button small onClick={() => logout.mutate()} disabled={logout.isPending}>
          {t.common.actions.logout.label}
        </Button>
      </header>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
    </>
  );
}

/** Signed-out pages and the APPROVER: brand and language only. */
export function PlainFrame({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <a className="skip" href="#main">
        {t.common.skipToContent}
      </a>
      <header id="top">
        <Brand />
        <span className="top-gap" />
        <LangSwitch />
      </header>
      <main id="main" tabIndex={-1} className="plain">
        {children}
      </main>
    </>
  );
}
