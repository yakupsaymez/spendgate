import "./desk.css";
import { useState } from "react";
import { useI18n } from "../../i18n/provider";
import { CLOSED_RANGES, type Closable, type ClosedRange, widenedRange } from "./desk-range";

const STORAGE_KEY = "sg.closed";

function readStored(): ClosedRange {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return CLOSED_RANGES.find((r) => r === stored) ?? "today";
  } catch {
    return "today";
  }
}

/**
 * The Kapandı range: the operator's choice, remembered (AC29.2). A document they came to that it
 * does not show widens it until they choose again; that widening is never stored (rule 27).
 */
export function useClosedRange(at: Closable | null, now: Date) {
  const [kept, setKept] = useState(readStored);
  const [wide, setWide] = useState<ClosedRange | null>(null);
  const selected = wide ?? kept;
  const range = at ? widenedRange(at, selected, now) : selected;
  // Set while rendering, so the document's row is drawn in the same pass that asks for it.
  if (range !== selected) setWide(range);
  const choose = (next: ClosedRange) => {
    setWide(null);
    setKept(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage may be blocked (private mode); the choice then lasts for this page only.
    }
  };
  return { range, choose };
}

/** Bugün / Bu hafta / Bu ay, on the Kapandı head. */
export function ClosedPicker({
  range,
  onRange,
}: {
  range: ClosedRange;
  onRange: (range: ClosedRange) => void;
}) {
  const { t } = useI18n();
  const words = t.desk.board.range;
  return (
    <fieldset className="sv-range" aria-label={words.label}>
      {CLOSED_RANGES.map((r) => (
        <button key={r} type="button" aria-pressed={r === range} onClick={() => onRange(r)}>
          {words[r]}
        </button>
      ))}
    </fieldset>
  );
}
