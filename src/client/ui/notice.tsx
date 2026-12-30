import type { ReactNode } from "react";
import type { ErrorCode } from "../api-error";
import { useI18n } from "../i18n/provider";
import { CheckGlyph, ClockGlyph, StopGlyph } from "./glyphs";

type Problem = { what: string; fix: string };

/** What happened + how to fix it; announced immediately (role="alert"). */
export function ProblemNotice({ problem }: { problem: Problem }) {
  return (
    <div className="notice notice--problem" role="alert">
      <StopGlyph />
      <p>
        <strong>{problem.what}</strong> {problem.fix}
      </p>
    </div>
  );
}

export function ErrorNotice({ code }: { code: ErrorCode }) {
  const { t } = useI18n();
  return <ProblemNotice problem={t.labels.errors[code]} />;
}

/** Outcome of the user's own action; polite live region. */
export function DoneNotice({ children }: { children: string }) {
  return (
    <div className="notice" role="status">
      <CheckGlyph />
      <p>{children}</p>
    </div>
  );
}

/** A fixed note about a deadline Savak does not track; not live, read with the page. */
export function DeadlineNotice({ lines }: { lines: readonly [string, string] }) {
  return (
    <div className="notice" role="note">
      <ClockGlyph />
      <div>
        <p>{lines[0]}</p>
        <p>{lines[1]}</p>
      </div>
    </div>
  );
}

/** A standing problem of the document (not of the user's last action); read with the page. */
export function StopNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="notice notice--problem" role="note">
      <StopGlyph />
      <div>
        <strong>{title}</strong>
        {children}
      </div>
    </div>
  );
}

export function Loading() {
  const { t } = useI18n();
  return (
    <p className="mute" role="status">
      {t.common.loading}
    </p>
  );
}
