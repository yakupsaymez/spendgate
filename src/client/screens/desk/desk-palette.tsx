import type { DeskRow } from "../../../contracts/desk";
import { canDiscard } from "../../../domain/document";
import { formatPeriod } from "../../format/time";
import type { Dictionary } from "../../i18n/dictionary";
import type { Lang } from "../../i18n/lang";
import { Code } from "../../ui/marks";
import type { PaletteItem } from "../keys/palette";
import { TAB_KEYS, type TabKey } from "./desk-model";

/** ⌘K on the desk: documents (invoice no, tax id, file name), actions, filters, commands. */
export function deskPaletteItems(o: {
  t: Dictionary;
  lang: Lang;
  rows: readonly DeskRow[];
  row: DeskRow | null;
  submittable: boolean;
  periods: readonly string[];
  show: (row: DeskRow) => void;
  setTab: (tab: TabKey) => void;
  setPeriod: (period: string | null) => void;
  open: (layer: "submit" | "discard" | "help") => void;
  upload: () => void;
  nextJob: () => void;
}): PaletteItem[] {
  const { t, lang } = o;
  const g = t.keys.palette.groups;
  const a = t.common.actions;
  const docs: PaletteItem[] = o.rows.map((r) => ({
    id: `doc-${r.id}`,
    group: g.documents,
    label: (
      <>
        {r.invoiceNo ? <Code>{r.invoiceNo}</Code> : r.fileName}
        <span className="mute">{r.departmentName}</span>
      </>
    ),
    search: [r.invoiceNo, r.supplierTaxId, r.fileName].filter(Boolean).join(" "),
    side:
      r.status === "QUARANTINED" && r.quarantineReason
        ? t.labels.reason[r.quarantineReason].label
        : t.labels.status[r.status],
    run: () => o.show(r),
  }));
  const actions: PaletteItem[] = [
    ...(o.submittable
      ? [
          {
            id: "submit",
            group: g.command,
            label: a.submit.label,
            search: a.submit.label,
            kbd: "S",
            run: () => o.open("submit"),
          },
        ]
      : []),
    ...(o.row && canDiscard(o.row)
      ? [
          {
            id: "discard",
            group: g.command,
            label: a.discard.label,
            search: a.discard.label,
            kbd: "⌫",
            run: () => o.open("discard"),
          },
        ]
      : []),
    {
      id: "upload",
      group: g.command,
      label: a.openUpload.label,
      search: a.openUpload.label,
      kbd: "U",
      run: o.upload,
    },
    {
      id: "next",
      group: g.command,
      label: a.nextJob.label,
      search: a.nextJob.label,
      kbd: "N",
      run: o.nextJob,
    },
    {
      id: "help",
      group: g.command,
      label: t.keys.help.title,
      search: t.keys.help.title,
      kbd: "?",
      run: () => o.open("help"),
    },
  ];
  const tabs: PaletteItem[] = TAB_KEYS.map((k, i) => ({
    id: `tab-${k}`,
    group: g.filter,
    label: t.desk.tabs[k],
    search: t.desk.tabs[k],
    kbd: String(i + 1),
    run: () => o.setTab(k),
  }));
  const periods: PaletteItem[] = [null, ...o.periods].map((p) => {
    const label = p ? formatPeriod(p, lang) : t.desk.periods.all;
    return {
      id: `p-${p ?? "all"}`,
      group: g.period,
      label,
      search: label,
      run: () => o.setPeriod(p),
    };
  });
  return [...docs, ...actions, ...tabs, ...periods];
}
