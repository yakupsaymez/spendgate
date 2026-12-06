import { type ReactNode, useId } from "react";

const SLOT = { long: 8, short: 3, period: 14 } as const;

/**
 * The signature element: a punched line of slots between two papers, with a notch at each end.
 * `whole` joins paper A and paper B; `torn` is what stays after tearing: half-slots on the edge.
 */
type Paper = "stub" | "sheet";

export function Perforation({
  direction,
  state = "whole",
  papers = direction === "vertical" ? ["stub", "sheet"] : ["sheet", "stub"],
}: {
  direction: "vertical" | "horizontal";
  state?: "whole" | "torn";
  /** Which paper lies on each side: left/right or above/below. */
  papers?: [Paper, Paper];
}) {
  const patternId = `delik-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  const vertical = direction === "vertical";
  const [w, h] = vertical ? [SLOT.short, SLOT.long] : [SLOT.long, SLOT.short];
  const [pw, ph] = vertical ? [16, SLOT.period] : [SLOT.period, 16];
  // A torn edge keeps only the upper half of each slot: the cut ran through the holes.
  const slotX = vertical ? (16 - w) / 2 : (SLOT.period - w) / 2;
  const slotY = vertical ? (SLOT.period - h) / 2 : state === "torn" ? 16 - h / 2 : (16 - h) / 2;
  return (
    <svg
      className={`perforation perforation--${direction} perforation--${state}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id={patternId} width={pw} height={ph} patternUnits="userSpaceOnUse">
          <rect
            x={slotX}
            y={slotY}
            width={w}
            height={h}
            rx={w < h ? w / 2 : h / 2}
            className="perforation-slot"
          />
        </pattern>
      </defs>
      {state === "whole" && (
        <>
          <rect
            className={`perforation-paper perforation-paper--${papers[0]}`}
            width={vertical ? "50%" : "100%"}
            height={vertical ? "100%" : "50%"}
          />
          <rect
            className={`perforation-paper perforation-paper--${papers[1]}`}
            x={vertical ? "50%" : 0}
            y={vertical ? 0 : "50%"}
            width={vertical ? "50%" : "100%"}
            height={vertical ? "100%" : "50%"}
          />
        </>
      )}
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      {state === "whole" &&
        (vertical ? (
          <>
            <circle cx="50%" cy="0" r="6" className="perforation-slot" />
            <circle cx="50%" cy="100%" r="6" className="perforation-slot" />
          </>
        ) : (
          <>
            <circle cx="0" cy="50%" r="6" className="perforation-slot" />
            <circle cx="100%" cy="50%" r="6" className="perforation-slot" />
          </>
        ))}
    </svg>
  );
}

/**
 * The book: stub (append-only facts, L1) | perforated seam | sheet (the open document). On narrow
 * screens the open sheet comes first and its stub follows below a horizontal perforation.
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
      <div className="kocan-seam">
        <Perforation direction="vertical" />
        <Perforation direction="horizontal" />
      </div>
      <section className="kocan-sheet" aria-label={sheetLabel}>
        {sheet}
      </section>
    </div>
  );
}

/**
 * A slip joined to its sheet by a perforation. Torn once (A1/A2: single use, shown once): the
 * sheet keeps a half-slotted edge and a note, and the slip itself drops away.
 */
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
      <div className="slip-torn">
        <p className="slip-torn-note" role="status">
          {tornNote}
        </p>
        <Perforation direction="horizontal" state="torn" />
        <div className="slip-leaving" aria-hidden="true" />
      </div>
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
