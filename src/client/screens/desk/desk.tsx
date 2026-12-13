import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { canSubmit } from "../../../domain/budget";
import type { DocumentDetail } from "../../api";
import { errorCodeOf } from "../../api-error";
import { formatPeriod } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { useDesk, useDocument } from "../../queries/documents";
import { useUrlState } from "../../route";
import { flipFrom } from "../../ui/flip";
import { ErrorNotice, Loading } from "../../ui/notice";
import { Frame } from "../frame";
import { useKeymap } from "../keys/use-keymap";
import { useNow } from "../use-now";
import { DeskBar } from "./desk-bar";
import { deskKeyAction, type Layer } from "./desk-keys";
import { DeskLayers } from "./desk-layers";
import { DeskList } from "./desk-list";
import {
  bucketOf,
  groupRows,
  isUndelivered,
  moveSelection,
  nextJob,
  periodsOf,
  settleSelection,
  stopOf,
  TAB_KEYS,
  type TabKey,
  tabCount,
  visibleRows,
} from "./desk-model";
import { type BandLink, LinkBand } from "./link-band";
import { DocPane } from "./pane";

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
  const [links, setLinks] = useState<BandLink[] | null>(null);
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
  const undeliveredOn = url.get("dl") === "1";
  const visible = visibleRows(rows, { tab, period, undelivered: undeliveredOn });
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
    row !== null && canSubmit(row) && row.netMinor !== null && stopOf(row) === null;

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

  useKeymap(
    deskKeyAction({
      layer,
      setLayer,
      uploadOpen,
      setUploadOpen,
      open,
      back,
      enter,
      select,
      ids,
      selected,
      rows,
      period,
      row,
      submittable,
      doNextJob,
    }),
  );

  const counts = Object.fromEntries(TAB_KEYS.map((k) => [k, tabCount(rows, k, period)])) as Record<
    TabKey,
    number
  >;
  const envelope = row
    ? t.desk.envelopeOf(row.departmentName, row.period ? formatPeriod(row.period, lang) : "—")
    : "";
  return (
    <div className="app" data-detail={open ? "" : undefined}>
      <Frame onFind={() => setLayer("palette")} onHelp={() => setLayer("help")}>
        {links && (
          <LinkBand
            links={links}
            onClose={() => {
              setLinks(null);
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
          undelivered={rows.filter(isUndelivered).length}
          undeliveredOn={undeliveredOn}
          onTab={(k) => select(null, { tab: k })}
          onPeriod={(p) => select(null, { p })}
          // Undelivered documents are RESERVED, so the filter opens the approval tab.
          onUndelivered={(on) => select(null, on ? { dl: "1", tab: "approval" } : { dl: null })}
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
                onResend={() => setLayer("resend")}
                onSaved={onSaved}
              />
            )}
          </section>
        </div>
      </Frame>
      <div className="visually-hidden" role="status" aria-live="polite">
        {said}
      </div>
      <DeskLayers
        layer={layer}
        setLayer={setLayer}
        rows={rows}
        row={row}
        submittable={submittable}
        envelope={envelope}
        show={show}
        select={select}
        upload={() => setUploadOpen(true)}
        nextJob={doNextJob}
        say={say}
        onLinks={setLinks}
      />
    </div>
  );
}
