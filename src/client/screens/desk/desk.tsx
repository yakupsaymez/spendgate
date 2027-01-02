import { useState } from "react";
import { CLOSED_STATUSES, type DeskRow } from "../../../contracts/desk";
import type { DocumentStatus } from "../../../contracts/documents";
import type { DocumentDetail } from "../../api";
import { useI18n } from "../../i18n/provider";
import { useEnvelopes } from "../../queries/budget";
import { useDesk } from "../../queries/documents";
import { useUrlState } from "../../route";
import { Frame } from "../frame";
import { useKeymap } from "../keys/use-keymap";
import { useNow } from "../use-now";
import { DeskFull } from "./desk-full";
import { type Group, isSizde, nextJob } from "./desk-groups";
import { deskKeyAction, type Layer } from "./desk-keys";
import { DeskLayers } from "./desk-layers";
import { moveSelection, periodsOf } from "./desk-model";
import { type ClosedRange, shownRows } from "./desk-range";
import { DeskSections } from "./desk-sections";
import { ConnectionLost } from "./desk-states";
import { DeskStrip } from "./desk-strip";
import { DeskUpload } from "./desk-upload";
import { DeskWork } from "./row-actions";
import { DeskFacts } from "./row-reasons";
import { rowButton, useLayerFocus, useRowFocus, useViewFocus } from "./use-desk-focus";
import { useDeskView } from "./use-desk-view";
import { useOpenDoc } from "./use-open-doc";
import { useRetryFocus } from "./use-retry-focus";
import { useRowActions } from "./use-row-actions";

