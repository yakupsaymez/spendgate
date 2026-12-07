import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { DICTIONARIES, type Dictionary } from "./dictionary";
import { DEFAULT_LANG, isLang, type Lang } from "./lang";

const STORAGE_KEY = "sg.lang";

function readStoredLang(): Lang {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isLang(stored) ? stored : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

type I18n = { lang: Lang; t: Dictionary; setLang: (lang: Lang) => void };
const I18nContext = createContext<I18n | null>(null);

/** One language for every screen, the APPROVER page included; survives F5 via localStorage. */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readStoredLang);
  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage may be blocked (private mode); the choice then lasts for this page only.
    }
  }, []);
  useEffect(() => {
    // Screen readers, hyphenation and CSS case mapping (Turkish i/İ) follow <html lang>.
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <I18nContext.Provider value={{ lang, t: DICTIONARIES[lang], setLang }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n outside LangProvider");
  return ctx;
}
