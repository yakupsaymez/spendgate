import { type ReactNode, useState } from "react";
import { useI18n } from "../i18n/provider";

export type Side = { label: string; value: ReactNode };

/**
 * The signature: one comparison, left ⋛ right (DESIGN §6.3). The operator box stays neutral; a
 * value that does not hold is underlined, not coloured. The formula opens on keyboard focus or a
 * click, never on hover, and is always in the accessible name.
 */
export function Chip({
  left,
  op,
  right,
  stop,
  big,
  formula,
}: {
  left: Side;
  op: string;
  right: Side;
  stop: boolean;
  big?: boolean;
  formula: string;
}) {
  const { t } = useI18n();
  const p = t.documents.pane;
  const [tip, setTip] = useState(false);
  const cls = ["cmp", stop && "is-stop", big && "big", tip && "tip"].filter(Boolean).join(" ");
  return (
    <button
      type="button"
      className={cls}
      data-tip={formula}
      onClick={() => setTip((v) => !v)}
      onBlur={() => setTip(false)}
    >
      <span className="visually-hidden">{stop ? p.doesNotHold : p.holds}: </span>
      <span className="c-s">
        <span className="c-l">{left.label}</span>
        <span className={stop ? "c-bad" : undefined}>{left.value}</span>
      </span>
      <span className="c-op" aria-hidden="true">
        {op}
      </span>
      <span className="visually-hidden"> {op} </span>
      <span className="c-s">
        <span className="c-l">{right.label}</span>
        <span>{right.value}</span>
      </span>
      <span className="visually-hidden">
        . {p.formula}: {formula}
      </span>
    </button>
  );
}
