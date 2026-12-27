import { type RefObject, useEffect, useId, useLayoutEffect, useRef } from "react";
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

/**
 * Reddet and Onayla with the approver's role under them; a press asks in the same place
 * (docs/DESIGN.md §8.4, §9.2). `expired` closes both and drops an open question (K3). There is no
 * keyboard shortcut: a decision is never one key away.
 */
export function DecisionArea({
  decide,
  asking,
  setAsking,
  amount,
  role,
  expired,
}: {
  decide: Decide;
  asking: Decision | null;
  setAsking: (asking: Decision | null) => void;
  amount: string;
  role: ApprovalView["approverRole"];
  expired: boolean;
}) {
  const { t } = useI18n();
  const a = t.approval;
  const reject = useRef<HTMLButtonElement>(null);
  const approve = useRef<HTMLButtonElement>(null);
  const ended = useRef<HTMLParagraphElement>(null);
  const hadFocus = useRef(false);

  // Runs after every commit: the question that just left has said whether the focus was in it, and
  // only then does the sentence of an ended window take it.
  useLayoutEffect(() => {
    if (expired && hadFocus.current) ended.current?.focus({ preventScroll: true });
    hadFocus.current = false;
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
        hadFocus={hadFocus}
      />
    );
  return (
    <div className="sv-ap-decision">
      <div className="sv-ap-buttons">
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
      </div>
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

/** The question in place of the buttons: focus starts on Vazgeç, Esc leaves (AC27.12). */
function Question({
  decision,
  decide,
  amount,
  onLeave,
  hadFocus,
}: {
  decision: Decision;
  decide: Decide;
  amount: string;
  onLeave: () => void;
  hadFocus: RefObject<boolean>;
}) {
  const { t } = useI18n();
  const q = t.approval.ask;
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const { isPending } = decide;

  // The cleanup runs while the question is still on the page. A request on its way has disabled the
  // focused button, so the focus is on the body although it was here.
  useLayoutEffect(() => {
    const question = box.current;
    return () => {
      const at = document.activeElement;
      hadFocus.current = question?.contains(at) || (isPending && at === document.body);
    };
  }, [isPending, hadFocus]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || isPending) return;
      e.preventDefault();
      onLeave();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isPending, onLeave]);

  // Both buttons are disabled while the request runs and lose the focus; an error gives it back.
  useEffect(() => {
    if (decide.isError && document.activeElement === document.body)
      main.current?.focus({ preventScroll: true });
  }, [decide.isError]);

  return (
    <div
      ref={box}
      className="sv-ap-question"
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
    >
      <h2 id={`${id}-title`}>{q[decision].title}</h2>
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
        <SvButton autoFocus size="decision" tone="light" disabled={isPending} onClick={onLeave}>
          {t.common.actions.cancel.label}
        </SvButton>
      </div>
      <p className="sv-ap-sending" role="status">
        {isPending && q.sending}
      </p>
    </div>
  );
}
