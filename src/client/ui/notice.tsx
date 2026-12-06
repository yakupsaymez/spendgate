import type { ErrorCode } from "../api-error";
import { useI18n } from "../i18n/provider";
import { MarkGlyph } from "./glyphs";

type Problem = { what: string; fix: string };

/** What happened + how to fix it; announced immediately (role="alert"). */
export function ProblemNotice({ problem }: { problem: Problem }) {
  return (
    <div className="notice notice--problem" role="alert">
      <MarkGlyph mark="problem" />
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
    <div className="notice notice--done" role="status">
      <MarkGlyph mark="done" />
      <p>{children}</p>
    </div>
  );
}

export function Loading() {
  const { t } = useI18n();
  return (
    <p className="muted" role="status">
      {t.common.loading}
    </p>
  );
}
