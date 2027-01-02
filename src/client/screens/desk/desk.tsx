import { useEffect, useRef, useState } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { canSubmit } from "../../../domain/budget";
import type { DocumentDetail } from "../../api";
import { errorCodeOf } from "../../api-error";
import { formatPeriod } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { useDesk } from "../../queries/documents";
import { useUrlState } from "../../route";
import { ErrorNotice, Loading } from "../../ui/notice";
import { Frame } from "../frame";
import { useKeymap } from "../keys/use-keymap";
import { useNow } from "../use-now";
import { DeskBar } from "./desk-bar";
import { DeskFull } from "./desk-full";
import {
  deskGroups,
  firstOpenGroup,
  type Group,
  type GroupKey,
  isSizde,
  nextJob,
} from "./desk-groups";
import { deskKeyAction, type Layer } from "./desk-keys";
import { DeskLayers } from "./desk-layers";
import { moveSelection, periodsOf, stopOf } from "./desk-model";
import { shownRows } from "./desk-range";
import { DeskSections } from "./desk-sections";
import { type BandLink, LinkBand } from "./link-band";
import { useOpenDoc } from "./use-open-doc";

const rowButton = (id: string) =>
  document.querySelector<HTMLElement>(`.sv-desk [data-row="${id}"]`);

