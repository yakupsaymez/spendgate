import { type ReactNode, useId } from "react";

/** The punched seam between stub and sheet: the signature element of the "Koçan" language. */
export function Perforation({ direction }: { direction: "vertical" | "horizontal" }) {
  const patternId = `delik-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  return (
    <svg className={`perforation perforation--${direction}`} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={patternId} width="10" height="10" patternUnits="userSpaceOnUse">
          <circle cx="5" cy="5" r="1.75" className="perforation-hole" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
}

/**
 * Stub (append-only facts: the list and its marks) | seam | sheet (the open document). On narrow
 * screens only one side shows; `sheetOpen` decides which.
 */
export function KocanSplit({
  stub,
  sheet,
  stubLabel,
  sheetLabel,
  sheetOpen,
}: {
  stub: ReactNode;
  sheet: ReactNode;
  stubLabel: string;
  sheetLabel: string;
  sheetOpen: boolean;
}) {
  return (
    <div className={sheetOpen ? "kocan kocan--sheet-open" : "kocan"}>
      <section className="kocan-stub" aria-label={stubLabel}>
        {stub}
      </section>
      <Perforation direction="vertical" />
      <section className="kocan-sheet" aria-label={sheetLabel}>
        {sheet}
      </section>
    </div>
  );
}

/** A slip with a punched top edge; once torn only its stub note remains (A2: shown once). */
export function TearSlip({
  title,
  torn,
  tornNote,
  children,
}: {
  title: string;
  torn: boolean;
  tornNote: string;
  children: ReactNode;
}) {
  const headingId = useId();
  if (torn) {
    return (
      <p className="slip-stub" role="status">
        {tornNote}
      </p>
    );
  }
  return (
    <section className="slip" aria-labelledby={headingId}>
      <Perforation direction="horizontal" />
      <div className="slip-body">
        <h3 id={headingId}>{title}</h3>
        {children}
      </div>
    </section>
  );
}
