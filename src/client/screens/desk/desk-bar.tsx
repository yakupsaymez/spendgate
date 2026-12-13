import "./delivery.css";
import { useEffect, useRef } from "react";
import type { DocumentDetail } from "../../api";
import { formatPeriod } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { Button } from "../../ui/controls";
import { StopGlyph } from "../../ui/glyphs";
import { TAB_KEYS, type TabKey } from "./desk-model";
import { UploadForm } from "./upload-form";

/** Filters above the panes: five tabs (1–5), invoice period (⇧D), next job (N), upload (U). */
export function DeskBar({
  tab,
  counts,
  period,
  periods,
  uploadOpen,
  undelivered,
  undeliveredOn,
  onTab,
  onPeriod,
  onUndelivered,
  onNextJob,
  onUploadToggle,
  onUploaded,
}: {
  tab: TabKey;
  counts: Record<TabKey, number>;
  period: string | null;
  periods: readonly string[];
  uploadOpen: boolean;
  /** AC18.1: documents with an undelivered approval email; the toggle hides at 0 unless on. */
  undelivered: number;
  undeliveredOn: boolean;
  onTab: (tab: TabKey) => void;
  onPeriod: (period: string | null) => void;
  onUndelivered: (on: boolean) => void;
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
      <div className="tabs" role="tablist" aria-label={d.tabsLabel}>
        {TAB_KEYS.map((k, i) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={k === tab}
            aria-controls="left"
            aria-keyshortcuts={String(i + 1)}
            onClick={() => onTab(k)}
          >
            {d.tabs[k]}
            <span className="cnt">{counts[k]}</span>
          </button>
        ))}
      </div>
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
      {(undelivered > 0 || undeliveredOn) && (
        <button
          type="button"
          className="dl-filter"
          aria-pressed={undeliveredOn}
          aria-label={d.delivery.filterOf(undelivered)}
          onClick={() => onUndelivered(!undeliveredOn)}
        >
          <StopGlyph />
          {d.delivery.filter}
          <span className="cnt">{undelivered}</span>
        </button>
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
