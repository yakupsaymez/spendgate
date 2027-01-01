import { useId, useState } from "react";
import { arithmeticChecks } from "../../../domain/document";
import type { ApprovalView } from "../../api";
import { departmentLabel } from "../../format/department";
import { fieldLabel, fieldValue } from "../../format/fields";
import { formatMoment } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { SvMark } from "../../ui/savak";

/** What the gate found before the document was sent here. It passed, so every check of it holds. */
export function Checks({ doc }: { doc: ApprovalView }) {
  const { t } = useI18n();
  const a = t.approval;
  const s = t.documents.einvoice.signature;
  const checks = arithmeticChecks(
    {
      ...doc,
      currency: "TRY",
      netMinor: doc.netMinor ?? 0,
      vatMinor: doc.vatMinor ?? 0,
      grossMinor: doc.grossMinor ?? 0,
      documentDiscountMinor: doc.documentDiscountMinor ?? 0,
      withheldVatMinor: doc.withheldVatMinor ?? 0,
      payableMinor: doc.payableMinor ?? 0,
    },
    doc.lines,
  ).length;
  const sealed = doc.signature?.status === "VALID" ? doc.signature.trust : null;
  return (
    <ul className="sv-ap-checks">
      <li>
        <SvMark kind="pass" />
        {a.gatePassed(checks)}
      </li>
      {sealed === "PRODUCTION" && (
        <li>
          <SvMark kind="pass" />
          {s.validMark}
        </li>
      )}
      {sealed === "TEST" && <li className="sv-ap-test-root">{s.testRoot}</li>}
      <li className="sv-pass">{a.fits}</li>
    </ul>
  );
}

type Row = ApprovalView["corrections"][number];

/**
 * Q1/Q2: what was changed by hand, and by which role. The title says it and opens the table, which
 * comes open; a phone has no room for its five columns and lists the same field by field. An
 * e-Fatura's own fields never change, only its department: that is no correction.
 */
export function CorrectionHistory({
  doc,
  now,
  phone,
}: {
  doc: ApprovalView;
  now: Date;
  phone: boolean;
}) {
  const { t, lang } = useI18n();
  const a = t.approval;
  const c = a.historyColumns;
  const id = useId();
  const [open, setOpen] = useState(true);
  const { corrections } = doc;
  if (corrections.length === 0)
    return doc.manuallyCorrected && <h2 className="sv-ap-by-hand">{a.corrected.plain}</h2>;

  const label = (row: Row) => {
    const line = /^lines\.(\d+)\.vatMinor$/.exec(row.field);
    if (line) return t.documents.correction.checks.lineVat(Number(line[1]) + 1);
    return fieldLabel(row.field, t);
  };
  // AC23D.1: the server resolves a corrected department to its name; an unknown one is a dash.
  const shown = (row: Row, side: "before" | "after") => {
    if (row.department) {
      const department = row.department[side];
      return department ? departmentLabel(t, department.name, department.archived) : "—";
    }
    const text = fieldValue(row.field, row[side], lang, () => undefined);
    // An amount stands without its unit here, as in the line table.
    return typeof row[side] === "number" ? text.replace(/\s?₺/, "") : text;
  };
  const before = (row: Row) => {
    const text = shown(row, "before");
    return text === "—" ? text : <del>{text}</del>;
  };
  const actor = (row: Row) => a.actors[row.actorRole ?? "SYSTEM"];
  const eInvoice = doc.source === "EINVOICE_XML";
  const fields = new Set(corrections.map((row) => row.field)).size;
  return (
    <div>
      <h2 className={`sv-ap-history-title${eInvoice ? " sv-ap-history-title--plain" : ""}`}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen(!open)}
        >
          {eInvoice ? a.corrected.department : a.corrected.fields(fields)}
          <span className="sv-ap-arrow" aria-hidden="true" />
        </button>
      </h2>
      {open && phone && (
        <ul id={id} className="sv-ap-cards" aria-label={a.history}>
          {corrections.map((row) => (
            <li key={row.id}>
              <p>{label(row)}</p>
              <dl>
                <dt>{c.before}</dt>
                <dd>{before(row)}</dd>
                <dt>{c.after}</dt>
                <dd>{shown(row, "after")}</dd>
              </dl>
              <p className="sv-soft">{`${actor(row)} · ${formatMoment(row.at, lang, now)}`}</p>
            </li>
          ))}
        </ul>
      )}
      {open && !phone && (
        <table id={id} className="sv-ap-table sv-ap-table--history" aria-label={a.history}>
          <thead>
            <tr>
              <th scope="col">{c.field}</th>
              <th scope="col">{c.before}</th>
              <th scope="col">{c.after}</th>
              <th scope="col">{c.actor}</th>
              <th scope="col">{c.at}</th>
            </tr>
          </thead>
          <tbody>
            {corrections.map((row) => (
              <tr key={row.id}>
                <td>{label(row)}</td>
                <td>{before(row)}</td>
                <td>{shown(row, "after")}</td>
                <td>{actor(row)}</td>
                <td>{formatMoment(row.at, lang, now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
