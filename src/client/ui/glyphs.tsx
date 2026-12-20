import type { ReactNode } from "react";
import type { DocumentStatus, QuarantineReason } from "../i18n/contract-types";

/**
 * Eşik marks: 14×14, 1.4 stroke in currentColor (DESIGN §5). Always paired with words; colour
 * never carries meaning alone. Red belongs only to the stop octagon's context, never to a shape.
 */
function Svg({ children, small }: { children: ReactNode; small?: boolean }) {
  return (
    <svg
      className={small ? "g g--small" : "g"}
      viewBox="0 0 14 14"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const CLOCK = (
  <>
    <circle cx="7" cy="7" r="5.25" />
    <path d="M7 4v3.2l2 1.4" />
  </>
);

const SHAPES: Record<Exclude<DocumentStatus, "QUARANTINED"> | QuarantineReason, ReactNode> = {
  UPLOADED: <circle cx="7" cy="7" r="5.25" strokeDasharray="2.2 2" />,
  EXTRACTED: <path d="M2.5 7.5l3 3 6-7" />,
  RESERVED: (
    <>
      <circle cx="7" cy="7" r="5.25" />
      <path d="M7 1.75a5.25 5.25 0 010 10.5z" className="g-fill" />
    </>
  ),
  POSTED: <rect x="2" y="2" width="10" height="10" rx="1.5" className="g-fill" />,
  REJECTED: <path d="M3 3l8 8M11 3l-8 8" />,
  EXPIRED: (
    <>
      {CLOCK}
      <path d="M2 2l10 10" />
    </>
  ),
  REVERSED: <path d="M5.5 3L2 6.5 5.5 10M2.5 6.5h6a3 3 0 010 6H7" />,
  DISCARDED: (
    <>
      <rect x="2" y="2" width="10" height="10" rx="1.5" />
      <path d="M4.5 7h5" />
    </>
  ),
  ARITHMETIC_MISMATCH: <path d="M2.5 5h9M2.5 9h9M9.5 2l-5 10" />,
  DUPLICATE_CONFLICT: (
    <>
      <rect x="1.75" y="1.75" width="7.5" height="7.5" rx="1" />
      <rect x="4.75" y="4.75" width="7.5" height="7.5" rx="1" />
    </>
  ),
  UNSUPPORTED_CONTENT: (
    <>
      <circle cx="7" cy="7" r="5.25" />
      <path d="M3.3 10.7l7.4-7.4" />
    </>
  ),
  PARSE_FAILED: <path d="M1.5 7h2.5l1.5-4 3 8 1.5-4h2.5" />,
  SIGNATURE_INVALID: (
    <>
      <circle cx="7" cy="5.5" r="3.75" />
      <path d="M4.75 8.5l-1 4 3.25-1.75 3.25 1.75-1-4M5.5 4l3 3M8.5 4l-3 3" />
    </>
  ),
};

/** A quarantined document is drawn by its reason; every other status by its own shape. */
export const StatusGlyph = ({
  status,
  reason = null,
}: {
  status: DocumentStatus;
  reason?: QuarantineReason | null;
}) => <Svg>{SHAPES[status === "QUARANTINED" ? (reason ?? "PARSE_FAILED") : status]}</Svg>;

/** "Stop": the only red mark, always beside red words. */
export const StopGlyph = () => (
  <Svg>
    <path d="M4.7 1.75h4.6l2.95 2.95v4.6L9.3 12.25H4.7L1.75 9.3V4.7z" />
    <path d="M4.5 7h5" />
  </Svg>
);

export const ClockGlyph = () => <Svg>{CLOCK}</Svg>;

/** A value a person typed: the "elle" (by hand) mark. */
export const HandGlyph = () => (
  <Svg small>
    <path d="M2.5 11.5l.6-2.6 6-6 2 2-6 6zM8 4l2 2" />
  </Svg>
);

export const CheckGlyph = () => <Svg>{SHAPES.EXTRACTED}</Svg>;

/**
 * "→" drawn, not typed: neither text face carries the arrow (DESIGN §2.1). `label` makes it read
 * as a word ("olur" / "becomes"); without it the arrow is decoration.
 */
export function ArrowGlyph({ label }: { label?: string }) {
  return (
    <svg
      className="g g--arrow"
      viewBox="0 0 14 14"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <path d="M2 7h10M8.5 3.5L12 7l-3.5 3.5" />
    </svg>
  );
}
