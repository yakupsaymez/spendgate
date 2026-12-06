import type { ReactNode } from "react";
import type { DocumentStatus, QuarantineReason } from "../i18n/contract-types";

/**
 * Hand-drawn 16×16 marks in currentColor. Status shapes answer "where is the sheet?": empty square
 * on the desk, hourglass in transit, filled square in the ledger, struck or torn when closed.
 * They are always paired with text; colour never carries meaning alone.
 */
function Svg({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg
      className={className ? `glyph ${className}` : "glyph"}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const SQUARE = "M2.75 2.75H13.25V13.25H2.75Z";
const HOURGLASS =
  "M4 2.75H12M4 13.25H12M5 2.75C5 6 8 7 8 8C8 9 5 10 5 13.25M11 2.75C11 6 8 7 8 8C8 9 11 10 11 13.25";

const STATUS_PATHS: Record<DocumentStatus, ReactNode> = {
  UPLOADED: <path d={SQUARE} className="g-stroke g-dotted" />,
  EXTRACTED: <path d={SQUARE} className="g-stroke" />,
  QUARANTINED: (
    <>
      <path d={SQUARE} className="g-stroke" />
      <path d="M2.75 8.5L8.5 2.75M2.75 13.25L13.25 2.75M8.5 13.25L13.25 8.5" className="g-stroke" />
    </>
  ),
  RESERVED: (
    <>
      <path d={HOURGLASS} className="g-stroke" />
      <path d="M5.7 4.2H10.3L8 7Z" className="g-fill" />
    </>
  ),
  EXPIRED: (
    <>
      <path d={HOURGLASS} className="g-stroke" />
      <path d="M5.7 12H10.3L8 9.3Z" className="g-fill" />
    </>
  ),
  POSTED: <path d={SQUARE} className="g-fill g-stroke" />,
  REVERSED: (
    <>
      <path d={SQUARE} className="g-stroke" />
      <path d="M2.75 2.75H8V13.25H2.75Z" className="g-fill" />
    </>
  ),
  REJECTED: (
    <>
      <path d={SQUARE} className="g-stroke" />
      <path d="M2.75 2.75L13.25 13.25M13.25 2.75L2.75 13.25" className="g-stroke" />
    </>
  ),
  DISCARDED: (
    <path
      d="M2.75 13.25V4L4.5 2.75L6.25 4L8 2.75L9.75 4L11.5 2.75L13.25 4V13.25Z"
      className="g-stroke"
    />
  ),
};

/** Dense cross-hatching for the discard-only reasons, a single sparse stroke for correctable ones. */
const REASON_PATHS: Record<QuarantineReason, ReactNode> = {
  ARITHMETIC_MISMATCH: <path d="M3 6.5H13M3 9.5H13M10 3.5L6 12.5" className="g-stroke" />,
  DUPLICATE_CONFLICT: (
    <>
      <path d="M2.75 5.5H10.5V13.25H2.75Z" className="g-stroke" />
      <path d="M5.5 5.5V2.75H13.25V10.5H10.5" className="g-stroke" />
    </>
  ),
  PARSE_FAILED: (
    <path
      d="M2.75 4.5H6M8 4.5H13.25M2.75 8H4.5M6.5 8H13.25M2.75 11.5H9M11 11.5H13.25"
      className="g-stroke"
    />
  ),
  UNSUPPORTED_CONTENT: (
    <>
      <circle cx="8" cy="8" r="5.25" className="g-stroke" />
      <path d="M4.3 11.7L11.7 4.3" className="g-stroke" />
    </>
  ),
};

const MARK_PATHS = {
  corrected: (
    <>
      <path d={SQUARE} className="g-stroke" />
      <path d="M2.75 2.75H13.25L2.75 13.25Z" className="g-fill" />
    </>
  ),
  problem: (
    <>
      <path d={SQUARE} className="g-stroke" />
      <path d="M8 4.75V9.25" className="g-stroke g-heavy" />
      <path d="M7.1 10.9H8.9V12.6H7.1Z" className="g-fill" />
    </>
  ),
  done: <path d="M3.25 8.5L6.5 11.75L12.75 4.5" className="g-stroke g-heavy" />,
};

export const StatusGlyph = ({ status }: { status: DocumentStatus }) => (
  <Svg className={`g-status-${status.toLowerCase()}`}>{STATUS_PATHS[status]}</Svg>
);

export const ReasonGlyph = ({ reason }: { reason: QuarantineReason }) => (
  <Svg>{REASON_PATHS[reason]}</Svg>
);

export const MarkGlyph = ({ mark }: { mark: keyof typeof MARK_PATHS }) => (
  <Svg>{MARK_PATHS[mark]}</Svg>
);
