import { useMemo, useState } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { canSubmit } from "../../../domain/budget";
import { canCorrect, canDiscard } from "../../../domain/document";
import type { DocumentDetail } from "../../api";
import { errorCodeOf } from "../../api-error";
import { departmentLabel } from "../../format/department";
import { correctionsOfAudit, fieldLabel, fieldValue, originalReading } from "../../format/fields";
import { formatMinor } from "../../format/money";
import { formatInstant, formatPeriod } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { fileHref, useCorrect, useDepartments } from "../../queries/documents";
import { Button } from "../../ui/controls";
import { Amount, Code, HandMark, StatusMark } from "../../ui/marks";
import { ErrorNotice } from "../../ui/notice";
import { fromDraft, liveGate, sameDraft, toDraft } from "../correction-draft";
import { modKey } from "../frame";
import { GateChecks, gateChecks } from "../gate-checks";
import { type CellMarks, HeaderSum, LinesTable } from "../lines-table";
import { EinvoiceHead } from "../preview/einvoice-preview";
import { FileSplit } from "../preview/file-preview";
import { SignatureNote, TestRootMark } from "../preview/signature";
import { Correction } from "./correction";
import { DeliveryNotice } from "./delivery";
import { stopOf } from "./desk-model";
import { detailFacts, isXml, XmlCauses, XmlDepartmentFix } from "./einvoice";
import { PaneSide } from "./pane-side";
import { Precheck, StopText } from "./precheck";

export type PaneNav = { index: number; total: number; prev: () => void; next: () => void };

/**
 * The selected document, always open (DESIGN §6.8–§6.10). Mount it keyed by id, audit length and
 * language, so a correction draft never leaks into another document or survives a save.
 */