/** OPERATOR: the desk. Three sections of grouped rows; a row opens in place (Slice 29). */
export function Desk() {
  const { t, lang } = useI18n();
  const desk = useDesk();
  const now = useNow();
  const [url, setUrl] = useUrlState();
  const [layer, setLayer] = useState<Layer>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [links, setLinks] = useState<BandLink[] | null>(null);
  const [said, say] = useState("");
  const [head, setHead] = useState<"head" | "fix" | null>(null);
  /** What the operator opened or closed by hand; the rest follows the rules below. */
  const [toggled, setToggled] = useState<Partial<Record<GroupKey, boolean>>>({});
  /** The row that gets the focus, and gets it back when it is drawn anew somewhere else. */
  const refocus = useRef<{ id: string; placed: boolean } | null>(null);
  const focusRow = (id: string | null) => {
    refocus.current = id ? { id, placed: false } : null;
  };

  const rows = desk.data ?? [];
  const listed = shownRows(rows, now);
  const period = url.get("p");
  const shown = period ? listed.filter((r) => r.period === period) : listed;
  const groups = deskGroups(shown);
  const doc = useOpenDoc(url, desk, listed);
  const docId = doc.id;
  const openId = doc.full ? null : docId;
  const first = firstOpenGroup(groups);
  const holds = (g: Group, id: string | null) => g.rows.some((r) => r.id === id);
  const isOpen = (g: Group) => toggled[g.key] ?? (g.key === first || holds(g, openId));

  /** The row the dialogs and single keys act on: the open one, never one read by id. */
  const row = doc.linked;
  const submittable =
    row !== null && canSubmit(row) && row.netMinor !== null && stopOf(row) === null;
  const sizde = groups.filter((g) => isSizde(g.key)).flatMap((g) => g.rows.map((r) => r.id));
  const index = docId ? sizde.indexOf(docId) : -1;

  // A document asked for by address shows whatever period was chosen.
  const hidden = period !== null && row !== null && row.period !== period;
  useEffect(() => {
    if (hidden) setUrl({ p: null }, true);
  }, [hidden, setUrl]);

  // A dialog that closes gives the focus back to what opened it (its removal would drop it).
  const opener = useRef<HTMLElement | null>(null);
  const showLayer = (next: Layer) => {
    if (next && !layer) opener.current = document.activeElement as HTMLElement | null;
    setLayer(next);
  };
  useEffect(() => {
    if (layer !== null) return;
    if (opener.current?.isConnected) opener.current.focus();
    opener.current = null;
  }, [layer]);

  useEffect(() => {
    const want = refocus.current;
    const button = want && rowButton(want.id);
    if (!want || !button) return;
    const at = document.activeElement;
    if (!want.placed || at === document.body) {
      button.focus();
      button.scrollIntoView({ block: "nearest" });
      want.placed = true;
    } else if (at !== button) {
      // The operator has gone elsewhere.
      refocus.current = null;
    }
  });

  // Focus moves to the document only on purpose (open, save): its heading or first fix field.
  useEffect(() => {
    if (!head || !doc.full || !doc.detail.data) return;
    const fix =
      head === "fix" ? document.querySelector<HTMLElement>(".full #fix [data-fix]") : null;
    const target = fix ?? document.getElementById("pn-h");
    if (!target) return;
    target.focus();
    setHead(null);
  });

  const toggleRow = (id: string) => {
    const group = groups.find((g) => holds(g, id));
    // Pinned as it is now, so closing the row does not close its group.
    if (group) setToggled((v) => ({ ...v, [group.key]: isOpen(group) }));
    focusRow(id);
    setUrl({ doc: id === docId ? null : id, open: null }, true);
  };
  const toggleGroup = (g: Group) => {
    const next = !isOpen(g);
    setToggled((v) => ({ ...v, [g.key]: next }));
    if (!next && holds(g, openId)) setUrl({ doc: null }, true);
  };
  const show = (r: DeskRow) => {
    const group = deskGroups(listed).find((g) => holds(g, r.id));
    if (group) setToggled((v) => ({ ...v, [group.key]: true }));
    focusRow(r.id);
    setUrl({ doc: r.id, open: null, p: period && r.period !== period ? null : period }, true);
  };
  const back = () => {
    if (doc.full && doc.linked && listed.some((r) => r.id === docId)) {
      focusRow(docId);
      setUrl({ open: null }, true);
    } else if (doc.full) {
      setUrl({ doc: null, open: null }, true);
      document.getElementById("main")?.focus();
    } else if (openId) {
      toggleRow(openId);
    }
  };
  /** After a submit or a resend the list comes back, with the row that moved. */
  const toList = () => {
    if (!docId) return;
    focusRow(docId);
    if (doc.full) setUrl({ open: null }, true);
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
    const job = nextJob(shown, docId);
    if (job) show(job);
    else say(period ? t.desk.nextJobNone.month : t.desk.nextJobNone.all);
  };
  const openFull = (id: string, on: "head" | "fix" = "head") => {
    setHead(on);
    setUrl({ doc: id, open: "1" });
  };
  const edit = () => {
    if (doc.full) document.querySelector<HTMLElement>(".full #fix [data-fix]")?.focus();
    else if (row) openFull(row.id, "fix");
  };
  const choosePeriod = (p: string | null) => setUrl({ p, doc: null, open: null }, true);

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
      setLayer: showLayer,
      uploadOpen,
      setUploadOpen,
      full: doc.full,
      openId,
      back,
      move,
      periods: periodsOf(listed),
      period,
      choosePeriod,
      row,
      submittable,
      doNextJob,
      edit,
    }),
  );

  const envelope = row
    ? t.desk.envelopeOf(row.departmentName, row.period ? formatPeriod(row.period, lang) : "—")
    : "";
  return (
    <div className="app" data-detail={doc.full ? "" : undefined}>
      <Frame onFind={() => showLayer("palette")} onHelp={() => showLayer("help")}>
        {links && (
          <LinkBand
            links={links}
            onClose={() => {
              setLinks(null);
              say(t.desk.band.closed);
            }}
          />
        )}
        {doc.full ? (
          <DeskFull
            open={doc}
            nav={index >= 0 ? { index, total: sizde.length, go } : null}
            onBack={back}
            onSubmit={() => showLayer("submit")}
            onDiscard={() => showLayer("discard")}
            onResend={() => showLayer("resend")}
            onSaved={onSaved}
          />
        ) : (
          <>
            <DeskBar
              period={period}
              periods={periodsOf(listed)}
              uploadOpen={uploadOpen}
              onPeriod={choosePeriod}
              onNextJob={doNextJob}
              onUploadToggle={setUploadOpen}
              onUploaded={(uploaded) => {
                setUploadOpen(false);
                say(t.documents.upload.done);
                focusRow(uploaded.id);
                setUrl({ doc: uploaded.id, open: null, p: null }, true);
              }}
            />
            <section className="sv-desk" aria-label={t.desk.listLabel}>
              {desk.isPending && <Loading />}
              {desk.isError && <ErrorNotice code={errorCodeOf(desk.error)} />}
              {desk.data &&
                (shown.length === 0 ? (
                  <p className="sv-nothing">{t.desk.empty}</p>
                ) : (
                  <DeskSections
                    groups={groups}
                    isOpen={isOpen}
                    openId={openId}
                    now={now}
                    onToggleGroup={toggleGroup}
                    onToggleRow={toggleRow}
                    onOpen={openFull}
                  />
                ))}
            </section>
          </>
        )}
      </Frame>
      <div className="visually-hidden" role="status" aria-live="polite">
        {said}
      </div>
      <DeskLayers
        layer={layer}
        setLayer={showLayer}
        rows={listed}
        row={row}
        submittable={submittable}
        envelope={envelope}
        show={show}
        choosePeriod={choosePeriod}
        upload={() => {
          if (doc.full) back();
          setUploadOpen(true);
        }}
        nextJob={doNextJob}
        say={say}
        onSent={toList}
        onDiscarded={() => {
          // The button that asked is gone with the document's open state.
          if (doc.full) setHead("head");
          else focusRow(docId);
        }}
        onLinks={setLinks}
      />
    </div>
  );
}
