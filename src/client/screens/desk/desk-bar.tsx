import "./delivery.css";
import { useEffect, useRef } from "react";
import type { DocumentDetail } from "../../api";
import { formatPeriod } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { Button } from "../../ui/controls";
import { UploadForm } from "./upload-form";

/** Above the list: invoice period (⇧D), next job (N), upload (U). */
export function DeskBar({
  period,
  periods,
  uploadOpen,
  onPeriod,
  onNextJob,
  onUploadToggle,
  onUploaded,
}: {
  period: string | null;
  periods: readonly string[];
  uploadOpen: boolean;
  onPeriod: (period: string | null) => void;
  onNextJob: () => void;
  onUploadToggle: (open: boolean) => void;
  onUploaded: (doc: DocumentDetail) => void;
}) {
  const { t, lang } = useI18n();
  const d = t.desk;
  const up = useRef<HTMLDivElement>(null);

  // The popover closes on a click outside it; Esc is handled by the keymap.
  useEffect(() => {
    if (!uploadOpen) return;
    const onDown = (e: PointerEvent) => {
      if (up.current && !up.current.contains(e.target as Node)) onUploadToggle(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [uploadOpen, onUploadToggle]);

  return (
    <div id="bar">
      {periods.length > 0 && (
        <fieldset className="seg" aria-keyshortcuts="Shift+D">
          <legend className="visually-hidden">{d.periods.label}</legend>
          {[null, ...periods].map((p) => (
            <button
              key={p ?? "all"}
              type="button"
              aria-pressed={p === period}
              onClick={() => onPeriod(p)}
            >
              {p ? formatPeriod(p, lang) : d.periods.all}
            </button>
          ))}
        </fieldset>
      )}
      <Button small kbd="N" onClick={onNextJob}>
        {t.common.actions.nextJob.label}
      </Button>
      <div className="up" ref={up}>
        <Button
          small
          kbd="U"
          aria-expanded={uploadOpen}
          aria-controls="up-pop"
          onClick={() => onUploadToggle(!uploadOpen)}
        >
          {t.common.actions.openUpload.label}
        </Button>
        {uploadOpen && <UploadForm onUploaded={onUploaded} onLeave={() => onUploadToggle(false)} />}
      </div>
    </div>
  );
}