export function DocPane({
  row,
  doc,
  nav,
  onBack,
  onSubmit,
  onDiscard,
  onResend,
  onSaved,
}: {
  row: DeskRow;
  doc: DocumentDetail;
  nav: PaneNav;
  onBack: () => void;
  onSubmit: () => void;
  onDiscard: () => void;
  onResend: () => void;
  onSaved: (doc: DocumentDetail) => void;
}) {
  const { t, lang } = useI18n();
  const departments = useDepartments();
  const correct = useCorrect(doc.id);
  const p = t.documents.pane;
  const { fields } = doc;
  const deptName = (id: string) => departments.data?.find((d) => d.id === id)?.name;

  const original = originalReading(correctionsOfAudit(doc.audit));
  const marks: CellMarks = {
    original: (path, current) =>
      original(path, current, (q, v) => fieldValue(q, v, lang, deptName)),
    failing: new Set(),
  };
  const editing = fields !== null && canCorrect(doc);
  const xml = isXml(doc);
  const facts = detailFacts(doc);
  const saved = useMemo(() => (fields ? toDraft(fields, lang) : null), [fields, lang]);
  const [draft, setDraft] = useState(saved);
  const gate = useMemo(() => (draft ? liveGate(draft, lang) : null), [draft, lang]);
  const savedGate = fields ? gateChecks(fields, doc.computedLines) : null;
  const dirty = saved !== null && draft !== null && !sameDraft(saved, draft);
  const canSave = editing && dirty && gate?.checks !== null && !correct.isPending;

  const save = () => {
    if (!canSave || !draft) return;
    const parsed = fromDraft(draft, lang);
    if (parsed.ok) correct.mutate(parsed.fields, { onSuccess: onSaved });
  };

  const envelope = t.desk.envelopeOf(
    departmentLabel(t, row.departmentName, row.departmentArchived),
    row.period ? formatPeriod(row.period, lang) : "—",
  );
  const stop = stopOf(row);
  const submittable = canSubmit(doc) && row.netMinor !== null && !stop;
  const sentence = {
    EXPIRED: t.documents.sentences.EXPIRED,
    RESERVED: t.documents.sentences.RESERVED(
      envelope,
      formatMinor(row.netMinor, lang),
      row.expiresAt ? formatInstant(row.expiresAt, lang) : "—",
    ),
    POSTED: t.documents.sentences.POSTED(envelope),
    REVERSED: t.documents.sentences.REVERSED,
    REJECTED: t.documents.sentences.REJECTED,
    DISCARDED: t.documents.sentences.DISCARDED,
    UPLOADED: p.reading,
    EXTRACTED: null,
    QUARANTINED: null,
  }[doc.status];
  const corrections = correctionsOfAudit(doc.audit);

  return (
    <>
      <header className="pn-head">
        <div className="pn-nav">
          <Button small kbd="Esc" onClick={onBack}>
            ← {t.common.actions.back.label}
          </Button>
          <Button
            small
            kbd="K"
            aria-label={t.common.actions.previous.label}
            disabled={nav.index <= 0}
            onClick={nav.prev}
          >
            ↑
          </Button>
          <Button
            small
            kbd="J"
            aria-label={t.common.actions.next.label}
            disabled={nav.index < 0 || nav.index >= nav.total - 1}
            onClick={nav.next}
          >
            ↓
          </Button>
          {nav.index >= 0 && (
            <span className="mute">{t.desk.head.position(nav.index + 1, nav.total)}</span>
          )}
        </div>
        <div className="pn-title">
          <p className="pn-st" data-testid="sheet-status">
            <StatusMark status={doc.status} reason={doc.quarantineReason} />
            {doc.manuallyCorrected && <HandMark>{p.corrected}</HandMark>}
          </p>
          <h2 id="pn-h" tabIndex={-1}>
            {row.invoiceNo ? <Code>{row.invoiceNo}</Code> : row.fileName}
          </h2>
          {facts && (
            <EinvoiceHead head={facts}>
              <TestRootMark signature={doc.signature} />
            </EinvoiceHead>
          )}
          <p className="pn-amt">
            {row.netMinor !== null ? (
              <>
                <Amount minor={row.netMinor} />{" "}
                <span className="mute">
                  {p.netGross} <Amount minor={row.grossMinor} />
                </span>
              </>
            ) : (
              <span className="mute">{p.noAmount}</span>
            )}
          </p>
        </div>
        <fieldset className="pn-acts">
          <legend className="visually-hidden">{t.desk.head.actions}</legend>
          {editing && (
            <Button
              type="submit"
              form="fix"
              variant="primary"
              kbd={modKey("↵")}
              disabled={!canSave}
            >
              {t.common.actions.save.label}
            </Button>
          )}
          {canSubmit(doc) && stop && <StopText reason={stop} />}
          {(submittable || (canSubmit(doc) && stop?.stop === "PERIOD_CLOSED")) && (
            <Button variant="primary" kbd="S" onClick={onSubmit} disabled={!submittable}>
              {doc.status === "EXPIRED"
                ? t.common.actions.resubmit.label
                : t.common.actions.submit.label}
            </Button>
          )}
          {row.resendTargets.length > 0 && (
            <Button onClick={onResend}>{`${t.common.actions.resend.label}…`}</Button>
          )}
          {canDiscard(doc) && (
            <Button kbd="⌫" onClick={onDiscard}>
              {t.common.actions.discard.label}
            </Button>
          )}
        </fieldset>
        {editing && !dirty && !xml && (
          <p className="pn-hint mute">{t.documents.correction.saveHint}</p>
        )}
      </header>
      <div className="pn-body">
        <FileSplit
          einvoice={facts}
          file={doc.file}
          href={doc.file ? fileHref(doc.id) : null}
          fileName={doc.fileName}
          heading="h3"
        >
          <div className="pn-cols">
            <div className="pn-main">
              {correct.isError && <ErrorNotice code={errorCodeOf(correct.error)} />}
              <section aria-labelledby="gt-h">
                <h3 id="gt-h">{p.gate}</h3>
                {/* Slice 23: a signature quarantine gets its group note instead (SignatureNote). */}
                {doc.status === "QUARANTINED" &&
                  doc.quarantineReason &&
                  !(xml && editing) &&
                  !(doc.quarantineReason === "SIGNATURE_INVALID" && doc.signature) && (
                    <p>{t.labels.reason[doc.quarantineReason].note}</p>
                  )}
                {/* Slice 16: an e-Fatura duplicate (D1 or ETTN) cannot be corrected; #84 for ARITHMETIC. */}
                {xml && editing && doc.quarantineReason === "DUPLICATE_CONFLICT" && (
                  <p>{t.documents.einvoice.duplicateNote}</p>
                )}
                <XmlCauses doc={doc} />
                <SignatureNote signature={doc.signature} />
                {sentence && <p>{sentence}</p>}
                <DeliveryNotice row={row} />
                {!fields && doc.status === "QUARANTINED" && <p className="mute">{p.noFields}</p>}
                {fields && !editing && savedGate && (
                  <details className="passed">
                    <summary>
                      {p.passedCount(
                        savedGate.checks.filter((k) => k.ok).length,
                        savedGate.checks.length,
                      )}
                    </summary>
                    <GateChecks checks={savedGate.checks} />
                  </details>
                )}
              </section>
              {(doc.status === "EXTRACTED" || doc.status === "EXPIRED") && (
                <Precheck row={row} envelope={envelope} />
              )}
              {editing && xml && saved && draft && (
                <XmlDepartmentFix draft={draft} saved={saved} onDraft={setDraft} onSubmit={save} />
              )}
              {editing && !xml && fields && saved && draft && gate && savedGate && (
                <Correction
                  fields={fields}
                  saved={saved}
                  draft={draft}
                  onDraft={setDraft}
                  gate={gate}
                  failing={savedGate.checks.filter((k) => !k.ok)}
                  duplicate={doc.quarantineReason === "DUPLICATE_CONFLICT"}
                  savedComputed={doc.computedLines}
                  marks={marks}
                  onSubmit={save}
                />
              )}
              {fields && (!editing || xml) && (
                <section aria-labelledby="ln-h">
                  <h3 id="ln-h">{t.documents.sheet.lines}</h3>
                  <LinesTable
                    lines={fields.lines}
                    caption={t.documents.sheet.lines}
                    marks={marks}
                  />
                  <HeaderSum values={fields} marks={marks} />
                </section>
              )}
              {corrections.length > 0 && (
                <section aria-labelledby="pf-h">
                  <h3 id="pf-h">{t.documents.fixes.title}</h3>
                  <ul className="fixes">
                    {corrections.map((c, i) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: audit order is append-only.
                      <li key={i}>
                        <span>{fieldLabel(c.field, t)}</span>
                        <span>
                          <del>{fieldValue(c.field, c.before, lang, deptName)}</del>{" "}
                          <HandMark>{fieldValue(c.field, c.after, lang, deptName)}</HandMark>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
            <PaneSide row={row} doc={doc} />
          </div>
        </FileSplit>
      </div>
    </>
  );
}
