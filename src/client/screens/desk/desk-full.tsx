import "./desk-full.css";
import type { ReactNode } from "react";
import type { DocumentDetail } from "../../api";
import { useI18n } from "../../i18n/provider";
import { Button } from "../../ui/controls";
import { Loading } from "../../ui/notice";
import { SvButton } from "../../ui/savak";
import { DocPane } from "./pane";
import type { useOpenDoc } from "./use-open-doc";

type Nav = { index: number; total: number; go: (index: number) => void };

/**
 * One document, full screen, as the pane showed it (until Slice 32). The counter and ‹ › walk the
 * operator's own documents only. A document read by id is read only.
 */
export function DeskFull({
  open,
  nav,
  onBack,
  onSubmit,
  onDiscard,
  onResend,
  onSaved,
  notice,
  offline,
}: {
  /** The list's "Bağlantı kesildi", above the document too. */
  notice: ReactNode;
  offline: boolean;
  open: ReturnType<typeof useOpenDoc>;
  nav: Nav | null;
  onBack: () => void;
  onSubmit: () => void;
  onDiscard: () => void;
  onResend: () => void;
  onSaved: (doc: DocumentDetail) => void;
}) {
  const { t, lang } = useI18n();
  const { detail, row, linked } = open;

  const retry = () => {
    // The button leaves with the error: the focus goes to "← Masa" first.
    document.getElementById("full-back")?.focus();
    void detail.refetch();
  };
  let body: ReactNode;
  if (row && detail.data?.id === row.id) {
    body = (
      <DocPane
        key={`${row.id}:${detail.data.audit.length}:${lang}`}
        row={row}
        doc={detail.data}
        readOnly={!linked}
        offline={offline}
        onSubmit={onSubmit}
        onDiscard={onDiscard}
        onResend={onResend}
        onSaved={onSaved}
      />
    );
  } else if (open.missing) body = <p className="empty">{t.desk.full.missing}</p>;
  else if (detail.isError || open.departmentsFailed) {
    body = (
      <div className="full-error">
        <p role="alert">{t.desk.detail.notLoaded}</p>
        <SvButton onClick={retry}>{t.desk.detail.retry}</SvButton>
      </div>
    );
  } else body = <Loading />;

  return (
    <section className="full" aria-label={t.desk.paneLabel}>
      <div className="full-nav">
        <Button id="full-back" small kbd="Esc" onClick={onBack}>
          ← {t.desk.full.back}
        </Button>
        {nav && (
          <>
            <span className="mute">{t.desk.full.position(nav.index + 1, nav.total)}</span>
            <Button
              small
              kbd="K"
              aria-label={t.common.actions.previous.label}
              disabled={nav.index <= 0}
              onClick={() => nav.go(nav.index - 1)}
            >
              ‹
            </Button>
            <Button
              small
              kbd="J"
              aria-label={t.common.actions.next.label}
              disabled={nav.index >= nav.total - 1}
              onClick={() => nav.go(nav.index + 1)}
            >
              ›
            </Button>
          </>
        )}
      </div>
      {notice && <div className="sv-full-alert">{notice}</div>}
      {body}
    </section>
  );
}
