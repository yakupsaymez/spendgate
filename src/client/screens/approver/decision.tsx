import { type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { ApprovalView } from "../../api";
import { type ErrorCode, errorCodeOf } from "../../api-error";
import type { Dictionary } from "../../i18n/dictionary";
import { useI18n } from "../../i18n/provider";
import type { Decision, useDecide } from "../../queries/budget";
import { SvButton } from "../../ui/savak";

type Decide = ReturnType<typeof useDecide>;

/** No answer, or one that is not the server's own: the decision may have been recorded (AC27.7). */
export const isUnanswered = (code: ErrorCode | null) => code === "NETWORK" || code === "UNEXPECTED";

/** What stopped the decision; the question stays open and the same button tries again. */
function refusal(code: ErrorCode, t: Dictionary): string {
  const a = t.approval;
  if (isUnanswered(code)) return a.ask.noAnswer;
  if (code === "RATE_LIMITED") return a.tooMany;
  const { what, fix } = t.labels.errors[code];
  return `${what} ${fix}`;
}

/** The part of the page that just left with the focus in it, until `DecisionArea` has read it. */
export type LostFocus = RefObject<HTMLElement | null>;

/**
 * For each part the window's end takes away (ADR-0028 §14): it writes itself into `lost` when it
 * leaves with the focus in it. The cleanup runs while the part is still on the page. A part takes
 * back only its own mark: another may leave in the same commit, and StrictMode runs the cleanup once
 * right after the part came. `sending`: the request has disabled the focused button, so the focus is
 * on the body although it was here.
 */
export function useLostFocus(
  part: RefObject<HTMLElement | null>,
  lost: LostFocus,
  sending = false,
) {
  useLayoutEffect(() => {
    const here = part.current;
    if (lost.current === here) lost.current = null;
    return () => {
      const at = document.activeElement;
      if (here?.contains(at) || (sending && at === document.body)) lost.current = here;
    };
  }, [part, lost, sending]);
}

/**
 * A class on the root element while `on`: the page's own scrolling is styled there (approver.css).
 * Each part has a class of its own, so one that leaves does not take another's away.
 */
export function useRootClass(name: string, on: boolean) {
  useLayoutEffect(() => {
    if (!on) return;
    const { classList } = document.documentElement;
    classList.add(name);
    return () => classList.remove(name);
  }, [name, on]);
}

/**
 * Where the question is asked (docs/DESIGN.md §10.2): in the page from 768 px on, on the phone in a
 * sheet over it, and `covered` while the phone's invoice viewer lies over both.
 */
export type Place = "page" | "sheet" | "covered";

/**
 * Reddet and Onayla with the approver's role under them; a press asks in the same place, or in the
 * phone's sheet with `summary` in it (docs/DESIGN.md §8.4, §9.2). `expired` closes both and drops an
 * open question (K3). There is no keyboard shortcut: a decision is never one key away.
 */
export function DecisionArea({
  decide,
  asking,
  setAsking,
  amount,
  role,
  expired,
  lost,
  place,
  summary,
}: {
  decide: Decide;
  asking: Decision | null;
  setAsking: (asking: Decision | null) => void;
  amount: string;
  role: ApprovalView["approverRole"];
  expired: boolean;
  lost: LostFocus;
  place: Place;
  summary: ReactNode;
}) {
  const { t } = useI18n();
  const a = t.approval;
  // What the browser scrolls into view, a focused link above all, stops above the phone's bar.
  useRootClass("sv-ap-has-bar", place !== "page");
  const reject = useRef<HTMLButtonElement>(null);
  const approve = useRef<HTMLButtonElement>(null);
  const ended = useRef<HTMLParagraphElement>(null);

  // Runs after every commit, when what just left has said so: only a focus the window's end took
  // away goes to its sentence.
  useLayoutEffect(() => {
    if (expired && lost.current) ended.current?.focus({ preventScroll: true });
    lost.current = null;
  });

  const onLeave = () => {
    const pressed: RefObject<HTMLButtonElement | null> = asking === "reject" ? reject : approve;
    // The buttons are back on the page before one of them takes the focus.
    flushSync(() => {
      setAsking(null);
      decide.reset();
    });
    pressed.current?.focus();
  };

  if (asking !== null && !expired)
    return (
      <Question
        decision={asking}
        decide={decide}
        amount={amount}
        onLeave={onLeave}
        lost={lost}
        place={place}
        summary={summary}
      />
    );
  return (
    <div className="sv-ap-decision">
      {/* The closed buttons are new ones: the old leave before a `disabled` drops their focus. */}
      <Buttons key={String(expired)} lost={lost}>
        <SvButton
          ref={reject}
          size="decision"
          tone="light"
          disabled={expired}
          onClick={() => setAsking("reject")}
        >
          {t.common.actions.reject.label}
        </SvButton>
        <SvButton
          ref={approve}
          size="decision"
          disabled={expired}
          onClick={() => setAsking("approve")}
        >
          {t.common.actions.approve.label}
        </SvButton>
      </Buttons>
      {/* Two lines from the start: the sentence of an ended window needs them (AC27.9). */}
      <div className="sv-ap-said">
        {expired ? (
          <p ref={ended} tabIndex={-1} className="sv-stop" role="alert">
            {a.expired}
          </p>
        ) : (
          <p className="sv-ap-role">{a.yourRole(a.roles[role])}</p>
        )}
      </div>
    </div>
  );
}

function Buttons({ lost, children }: { lost: LostFocus; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLostFocus(box, lost);
  return (
    <div ref={box} className="sv-ap-buttons">
      {children}
    </div>
  );
}

/**
 * The question in place of the buttons: focus starts on Vazgeç, Esc leaves (AC27.12). On the phone
 * it is a sheet over the page (AC28.7): Tab goes round inside and the page behind keeps still. A
 * turned screen changes `place` only, so the question and what stopped it stay.
 */
function Question({
  decision,
  decide,
  amount,
  onLeave,
  lost,
  place,
  summary,
}: {
  decision: Decision;
  decide: Decide;
  amount: string;
  onLeave: () => void;
  lost: LostFocus;
  place: Place;
  summary: ReactNode;
}) {
  const { t } = useI18n();
  const q = t.approval.ask;
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const { isPending } = decide;
  const sheet = place === "sheet";

  useLostFocus(box, lost, isPending);
  useRootClass("sv-ap-asks", sheet);

  useEffect(() => {
    if (place === "covered") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab" && sheet) {
        e.preventDefault();
        const at = document.activeElement;
        const toLast = at === main.current || (at !== cancel.current && e.shiftKey);
        // While the decision is sent both are disabled, and the focus has nowhere to go.
        (toLast ? cancel : main).current?.focus();
      }
      if (e.key !== "Escape" || isPending) return;
      e.preventDefault();
      onLeave();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isPending, onLeave, place, sheet]);

  // A turned screen: the sheet takes a focus that is outside it; back in the page the question may
  // be far from what is on the screen.
  useEffect(() => {
    const here = box.current;
    if (!sheet || !here) return;
    if (!here.contains(document.activeElement)) cancel.current?.focus();
    return () => {
      if (here.isConnected) here.scrollIntoView({ block: "nearest" });
    };
  }, [sheet]);

  // Both buttons are disabled while the request runs and lose the focus; an error gives it back.
  useEffect(() => {
    if (decide.isError && document.activeElement === document.body)
      main.current?.focus({ preventScroll: true });
  }, [decide.isError]);

  return (
    <>
      {sheet && <div className="sv-ap-veil" />}
      <div
        ref={box}
        className="sv-ap-question"
        role="alertdialog"
        aria-modal={sheet || undefined}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
      >
        <h2 id={`${id}-title`}>{q[decision].title}</h2>
        {place !== "page" && summary}
        <p id={`${id}-text`}>
          {decision === "approve" ? (
            q.approve.text(amount)
          ) : (
            <>
              {q.reject.text} <span className="sv-warn">{q.reject.final}</span>
            </>
          )}
        </p>
        {/* The longest error's two lines are kept from the start: the buttons never move (C-7). */}
        <div className="sv-ap-refusal">
          {decide.isError && (
            <p className="sv-stop" role="alert">
              {refusal(errorCodeOf(decide.error), t)}
            </p>
          )}
        </div>
        <div className="sv-ap-buttons">
          <SvButton
            ref={main}
            size="decision"
            disabled={isPending}
            onClick={() => decide.mutate(decision)}
          >
            {t.common.actions[decision].label}
          </SvButton>
          <SvButton
            ref={cancel}
            autoFocus
            size="decision"
            tone="light"
            disabled={isPending}
            onClick={onLeave}
          >
            {t.common.actions.cancel.label}
          </SvButton>
        </div>
        <p className="sv-ap-sending" role="status">
          {isPending && q.sending}
        </p>
      </div>
    </>
  );
}
