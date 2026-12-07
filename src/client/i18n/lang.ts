export const LANGS = ["tr", "en"] as const;
export type Lang = (typeof LANGS)[number];
/** Deterministic default: the browser language is never consulted, so E2E stays stable. */
export const DEFAULT_LANG: Lang = "tr";
export const isLang = (v: unknown): v is Lang => v === "tr" || v === "en";
