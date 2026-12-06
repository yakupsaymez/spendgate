import { type ReactNode, useId } from "react";

/**
 * A printed invoice form: cells share their rules, the label sits small inside the cell and the
 * value is printed under it. The same cell turns into an input while the sheet is writable (Q1).
 */
export function FormCells({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <dl className="form-cells" aria-label={label}>
      {children}
    </dl>
  );
}

export function FormCell({
  label,
  children,
  figure,
}: {
  label: string;
  children: ReactNode;
  figure?: boolean;
}) {
  return (
    <div className="form-cell">
      <dt className="form-cell-label">{label}</dt>
      <dd className={figure ? "form-cell-value figure" : "form-cell-value"}>{children}</dd>
    </div>
  );
}

type CellControl = { id: string; "aria-describedby"?: string; "aria-invalid"?: true };

/** Editable cell: the visible label names the control; hint and error stay inside the cell. */
export function FormCellInput({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: (props: CellControl) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div
      className={
        error ? "form-cell form-cell--edit form-cell--invalid" : "form-cell form-cell--edit"
      }
    >
      <label className="form-cell-label" htmlFor={id}>
        {label}
      </label>
      {children({
        id,
        "aria-describedby": [errorId, hintId].filter(Boolean).join(" ") || undefined,
        ...(error ? { "aria-invalid": true as const } : {}),
      })}
      {hint && (
        <span className="form-cell-hint" id={hintId}>
          {hint}
        </span>
      )}
      {error && (
        <span className="field-error" id={errorId}>
          {error}
        </span>
      )}
    </div>
  );
}
