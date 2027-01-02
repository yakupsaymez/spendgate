import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { DeskRow } from "../../../contracts/desk";
import type { DocumentStatus } from "../../../contracts/documents";
import { canSubmit } from "../../../domain/budget";
import { canDiscard } from "../../../domain/document";
import { errorCodeOf, isUnanswered } from "../../api-error";
import { detailKey, useDiscard, useSubmit } from "../../queries/documents";
import { nextJob, submitStateOf } from "./desk-groups";
import type { BandLink } from "./link-block";
import { rowButton } from "./use-desk-focus";
import { useLinkLock } from "./use-link-lock";

/** The question open in a document's row. */
export type Ask = {
  docId: string;
  kind: "submit" | "discard";
  /** An expired document is submitted again, and the question says so. */
  again: boolean;
  /** What opens once this one is discarded. */
  next: string | null;
  /** What had the focus when it was asked. */
  opener: HTMLElement | null;
};

type Options = {
  desk: { refetch: () => Promise<{ data?: readonly DeskRow[]; isError: boolean }> };
  url: URLSearchParams;
  setUrl: (patch: Record<string, string | null>, replace?: boolean) => void;
  /** The linked row: the open one, or the full screen's. */
  row: DeskRow | null;
  /** The full screen's fresher status. */
  status: DocumentStatus | undefined;
  stale: boolean;
  /** The rows of the period shown, for the next job. */
  inPeriod: readonly DeskRow[];
  /** Brings the asked row onto the list, open. */
  onAsk: (row: DeskRow) => void;
  onDiscarded: (next: string | null) => void;
  say: (text: string) => void;
  words: { submitted: string; closed: string };
};

/**
 * Submit, discard and the one-time link, kept above the rows: a document that moves to another
 * group takes its question, its unanswered sentence and its links with it.
 */
export function useRowActions(o: Options) {
  const qc = useQueryClient();
  const [ask, setAsk] = useState<Ask | null>(null);
  /** Found submitted after an unanswered request: its link is gone. */
  const [lostId, setLostId] = useState<string | null>(null);
  const [discarded, setDiscarded] = useState(false);
  const current = useRef(ask);
  current.current = ask;
  const submit = useSubmit(ask?.docId ?? "");
  const discard = useDiscard(ask?.docId ?? "");
  const running = ask?.kind === "discard" ? discard : submit;
  const pending = submit.isPending || discard.isPending;
  const code = ask && running.isError ? errorCodeOf(running.error) : null;
  const sending = pending ? (ask?.docId ?? null) : null;
  const lock = useLinkLock({ url: o.url, setUrl: o.setUrl, sending });

  const { row, stale } = o;
  const status = o.status ?? row?.status;
  const submittable = row !== null && submitStateOf(row, { stale, status }).kind === "ready";
  const discardable =
    row !== null &&
    status !== undefined &&
    !stale &&
    canDiscard({ status, quarantineReason: row.quarantineReason });

  const drop = () => {
    setAsk(null);
    submit.reset();
    discard.reset();
  };

  /** The only way a question is opened: row, full screen, key and palette alike. */
  const begin = (kind: Ask["kind"]) => {
    const may = kind === "submit" ? submittable : discardable;
    if (!row || !status || lock.held() || !may) return false;
    const job = kind === "discard" ? nextJob(o.inPeriod, row.id)?.id : undefined;
    drop();
    lock.forget();
    setLostId(null);
    setDiscarded(false);
    setAsk({
      docId: row.id,
      kind,
      again: status === "EXPIRED",
      next: job && job !== row.id ? job : null,
      opener: document.activeElement as HTMLElement | null,
    });
    o.onAsk(row);
    return true;
  };

  const focusBack = (asked: Ask) => {
    const { opener } = asked;
    const back =
      opener?.isConnected && opener.tagName === "BUTTON"
        ? opener
        : document.querySelector<HTMLElement>(`.sv-desk [data-ask="${asked.kind}"]:enabled`);
    (back ?? rowButton(asked.docId))?.focus();
  };

  const done = (asked: Ask) => {
    drop();
    setDiscarded(true);
    o.onDiscarded(asked.next);
  };

  const confirm = () => {
    if (!ask) return;
    const asked = ask;
    if (asked.kind === "discard") {
      discard.mutate(undefined, { onSuccess: () => done(asked) });
      return;
    }
    submit.mutate(undefined, {
      onSuccess: (res) => {
        // The link leaves the mutation cache at once; only the row keeps it, in memory.
        drop();
        lock.show(asked.docId, res.links as readonly BandLink[], null);
        o.say(o.words.submitted);
      },
    });
  };

  /** "Listeyi yenile": what happened to an unanswered request is read back, never sent again. */
  const refresh = async () => {
    if (!ask) return;
    const asked = ask;
    void qc.invalidateQueries({ queryKey: detailKey(asked.docId) });
    void qc.invalidateQueries({ queryKey: ["envelopes"] });
    const res = await o.desk.refetch();
    // Still no list, or the operator has already left the question.
    if (res.isError || current.current !== asked) return;
    const now = res.data?.find((r) => r.id === asked.docId)?.status;
    if (asked.kind === "discard" && now === "DISCARDED") return done(asked);
    flushSync(() => {
      drop();
      if (asked.kind === "submit" && now === "RESERVED") setLostId(asked.docId);
    });
    // Still to be done: back to its button. Done: to the row.
    if (now && canSubmit({ status: now })) focusBack({ ...asked, opener: null });
    else rowButton(asked.docId)?.focus();
  };

  return {
    ask,
    code,
    pending,
    stale,
    lostId,
    discarded,
    link: lock.shown,
    held: lock.held,
    submittable,
    discardable,
    askSubmit: () => begin("submit"),
    askDiscard: () => begin("discard"),
    confirm,
    refresh: () => void refresh(),
    cancel: () => {
      if (!ask || pending) return;
      const asked = ask;
      flushSync(drop);
      focusBack(asked);
    },
    /** The open row is being left: what was only asked goes, what got no answer stays. */
    leave: () => {
      setLostId(null);
      setDiscarded(false);
      if (!isUnanswered(code)) drop();
      lock.forget();
    },
    resent: (docId: string, link: BandLink) => {
      drop();
      lock.show(docId, [link], link.role);
    },
    copied: lock.copied,
    copyFailed: lock.failed,
    closeLink: () => {
      const id = lock.shown?.docId;
      flushSync(lock.close);
      if (id) rowButton(id)?.focus();
      o.say(o.words.closed);
    },
  };
}

export type RowActionsState = ReturnType<typeof useRowActions>;