/** OPERATOR: the desk. Three sections of grouped rows; a row opens in place (Slice 29). */
export function Desk() {
  const { t } = useI18n();
  const desk = useDesk();
  const retry = useRetryFocus(desk);
  const now = useNow();
  const [url, setUrl] = useUrlState();
  const [layer, setLayer] = useState<Layer>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [said, say] = useState("");
  const envelopes = useEnvelopes();

  const rows = desk.data ?? [];
  const state = desk.data ? "ready" : desk.isError ? "failed" : "loading";
  /** The refresh failed: the list stays, and nothing that would be sent is started from it. */
  const stale = desk.isError && desk.data !== undefined;
  const uploadBlocked = stale || state === "loading";
  const listed = shownRows(rows, now);
  const doc = useOpenDoc(url, desk, listed);
  const docId = doc.id;
  const openId = doc.full ? null : docId;
  const chosen = url.get("p");
  const view = useDeskView({ listed, linked: doc.linked, openId, chosen, now });
  const { groups, period, isOpen } = view;
  const holds = (g: Group, id: string | null) => g.rows.some((r) => r.id === id);

  /** The row the dialogs and single keys act on: the open one, never one read by id. */
  const row = doc.linked;
  // The full screen may know a fresher status than the list.
  const status = doc.full && doc.detail.data?.id === row?.id ? doc.detail.data?.status : undefined;
  const sizde = groups.filter((g) => isSizde(g.key)).flatMap((g) => g.rows.map((r) => r.id));
  const index = docId ? sizde.indexOf(docId) : -1;

  const [showLayer, forgetOpener] = useLayerFocus(layer, setLayer);
  const focusRow = useRowFocus();
  const { toGroups, toMain, setHead } = useViewFocus(doc.full, doc.detail.data !== undefined);

  const open = (r: DeskRow) => {
    view.openGroupOf(r);
    focusRow(r.id);
    setUrl({ doc: r.id, open: null }, true);
  };

  const work = useRowActions({
    desk,
    url,
    setUrl,
    row,
    status,
    stale,
    inPeriod: view.inPeriod,
    // The question takes the focus itself.
    onAsk: (r) => {
      forgetOpener();
      focusRow(null);
      setUploadOpen(false);
      view.openGroupOf(r);
      setUrl({ doc: r.id, open: null }, true);
    },
    onDiscarded: (next) => {
      const job = listed.find((r) => r.id === next);
      if (job) return open(job);
      toGroups.current = true;
      setUrl({ doc: null, open: null }, true);
    },
    say,
    words: { submitted: t.desk.band.submitted, closed: t.desk.band.closed },
  });

  const toggleRow = (id: string) => {
    if (work.held()) return;
    work.leave();
    view.pinGroupOf(id);
    const closing = id === docId;
    if (closing && view.lifted) toGroups.current = true;
    focusRow(closing && view.lifted ? null : id);
    setUrl({ doc: closing ? null : id, open: null }, true);
  };
  const toggleGroup = (g: Group) => {
    if (work.held()) return;
    const next = !isOpen(g);
    view.setOpen(g.key, next);
    if (!next && holds(g, openId)) {
      work.leave();
      toGroups.current = view.lifted;
      setUrl({ doc: null }, true);
    }
  };
  const show = (r: DeskRow) => {
    if (work.held()) return;
    work.leave();
    open(r);
  };
  /** A range the operator chooses closes an open closed row with it. */
  const chooseRange = (range: ClosedRange) => {
    if (work.held()) return;
    view.chooseRange(range);
    const closed = CLOSED_STATUSES as readonly DocumentStatus[];
    if (doc.linked && closed.includes(doc.linked.status)) {
      work.leave();
      focusRow(null);
      setUrl({ doc: null, open: null }, true);
    }
  };
  const choosePeriod = (p: string | null) => {
    if (work.held()) return;
    work.leave();
    setUrl({ p, doc: null, open: null }, true);
  };
  const allPeriods = () => {
    if (work.held()) return;
    toGroups.current = true;
    choosePeriod(null);
  };
  const back = () => {
    if (doc.full && doc.linked && listed.some((r) => r.id === docId)) {
      focusRow(docId);
      setUrl({ open: null }, true);
    } else if (doc.full) {
      toMain.current = true;
      setUrl({ doc: null, open: null }, true);
    } else if (openId) {
      toggleRow(openId);
    }
  };
  const go = (i: number) => {
    const id = sizde[i];
    if (!id) return;
    setUrl({ doc: id, open: "1" }, true);
    // The button that was pressed has nowhere left to go.
    if (i === 0 || i === sizde.length - 1) setHead("head");
  };
  const move = (dir: 1 | -1) => {
    if (doc.full) {
      if (index >= 0) go(index + dir);
      return;
    }
    const ids = [...document.querySelectorAll<HTMLElement>(".sv-desk [data-row]")].map(
      (el) => el.dataset.row ?? "",
    );
    const at = (document.activeElement as HTMLElement | null)?.dataset.row ?? docId;
    const id = moveSelection(ids, at, dir);
    if (id) rowButton(id)?.focus();
  };
  const doNextJob = () => {
    const job = nextJob(view.inPeriod, docId);
    if (job) show(job);
    else say(chosen ? t.desk.nextJobNone.month : t.desk.nextJobNone.all);
  };
  const openFull = (id: string, on: "head" | "fix" = "head") => {
    if (work.held()) return;
    work.leave();
    setHead(on);
    setUrl({ doc: id, open: "1" });
  };
  const edit = () => {
    if (doc.full) document.querySelector<HTMLElement>(".full #fix [data-fix]")?.focus();
    else if (row) openFull(row.id, "fix");
  };
  const find = () => {
    if (!work.held()) showLayer("palette");
  };

  const onSaved = (saved: DocumentDetail) => {
    const c = t.documents.correction;
    say(
      saved.status === "QUARANTINED" && saved.quarantineReason
        ? c.stillQuarantined(t.labels.reason[saved.quarantineReason].label)
        : c.passed,
    );
    setHead("head");
  };

  useKeymap(
    deskKeyAction({
      layer,
      setLayer: (next) => (next === "palette" ? find() : showLayer(next)),
      uploadOpen,
      setUploadOpen,
      uploadBlocked,
      asking: !doc.full && work.ask !== null && work.ask.docId === openId,
      cancelAsk: work.cancel,
      askSubmit: work.askSubmit,
      askDiscard: work.askDiscard,
      held: work.held,
      full: doc.full,
      openId,
      back,
      move,
      periods: periodsOf(listed),
      period,
      choosePeriod,
      doNextJob,
      edit,
    }),
  );

  const lost = stale && <ConnectionLost since={desk.dataUpdatedAt} now={now} onRetry={retry} />;
  const upload = (
    <DeskUpload
      open={uploadOpen}
      disabled={uploadBlocked}
      onToggle={(next) => {
        if (!work.held()) setUploadOpen(next);
      }}
      onUploaded={(uploaded) => {
        setUploadOpen(false);
        say(t.documents.upload.done);
        work.leave();
        focusRow(uploaded.id);
        setUrl({ doc: uploaded.id, open: null, p: null }, true);
      }}
      onExisting={(id) => {
        setUploadOpen(false);
        work.leave();
        // Its row if the list carries it, the full screen's heading if not.
        focusRow(id);
        setHead("head");
      }}
    />
  );
  return (
    <div className="app" data-detail={doc.full ? "" : undefined}>
      {doc.full ? (
        <Frame onFind={find} onHelp={() => showLayer("help")}>
          <DeskFull
            open={doc}
            notice={lost}
            offline={stale}
            nav={index >= 0 ? { index, total: sizde.length, go } : null}
            onBack={back}
            onSubmit={work.askSubmit}
            onDiscard={work.askDiscard}
            onResend={() => showLayer("resend")}
            onSaved={onSaved}
          />
        </Frame>
      ) : (
        <>
          <DeskStrip
            period={period}
            periods={periodsOf(listed)}
            envelopes={envelopes.data ?? []}
            onPeriod={choosePeriod}
            onFind={find}
            held={work.held}
          />
          <main id="main" tabIndex={-1}>
            <section className="sv-desk" aria-label={t.desk.listLabel}>
              <DeskFacts value={{ rows: listed, envelopes: envelopes.data ?? [] }}>
                <DeskWork value={work}>
                  <DeskSections
                    state={state}
                    notice={lost}
                    done={work.discarded ? t.desk.ask.discarded : ""}
                    upload={upload}
                    groups={groups}
                    isOpen={isOpen}
                    openId={openId}
                    now={now}
                    range={view.range}
                    onRange={chooseRange}
                    undated={view.undated}
                    onAllPeriods={allPeriods}
                    onRetry={retry}
                    onToggleGroup={toggleGroup}
                    onToggleRow={toggleRow}
                    onOpen={openFull}
                  />
                </DeskWork>
              </DeskFacts>
            </section>
          </main>
        </>
      )}
      <div className="visually-hidden" role="status" aria-live="polite">
        {said}
      </div>
      <DeskLayers
        layer={layer}
        setLayer={showLayer}
        rows={listed}
        row={row}
        submittable={work.submittable}
        discardable={work.discardable}
        uploadBlocked={uploadBlocked}
        askSubmit={work.askSubmit}
        askDiscard={work.askDiscard}
        show={show}
        choosePeriod={choosePeriod}
        upload={() => {
          if (work.held()) return;
          if (doc.full) back();
          setUploadOpen(true);
        }}
        nextJob={doNextJob}
        onResent={(docId, link) => {
          work.resent(docId, link);
          say(t.desk.resendDialog.done);
          focusRow(null);
          setUrl({ open: null }, true);
        }}
      />
    </div>
  );
}
