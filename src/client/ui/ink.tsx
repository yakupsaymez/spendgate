import type { ReactNode } from "react";
import { useI18n } from "../i18n/provider";

/**
 * Ink layers (Q1/Q2): a value the system read is printed; a value a person corrected is written in
 * ballpoint, with the original reading kept small and struck through beside it.
 */
export function Inked({ children, original }: { children: ReactNode; original?: string | null }) {
  const { t } = useI18n();
  if (original === undefined || original === null) {
    return <span className="ink-print">{children}</span>;
  }
  return (
    <span className="ink-hand">
      <span className="ink-hand-value">{children}</span>
      <del className="ink-was">
        <span className="visually-hidden">{t.common.ink.readAs} </span>
        {original}
      </del>
    </span>
  );
}
