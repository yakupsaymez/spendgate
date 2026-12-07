import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { canSubmit } from "../../../domain/budget";
import { canDiscard } from "../../../domain/document";
import type { DocumentDetail } from "../../api";
import { errorCodeOf } from "../../api-error";
import { formatPeriod } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { useDesk, useDocument } from "../../queries/documents";
import { useUrlState } from "../../route";
import { flipFrom } from "../../ui/flip";
import { ErrorNotice, Loading } from "../../ui/notice";
import { Frame } from "../frame";
import { Help } from "../keys/help";
import type { KeyAction } from "../keys/keymap";
import { Palette } from "../keys/palette";
import { useKeymap } from "../keys/use-keymap";
import { useNow } from "../use-now";
import { DiscardDialog, SubmitDialog } from "./confirm";
import { DeskBar } from "./desk-bar";
import { DeskList } from "./desk-list";
import {
  bucketOf,
  groupRows,
  moveSelection,
  nextJob,
  nextPeriod,
  periodsOf,
  settleSelection,
  TAB_KEYS,
  type TabKey,
  tabCount,
  visibleRows,
} from "./desk-model";
import { deskPaletteItems } from "./desk-palette";
import { LinkBand } from "./link-band";
import { DocPane } from "./pane";

type Layer = "palette" | "help" | "submit" | "discard" | null;
const isTab = (v: string | null): v is TabKey => TAB_KEYS.includes(v as TabKey);
const narrow = () => window.matchMedia("(max-width: 1279.98px)").matches;

