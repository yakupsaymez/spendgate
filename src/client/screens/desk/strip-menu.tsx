import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * A button on the Desk's strip and what opens under it. Esc, a press outside and Tab past the end
 * close it; Esc gives the focus back to the button and closes nothing else.
 */
export function StripMenu({
  name,
  label,
  shortcut,
  children,
}: {
  /** Names the opened group. */
  name: string;
  /** The button's own content. */
  label: ReactNode;
  shortcut?: string;
  /** `done` closes the menu after a choice and gives the focus back. */
  children: (done: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const done = () => {
    setOpen(false);
    button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    // Caught before the screen's own keys, so Esc does not also close the open row.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    const onOutside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
    };
  }, [open]);

  return (
    <div className="sv-drop" ref={box}>
      <button
        ref={button}
        type="button"
        className="sv-top-btn"
        aria-expanded={open}
        aria-keyshortcuts={shortcut}
        onClick={() => setOpen(!open)}
      >
        {label}
      </button>
      {open && (
        <fieldset className="sv-menu-list" aria-label={name}>
          {children(done)}
        </fieldset>
      )}
    </div>
  );
}
