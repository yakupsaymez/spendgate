import { type ButtonHTMLAttributes, type ReactNode, useId } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "quiet" | "danger" | "reversal" | "text";
};

export function Button({ variant = "quiet", type = "button", className, ...rest }: ButtonProps) {
  const cls = `btn btn--${variant}${className ? ` ${className}` : ""}`;
  return <button type={type} className={cls} {...rest} />;
}

type ControlProps = { id: string; "aria-describedby"?: string; "aria-invalid"?: true };

/**
 * Label + control + hint + error. The control is rendered by the caller with the ids it needs,
 * so every input keeps its native element and its accessible name comes from the visible label.
 */
export function Field({
  label,
  hint,
  error,
  children,
  wide,
  id: fixedId,
}: {
  id?: string;
  label: string;
  hint?: string;
  error?: string | null;
  children: (props: ControlProps) => ReactNode;
  wide?: boolean;
}) {
  const generated = useId();
  const id = fixedId ?? generated;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={wide ? "field field--wide" : "field"}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children({
        id,
        "aria-describedby": describedBy,
        ...(error ? { "aria-invalid": true as const } : {}),
      })}
      {hint && (
        <span className="field-hint" id={hintId}>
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
