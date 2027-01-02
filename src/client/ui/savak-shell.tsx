import "./savak-shell.css";
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { LANGS } from "../i18n/lang";
import { useI18n } from "../i18n/provider";

export type SvLink = { href: string; label: string; current: boolean };
type Account = { email: string; role: string; leaving: boolean; onSignOut: () => void };

/** The account menu: who is signed in, the language and "Çıkış yap". */
function AccountMenu({ account, busy }: { account: Account; busy: boolean }) {
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  // Heard before the page's own keys: Escape closes the menu and nothing under it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    // A press or the focus going anywhere else; some browsers give a pressed button no focus.
    const onAway = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onAway, true);
    window.addEventListener("focusin", onAway);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onAway, true);
      window.removeEventListener("focusin", onAway);
    };
  }, [open]);

  return (
    <div className="sv-account" ref={box}>
      <button type="button" ref={button} aria-expanded={open} onClick={() => setOpen(!open)}>
        {account.role}
      </button>
      {open && (
        <fieldset className="sv-menu" aria-label={t.common.account.label}>
          <p>{account.email}</p>
          <p className="sv-soft">{t.common.account.role(account.role)}</p>
          {LANGS.map((l) => (
            <button
              key={l}
              type="button"
              lang={l}
              aria-pressed={lang === l}
              onClick={() => {
                setLang(l);
                close();
              }}
            >
              {t.common.lang[l]}
            </button>
          ))}
          <button
            type="button"
            disabled={busy || account.leaving}
            onClick={() => {
              close();
              account.onSignOut();
            }}
          >
            {t.common.actions.logout.label}
          </button>
        </fieldset>
      )}
    </div>
  );
}

/**
 * A signed-in Savak page: the strip with the pages, "Ara" and the account menu, over the ground
 * (docs/DESIGN.md §8.1). While `busy`, the strip leads nowhere.
 */
export function SvShell({
  links,
  findKey,
  account,
  busy,
  onGo,
  onFind,
  children,
}: {
  links: SvLink[];
  /** How the search's shortcut reads on this machine. */
  findKey: string;
  account: Account;
  busy: boolean;
  onGo: (href: string) => void;
  onFind: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  // A plain left click switches pages without a reload; modified clicks stay with the browser.
  const go = (e: MouseEvent, link: SvLink) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!link.current && !busy) onGo(link.href);
  };
  return (
    <div className="sv-page">
      <a className="sv-skip" href="#main">
        {t.common.skipToContent}
      </a>
      <header className="sv-strip sv-shell">
        <span className="sv-logo">{t.common.appName}</span>
        <nav aria-label={t.common.screens.label}>
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              aria-current={link.current ? "page" : undefined}
              aria-disabled={busy || undefined}
              onClick={(e) => go(e, link)}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <button type="button" className="sv-shell-find" aria-disabled={busy} onClick={onFind}>
          <span>{t.common.search}</span> <kbd>{findKey}</kbd>
        </button>
        <AccountMenu account={account} busy={busy} />
      </header>
      <main id="main" tabIndex={-1} className="sv-main">
        {children}
      </main>
    </div>
  );
}