/** OPERATOR: the desk. A list on the left, the selected document always open on the right. */
export function Desk() {
  const { t, lang } = useI18n();
  const desk = useDesk();
  const now = useNow();
  const [url, setUrl] = useUrlState();
  const [layer, setLayer] = useState<Layer>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [said, say] = useState("");
  const [focus, setFocus] = useState<"head" | "fix" | null>(null);
  const flip = useRef<{ id: string; rect: DOMRect } | null>(null);
  const lastIndex = useRef(0);

  const rows = desk.data ?? [];
  const docParam = url.get("doc");
  const linked = rows.find((r) => r.id === docParam);
  const tab: TabKey = isTab(url.get("tab"))
    ? (url.get("tab") as TabKey)
    : linked
      ? bucketOf(linked.status)
      : "mine";
  const period = url.get("p");
  const visible = visibleRows(rows, { tab, period });
  const groups = groupRows(visible);
  const ids = groups.flatMap((g) => g.rows.map((r) => r.id));
  // A document just uploaded is not in the list until the desk refetched: wait, do not settle.
  const waiting = docParam !== null && !linked && desk.isFetching;
  const selected = waiting ? null : settleSelection(ids, docParam, lastIndex.current);
  const row = rows.find((r) => r.id === selected) ?? null;
  const detail = useDocument(selected ?? "", { enabled: selected !== null });
  const open = url.get("open") === "1";
  const index = selected ? ids.indexOf(selected) : -1;
  if (index >= 0) lastIndex.current = index;

  // Keep the URL equal to what is on screen: an explicit tab, the settled selection.
  useEffect(() => {
    if (!desk.data || waiting) return;
    if (url.get("tab") !== tab || docParam !== selected) {
      setUrl({ tab, doc: selected }, true);
    }
  }, [desk.data, waiting, url, tab, docParam, selected, setUrl]);

  const select = useCallback(
    (id: string | null, patch: Record<string, string | null> = {}) => {
      setUrl({ doc: id, ...patch }, true);
      if (id) {
        requestAnimationFrame(() =>
          document.querySelector(`[data-row="${id}"]`)?.scrollIntoView({ block: "nearest" }),
        );
      }
    },
    [setUrl],
  );
  const show = (r: DeskRow, focusOn: "head" | "fix" | null = null) => {
    select(r.id, { tab: bucketOf(r.status), p: null });
    setFocus(focusOn);
  };
  const enter = () => {
    if (!selected) return;
    if (narrow()) setUrl({ open: "1" });
    setFocus("head");
  };
  const back = () => {
    if (open) setUrl({ open: null }, true);
    requestAnimationFrame(() =>
      (document.querySelector(`[data-row="${selected}"]`) as HTMLElement | null)?.focus(),
    );
  };
  const doNextJob = () => {
    const job = nextJob(rows);
    if (job) show(job, "fix");
    else say(t.desk.nextJobNone);
  };
  const submittable =
    row !== null &&
    canSubmit(row) &&
    row.netMinor !== null &&
    row.precheck?.kind !== "SHORT" &&
    row.precheck?.kind !== "NO_ENVELOPE";

  // Focus moves only on purpose (Enter, next job, save): to the heading or the first fix field.
  useEffect(() => {
    if (!focus || !detail.data) return;
    const target =
      focus === "fix"
        ? (document.querySelector("#fix [data-fix]") as HTMLElement | null)
        : (document.getElementById("pn-h") as HTMLElement | null);
    (target ?? document.getElementById("pn-h"))?.focus({ preventScroll: focus === "head" });
    setFocus(null);
  }, [focus, detail.data]);

  // FLIP: a saved document that changed group slides to its new place (DESIGN §7.8).
  useLayoutEffect(() => {
    const f = flip.current;
    if (!f || !desk.data) return;
    const el = document.querySelector(`[data-row="${f.id}"]`);
    if (el) flipFrom(el, f.rect);
    flip.current = null;
  }, [desk.data]);

  const onSaved = (doc: DocumentDetail) => {
    const el = document.querySelector(`[data-row="${doc.id}"]`);
    if (el) flip.current = { id: doc.id, rect: el.getBoundingClientRect() };
    const c = t.documents.correction;
    say(
      doc.status === "QUARANTINED" && doc.quarantineReason
        ? c.stillQuarantined(t.labels.reason[doc.quarantineReason].label)
        : c.passed,
    );
    setFocus("head");
  };

  const act = (a: KeyAction): boolean => {
    if (a.kind === "palette") {
      if (layer === "palette") setLayer(null);
      else if (layer === null) setLayer("palette");
      return true;
    }
    switch (a.kind) {
      case "help":
        setLayer("help");
        return true;
      case "escape":
        if (uploadOpen) setUploadOpen(false);
        else if (open) back();
        else return false;
        return true;
      case "move":
        select(moveSelection(ids, selected, a.dir));
        return true;
      case "enter":
        enter();
        return true;
      case "tab": {
        const next = TAB_KEYS[a.index];
        if (next) select(null, { tab: next });
        return true;
      }
      case "nextPeriod":
        select(null, { p: nextPeriod(periodsOf(rows), period) });
        return true;
      case "upload":
        setUploadOpen((v) => !v);
        return true;
      case "nextJob":
        doNextJob();
        return true;
      case "edit":
        (document.querySelector("#fix [data-fix]") as HTMLElement | null)?.focus();
        return true;
      case "save": {
        const form = document.getElementById("fix") as HTMLFormElement | null;
        const button = document.querySelector<HTMLButtonElement>('button[form="fix"]');
        if (form && button && !button.disabled) form.requestSubmit();
        return form !== null;
      }
      case "submit":
        if (submittable) setLayer("submit");
        return submittable;
      case "discard":
        if (row && canDiscard(row)) setLayer("discard");
        return row !== null && canDiscard(row);
    }
  };
  useKeymap(act);

  const counts = Object.fromEntries(TAB_KEYS.map((k) => [k, tabCount(rows, k, period)])) as Record<
    TabKey,
    number
  >;
  const envelope = row
    ? t.desk.envelopeOf(row.departmentName, row.period ? formatPeriod(row.period, lang) : "—")
    : "";
  const close = () => setLayer(null);

  return (
    <div className="app" data-detail={open ? "" : undefined}>
      <Frame onFind={() => setLayer("palette")} onHelp={() => setLayer("help")}>
        {link && (
          <LinkBand
            link={link}
            onClose={() => {
              setLink(null);
              say(t.desk.band.closed);
            }}
          />
        )}
        <DeskBar
          tab={tab}
          counts={counts}
          period={period}
          periods={periodsOf(rows)}
          uploadOpen={uploadOpen}
          onTab={(k) => select(null, { tab: k })}
          onPeriod={(p) => select(null, { p })}
          onNextJob={doNextJob}
          onUploadToggle={setUploadOpen}
          onUploaded={(doc) => {
            setUploadOpen(false);
            say(t.documents.upload.done);
            select(doc.id, { tab: bucketOf(doc.status), p: null });
          }}
        />
        <div className="split">
          <div id="left" role="tabpanel" aria-label={t.desk.listLabel}>
            {desk.isPending && <Loading />}
            {desk.isError && <ErrorNotice code={errorCodeOf(desk.error)} />}
            {desk.isSuccess && (
              <DeskList
                groups={groups}
                selected={selected}
                now={now}
                onSelect={(id) => {
                  select(id);
                  if (narrow()) setUrl({ open: "1" });
                }}
                label={t.desk.listOf(t.desk.tabs[tab], visible.length)}
              />
            )}
          </div>
          <section id="pane" aria-label={t.desk.paneLabel}>
            {!row && desk.isSuccess && <p className="empty">{t.documents.pane.noSelection}</p>}
            {row && detail.isError && <ErrorNotice code={errorCodeOf(detail.error)} />}
            {row && detail.data?.id === row.id && (
              <DocPane
                key={`${row.id}:${detail.data.audit.length}:${lang}`}
                row={row}
                doc={detail.data}
                nav={{
                  index,
                  total: ids.length,
                  prev: () => select(moveSelection(ids, selected, -1)),
                  next: () => select(moveSelection(ids, selected, 1)),
                }}
                onBack={back}
                onSubmit={() => setLayer("submit")}
                onDiscard={() => setLayer("discard")}
                onSaved={onSaved}
              />
            )}
          </section>
        </div>
      </Frame>
      <div className="visually-hidden" role="status" aria-live="polite">
        {said}
      </div>
      {layer === "palette" && (
        <Palette
          docGroup={t.keys.palette.groups.documents}
          items={deskPaletteItems({
            t,
            lang,
            rows,
            row,
            submittable,
            show,
            setTab: (k) => select(null, { tab: k }),
            setPeriod: (p) => select(null, { p }),
            periods: periodsOf(rows),
            open: (l) => setLayer(l),
            upload: () => setUploadOpen(true),
            nextJob: doNextJob,
          })}
          onClose={close}
        />
      )}
      {layer === "help" && <Help desk onClose={close} />}
      {layer === "submit" && row && (
        <SubmitDialog
          row={row}
          envelope={envelope}
          onClose={close}
          onSubmitted={(l) => {
            close();
            setLink(l);
            say(t.desk.submitDialog.done);
          }}
        />
      )}
      {layer === "discard" && row && (
        <DiscardDialog
          row={row}
          onClose={close}
          onDiscarded={() => {
            close();
            say(t.desk.discardDialog.done);
          }}
        />
      )}
    </div>
  );
}
