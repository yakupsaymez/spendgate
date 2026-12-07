import { type ButtonHTMLAttributes, type ReactNode, useId } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "quiet";
  small?: boolean;
  /** Printed shortcut, e.g. "S" or "⌘ ↵"; hidden from assistive tech (aria-keyshortcuts carries it). */
  kbd?: string;
};

/** Hover changes the background tone and nothing else (DESIGN §6.2). */
export function Button({
  variant = "quiet",
  small,
  kbd,
  type = "button",
  className,
  children,
  ...rest
}: ButtonProps) {
  const cls = ["btn", variant === "primary" && "btn--pri", small && "btn--sm", className];
  return (
    <button type={type} className={cls.filter(Boolean).join(" ")} {...rest}>
      {children}
      {kbd && <Kbd>{kbd}</Kbd>}
    </button>
  );
}

/** A printed key; decoration only, the control's own name says what it does. */
export const Kbd = ({ children }: { children: string }) => (
  <span aria-hidden="true">
    <kbd>{children}</kbd>
  </span>
);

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
  id: fixedId,
}: {
  id?: string;
  label: string;
  hint?: string;
  error?: string | null;
  children: (props: ControlProps) => ReactNode;
}) {
  const generated = useId();
  const id = fixedId ?? generated;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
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
