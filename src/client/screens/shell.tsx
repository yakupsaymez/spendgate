import type { ReactNode } from "react";
import { useI18n } from "../i18n/provider";
import { LangSwitch } from "../ui/lang-switch";
import { Cluster } from "../ui/layout";

/** Top bar shared by every screen: product name, who is signed in, language, sign-out. */
export function Shell({ identity, children }: { identity?: ReactNode; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <a className="skip-link" href="#main">
        {t.common.skipToContent}
      </a>
      <header className="topbar">
        <Cluster gap={4} className="topbar-row">
          <p className="brand">{t.common.appName}</p>
          <Cluster gap={4} className="topbar-tools">
            {identity}
            <LangSwitch />
          </Cluster>
        </Cluster>
      </header>
      <main id="main" className="page">
        {children}
      </main>
    </>
  );
}
