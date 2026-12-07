import "./ledger.css";
import { useState } from "react";
import type { LedgerFilter } from "../../../contracts/budget";
import type { EnvelopeRow } from "../../api";
import { errorCodeOf } from "../../api-error";
import { formatInstant } from "../../format/time";
import { useI18n } from "../../i18n/provider";
import { ledgerCsvHref, useLedgerPage } from "../../queries/budget";
import { Button } from "../../ui/controls";
import { Amount, Code } from "../../ui/marks";
import { ErrorNotice, Loading } from "../../ui/notice";

const PAGE_SIZE = 25;
const KINDS = [undefined, "POSTING", "REVERSAL"] as const;

/** AC10.5: the envelope's ledger entries, paged on the server, with the whole filter as CSV. */
export function LedgerEntries({ env }: { env: EnvelopeRow }) {
  const { t, lang } = useI18n();
  const e = t.budget.entries;
  const [kind, setKind] = useState<LedgerFilter["kind"]>(undefined);
  const [page, setPage] = useState(1);
  const filter: LedgerFilter = { period: env.period, departmentId: env.departmentId, kind };
  const entries = useLedgerPage({
    ...filter,
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });
  const data = entries.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  return (
    <section aria-labelledby="le-h" className="le">
      <div className="le-head">
        <h3 id="le-h">
          {e.title} · {data?.total ?? "…"}
        </h3>
        <fieldset className="seg" aria-label={e.filter}>
          {KINDS.map((k) => (
            <button
              key={k ?? "all"}
              type="button"
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
                setPage(1);
              }}
            >
              {e.kinds[k ?? "all"]}
            </button>
          ))}
        </fieldset>
        <a className="btn btn--sm" href={ledgerCsvHref(filter)} download>
          {e.csv}
        </a>
      </div>
      {entries.isPending && <Loading />}
      {entries.isError && <ErrorNotice code={errorCodeOf(entries.error)} />}
      {data && data.total === 0 && <p className="mute">{e.empty}</p>}
      {data && data.total > 0 && (
        <>
          <table className="tbl">
            <caption className="visually-hidden">{e.title}</caption>
            <thead>
              <tr>
                <th scope="col">{e.columns.at}</th>
                <th scope="col">{e.columns.invoiceNo}</th>
                <th scope="col">{e.columns.kind}</th>
                <th scope="col" className="num">
                  {e.columns.amount}
                </th>
                <th scope="col">{e.columns.reason}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td>{formatInstant(r.createdAt, lang)}</td>
                  <td>
                    <Code>{r.invoiceNo ?? "—"}</Code>
                  </td>
                  <td>{e.kinds[r.kind]}</td>
                  <td className="num">
                    <Amount minor={r.amountMinor} />
                  </td>
                  <td className="mute">{r.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="le-foot">
            <Button small disabled={page <= 1} onClick={() => setPage(page - 1)}>
              ‹ {e.prev}
            </Button>
            <span className="mute">{e.pageOf(page, pages)}</span>
            <Button small disabled={page >= pages} onClick={() => setPage(page + 1)}>
              {e.next} ›
            </Button>
            <span className="le-total">
              {e.total} <Amount minor={data.totalMinor} />
            </span>
          </div>
        </>
      )}
    </section>
  );
}
