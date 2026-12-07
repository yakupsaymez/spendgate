import type { MouseEvent, ReactNode } from "react";
import type { Role } from "../api";
import { useI18n } from "../i18n/provider";
import { navigate, useUrlState } from "../route";
import { useLogout, useMe } from "../session";
import { Brand } from "../ui/brand";
import { Button, Kbd } from "../ui/controls";
import { LangSwitch } from "../ui/lang-switch";

const MOD = typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl";
export const modKey = (k: string) => `${MOD} ${k}`;

type Screen = { key: "desk" | "budget" | "admin"; href: string };
/** OPERATOR works the Desk; FINANCE the Budget and the Admin screen (DESIGN §6.1, §8.8). */
const SCREENS: Record<Role, Screen[]> = {
  OPERATOR: [{ key: "desk", href: "/" }],
  FINANCE: [
    { key: "budget", href: "/" },
    { key: "admin", href: "/?view=admin" },
  ],
};

/** The screen the URL shows: `?view=admin` for FINANCE, the role's first screen otherwise. */
export const currentScreen = (role: Role, view: string | null): Screen["key"] =>
  role === "FINANCE" && view === "admin" ? "admin" : (SCREENS[role][0]?.key ?? "desk");

/** A plain left click switches screens without a reload; modified clicks stay with the browser. */
function onScreenClick(e: MouseEvent<HTMLAnchorElement>, href: string) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(href);
}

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
  const [url] = useUrlState();
  const role = me?.role ?? "OPERATOR";
  const screen = currentScreen(role, url.get("view"));
  return (
    <>
      <a className="skip" href="#main">
        {t.common.skipToContent}
      </a>
      <header id="top">
        <Brand />
        <nav aria-label={t.common.screens.label}>
          {SCREENS[role].map((s) => (
            <a
              key={s.key}
              href={s.href}
              aria-current={s.key === screen ? "page" : undefined}
              onClick={(e) => onScreenClick(e, s.href)}
            >
              {t.common.screens[s.key]}
            </a>
          ))}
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
