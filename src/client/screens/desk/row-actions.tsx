import "./row-actions.css";
import { createContext, type ReactNode, useContext, useEffect, useId, useRef } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { canDiscard } from "../../../domain/document";
import { isUnanswered } from "../../api-error";
import { useI18n } from "../../i18n/provider";
import { SvButton } from "../../ui/savak";
import { submitStateOf, verbOf } from "./desk-groups";
import { LinkBlock } from "./link-block";
import type { Ask, RowActionsState } from "./use-row-actions";

export const DeskWork = createContext<RowActionsState | null>(null);

/**
 * The question in place of the row's buttons (docs/DESIGN.md §8.4): the focus starts on Vazgeç, and
 * an answer takes the question's own place, so the buttons never move.
 */
function Question({ ask, work }: { ask: Ask; work: RowActionsState }) {
  const { t } = useI18n();
  const a = t.desk.ask;
  const words = ask.kind === "discard" ? a.discard : ask.again ? a.resubmit : a.submit;
  const id = useId();
  const main = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const { code, pending } = work;
  const unanswered = isUnanswered(code);

  // Also when the row moved to another group and this was drawn anew.
  useEffect(() => {
    const target = code ? main.current : cancel.current;
    target?.focus();
    target?.scrollIntoView({ block: "nearest" });
  }, [code]);

  const error = code && !unanswered ? t.labels.errors[code] : null;
  return (
    <section className="sv-ask" aria-labelledby={id}>
      <div className="sv-ask-text">
        <div className={code ? "sv-ask-question sv-ask-question--answered" : "sv-ask-question"}>
          <p id={id}>{words.question}</p>
          {ask.kind === "submit" && <p>{(ask.again ? a.resubmit : a.submit).note}</p>}
          <p className="sv-stop">{words.final}</p>
        </div>
        {code && (
          <p className="sv-stop" role="alert">
            {error ? `${error.what} ${error.fix}` : words.noAnswer}
          </p>
        )}
      </div>
      <div className="sv-ask-acts">
        <SvButton
          ref={main}
          size="small"
          disabled={pending}
          onClick={unanswered ? work.refresh : work.confirm}
        >
          {unanswered ? a.refresh : words.ok}
        </SvButton>
        <SvButton ref={cancel} size="small" tone="light" disabled={pending} onClick={work.cancel}>
          {t.common.actions.cancel.label}
        </SvButton>
        <p className="sv-soft" role="status">
          {pending && words.sending}
        </p>
      </div>
    </section>
  );
}

/** "Onaya sun…" and "Elden çıkar…" where the document allows them; `open` is "Belgeyi aç". */
function Buttons({ row, work, open }: { row: DeskRow; work: RowActionsState; open: ReactNode }) {
  const { t } = useI18n();
  const state = submitStateOf(row, { stale: work.stale });
  const submit =
    state.kind === "ready" || (state.kind === "stopped" && state.block.kind === "OFFLINE");
  const discard = canDiscard(row);
  // The one way out of a dead end is ink; beside another way it is light (§7, rule 13).
  const only = verbOf(row) === "discard" || verbOf(row) === "ask";
  return (
    <>
      {work.stale && (submit || discard) && (
        <p className="sv-stop">{submit ? t.desk.states.noSubmit : t.desk.states.noDiscard}</p>
      )}
      <div className="sv-acts">
        {submit && (
          <SvButton size="small" data-ask="submit" disabled={work.stale} onClick={work.askSubmit}>
            {row.status === "EXPIRED" ? t.desk.ask.resubmit.open : t.desk.ask.submit.open}
          </SvButton>
        )}
        {discard && (
          <SvButton
            size="small"
            tone={only ? "ink" : "light"}
            data-ask="discard"
            disabled={work.stale}
            onClick={work.askDiscard}
          >
            {t.desk.ask.discard.open}
          </SvButton>
        )}
        {open}
      </div>
    </>
  );
}

/** The foot of an open row: its links, its question, or its buttons. */
export function RowActions({ row, open }: { row: DeskRow; open: ReactNode }) {
  const work = useContext(DeskWork);
  if (!work) return null;
  if (work.link?.docId === row.id) {
    return (
      <LinkBlock
        shown={work.link}
        onCopied={work.copied}
        onFailed={work.copyFailed}
        onClose={work.closeLink}
      />
    );
  }
  if (work.ask?.docId === row.id) return <Question ask={work.ask} work={work} />;
  return <Buttons row={row} work={work} open={open} />;
}
