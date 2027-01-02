import { useEffect, useRef } from "react";
import type { DocumentDetail } from "../../api";
import { useI18n } from "../../i18n/provider";
import { SvButton } from "../../ui/savak";
import { UploadForm } from "./upload-form";

/** "Belge yükle" (U) in the Sizde head, with today's form under it (until Slice 31). */
export function DeskUpload({
  open,
  disabled,
  onToggle,
  onUploaded,
  onExisting,
}: {
  open: boolean;
  disabled: boolean;
  onToggle: (open: boolean) => void;
  onUploaded: (doc: DocumentDetail) => void;
  /** The operator asked for the record already holding the refused file. */
  onExisting: (id: string) => void;
}) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);

  // The popover closes on a click outside it; Esc is handled by the keymap.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onToggle(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, onToggle]);

  // A form that closes under the focus would drop it: the button takes it back.
  const was = useRef(open);
  useEffect(() => {
    if (was.current && !open && document.activeElement === document.body) {
      box.current?.querySelector("button")?.focus();
    }
    was.current = open;
  }, [open]);

  return (
    <div className="up sv-up" ref={box}>
      <SvButton
        aria-expanded={open}
        aria-controls="up-pop"
        aria-keyshortcuts="U"
        disabled={disabled}
        onClick={() => onToggle(!open)}
      >
        {t.common.actions.openUpload.label}
      </SvButton>
      {open && <UploadForm onUploaded={onUploaded} onLeave={onExisting} />}
    </div>
  );
}
