import { useEffect } from "react";
import { type ErrorCode, errorCodeOf } from "../../api-error";
import { useI18n } from "../../i18n/provider";
import { useRefreshAdmin } from "../../queries/admin";
import { SvButton } from "../../ui/savak";
import type { AdminOpen } from "./use-admin-open";

/** Nothing came back that says whether the work was done. */
const UNANSWERED: ErrorCode[] = ["NETWORK", "UNEXPECTED"];
/** These are said under their field, not beside the buttons. */
const ON_A_FIELD: ErrorCode[] = [
  "DEPARTMENT_ALREADY_EXISTS",
  "BACKUP_SAME_AS_PRIMARY",
  "EMAIL_ALREADY_EXISTS",
];

type Texts = {
  running: string;
  noAnswer: string;
  /** Refusals that mean someone else got there first: the step can then only be closed. */
  meanwhile: Partial<Record<ErrorCode, string>>;
};

/**
 * How one step's request stands. While it runs, and after it got no answer, the rest of the screen
 * holds still; the focus follows what is left to press.
 */
export function useStepState(
  admin: AdminOpen,
  section: string,
  request: { isPending: boolean; error: unknown },
  texts: Texts,
) {
  const { t } = useI18n();
  const running = request.isPending;
  const code = !running && request.error ? errorCodeOf(request.error) : null;
  const noAnswer = code !== null && UNANSWERED.includes(code);
  const meanwhile = code === null ? undefined : texts.meanwhile[code];
  const stopped = meanwhile !== undefined;

  const { hold, focus } = admin;
  const frozen = running || noAnswer;
  useEffect(() => {
    hold(frozen, running);
    return () => hold(false, false);
  }, [frozen, running, hold]);
  useEffect(() => {
    if (code === null || ON_A_FIELD.includes(code)) return;
    focus(`${section}:${noAnswer ? "refresh" : stopped ? "cancel" : "main"}`);
  }, [code, noAnswer, stopped, section, focus]);

  const status = () => {
    if (running) return { tone: "sv-soft", text: texts.running };
    if (code === null || ON_A_FIELD.includes(code)) return null;
    if (noAnswer) return { tone: "sv-stop", text: texts.noAnswer };
    return { tone: "sv-stop", text: meanwhile ?? t.labels.errors[code].what };
  };
  return {
    running,
    noAnswer,
    locked: frozen || stopped,
    /** Nothing typed here can still be saved: leaving drops it without asking. */
    spent: noAnswer || stopped,
    status: status(),
  };
}

/** Tells the screen what a form holds that is not saved, and which field to go back to. */
export function useUnsaved(admin: AdminOpen, count: number, field: string) {
  const { report } = admin;
  useEffect(() => {
    report(count, field);
    return () => report(0, "");
  }, [count, field, report]);
}

export function StepStatus({ status }: { status: { tone: string; text: string } | null }) {
  return (
    <span className="sv-adm-status" role="status">
      {status && <span className={status.tone}>{status.text}</span>}
    </span>
  );
}

/**
 * The buttons of a confirmation or a form, with what became of them beside them. Without an answer
 * there is one way out: ask for everything again.
 */
export function StepBar({
  admin,
  section,
  state,
  main,
  mainDisabled = false,
  onMain,
}: {
  admin: AdminOpen;
  section: string;
  state: ReturnType<typeof useStepState>;
  main: string;
  mainDisabled?: boolean;
  /** Left out in a form, where the main button submits. */
  onMain?: () => void;
}) {
  const { t } = useI18n();
  const refresh = useRefreshAdmin();
  return (
    <div className="sv-adm-bar">
      {state.noAnswer ? (
        <SvButton
          data-focus={`${section}:refresh`}
          onClick={() => {
            refresh();
            admin.close();
            admin.focus("admin:title");
          }}
        >
          {t.admin.refresh}
        </SvButton>
      ) : (
        <>
          <SvButton
            type={onMain ? "button" : "submit"}
            data-focus={`${section}:main`}
            disabled={state.locked || mainDisabled}
            onClick={onMain}
          >
            {main}
          </SvButton>
          <SvButton
            tone="light"
            data-focus={`${section}:cancel`}
            disabled={state.running}
            onClick={() => admin.back()}
          >
            {t.common.actions.cancel.label}
          </SvButton>
        </>
      )}
      <StepStatus status={state.status} />
    </div>
  );
}
