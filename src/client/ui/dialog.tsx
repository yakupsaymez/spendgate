import { type ReactNode, useEffect, useId, useRef } from "react";
import type { ErrorCode } from "../api-error";
import { useI18n } from "../i18n/provider";
import { Button } from "./controls";
import { ErrorNotice } from "./notice";

/**
 * A native modal <dialog>: focus is trapped, Esc closes, the page behind is inert. It is mounted
 * only while open, so its state never outlives one showing.
 */
export function Dialog({
  label,
  labelledBy,
  className,
  role,
  onClose,
  children,
}: {
  label?: string;
  labelledBy?: string;
  className?: string;
  /** For a window that asks before something is lost. */
  role?: "alertdialog";
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={className}
      role={role}
      aria-label={label}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  );
}

/**
 * The only confirmation in the product: SUBMIT, DISCARD, APPROVE, REJECT, REVERSE (DESIGN §7.5).
 * Focus starts on Cancel, so no single key completes the action.
 */
export function ConfirmDialog({
  title,
  ok,
  children,
  onConfirm,
  onClose,
  pending,
  error,
  disabled,
}: {
  title: string;
  ok: string;
  children: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
  pending: boolean;
  error: ErrorCode | null;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <Dialog labelledBy={id} className="confirm" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm();
        }}
      >
        <h2 id={id}>{title}</h2>
        <div className="cf-b">
          {children}
          {error && <ErrorNotice code={error} />}
        </div>
        <div className="cf-a">
          <Button autoFocus kbd="Esc" onClick={onClose}>
            {t.common.actions.cancel.label}
          </Button>
          <Button type="submit" variant="primary" disabled={pending || disabled}>
            {ok}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
