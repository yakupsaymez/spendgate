import "./budget.css";
import { useEffect, useRef, useState } from "react";
import type { EnvelopeRow } from "../../api";
import { errorCodeOf } from "../../api-error";
import { departmentLabel } from "../../format/department";
import { formatPeriod } from "../../format/time";
import type { Lang } from "../../i18n/lang";
import { useI18n } from "../../i18n/provider";
import { useEnvelopes, useLedger } from "../../queries/budget";
import { useDepartments } from "../../queries/documents";
import { hrefWith, useUrlState } from "../../route";
import { Button } from "../../ui/controls";
import { Amount } from "../../ui/marks";
import { ErrorNotice, Loading } from "../../ui/notice";
import { moveSelection, settleSelection } from "../desk/desk-model";
import { Frame } from "../frame";
import { Help } from "../keys/help";
import { Palette, type PaletteItem } from "../keys/palette";
import { useKeymap } from "../keys/use-keymap";
import { BudgetPane } from "./budget-pane";
import { LimitForm } from "./limit-form";

/** "%38,2" / "38.2%" of the limit still available, in integer permille. Grey, never coloured. */
function percent(env: EnvelopeRow, lang: Lang): string {
  if (env.limitMinor <= 0) return lang === "tr" ? "%0" : "0%";
  const pm = Math.trunc((Math.max(env.availableMinor, 0) * 1000) / env.limitMinor);
  const v = `${Math.trunc(pm / 10)}${lang === "tr" ? "," : "."}${pm % 10}`;
  return lang === "tr" ? `%${v}` : `${v}%`;
}

/** FINANCE: envelopes on the left (newest month first), the selected one on the right. */
export function Budget() {
  const { t, lang } = useI18n();
  const envelopes = useEnvelopes();
  const departments = useDepartments();
  const ledger = useLedger();
  const [url, setUrl] = useUrlState();
  const [layer, setLayer] = useState<"palette" | "help" | null>(null);
  const [limitOpen, setLimitOpen] = useState(false);
  const lastIndex = useRef(0);
  const b = t.budget;
  const settled = envelopes.isSuccess && departments.isSuccess;
  const noDepartments = departments.data?.length === 0;

  const all = envelopes.data ?? [];
  const periods = [...new Set(all.map((e) => e.period))].sort().reverse();
  const period = url.get("p");
  const rows = all
    .filter((e) => period === null || e.period === period)
    .sort(
      (x, y) =>
        y.period.localeCompare(x.period) || x.departmentName.localeCompare(y.departmentName, lang),
    );
  const ids = rows.map((e) => e.id);
  const selected = settleSelection(ids, url.get("env"), lastIndex.current);
  const env = rows.find((e) => e.id === selected) ?? null;
  if (selected) lastIndex.current = ids.indexOf(selected);

  useEffect(() => {
    if (envelopes.data && url.get("env") !== selected) setUrl({ env: selected }, true);
  }, [envelopes.data, url, selected, setUrl]);

  const select = (id: string | null) => {
    setUrl({ env: id }, true);
    requestAnimationFrame(() =>
      document.querySelector(`[data-row="${id}"]`)?.scrollIntoView({ block: "nearest" }),
    );
  };
  useKeymap((a) => {
    switch (a.kind) {
      case "palette":
        setLayer((l) => (l === "palette" ? null : l === null ? "palette" : l));
        return true;
      case "help":
        setLayer("help");
        return true;
      case "move":
        select(moveSelection(ids, selected, a.dir));
        return true;
      case "enter":
        document.getElementById("pn-h")?.focus();
        return true;
      case "escape":
        if (!limitOpen) return false;
        setLimitOpen(false);
        return true;
      default:
        return false;
    }
  });

  const items: PaletteItem[] = [
    ...all.map((e) => {
      const label = b.envelopeOf(e.departmentName, formatPeriod(e.period, lang));
      return {
        id: `env-${e.id}`,
        group: b.listLabel,
        label,
        search: label,
        run: () => setUrl({ env: e.id, p: null }, true),
      };
    }),
    ...[null, ...periods].map((p) => {
      const label = p ? formatPeriod(p, lang) : b.periods.all;
      return {
        id: `p-${p ?? "all"}`,
        group: t.keys.palette.groups.period,
        label,
        search: label,
        run: () => setUrl({ p, env: null }, true),
      };
    }),
    {
      id: "limit",
      group: t.keys.palette.groups.command,
      label: t.common.actions.newEnvelope.label,
      search: t.common.actions.newEnvelope.label,
      run: () => setLimitOpen(true),
    },
  ];

  let lastPeriod = "";
  return (
    <div className="app">
      <Frame onFind={() => setLayer("palette")} onHelp={() => setLayer("help")}>
        <div id="bar">
          {periods.length > 0 && (
            <fieldset className="seg">
              <legend className="visually-hidden">{b.periods.label}</legend>
              {[null, ...periods].map((p) => (
                <button
                  key={p ?? "all"}
                  type="button"
                  aria-pressed={p === period}
                  onClick={() => setUrl({ p, env: null }, true)}
                >
                  {p ? formatPeriod(p, lang) : b.periods.all}
                </button>
              ))}
            </fieldset>
          )}
          <div className="up">
            <Button small aria-expanded={limitOpen} onClick={() => setLimitOpen((v) => !v)}>
              {t.common.actions.newEnvelope.label}
            </Button>
            {limitOpen && (
              <LimitForm
                onSaved={(p) => {
                  setLimitOpen(false);
                  setUrl({ p, env: null }, true);
                }}
              />
            )}
          </div>
        </div>
        <div className="split">
          <section id="left" aria-label={b.listLabel}>
            {(envelopes.isPending || departments.isPending) && <Loading />}
            {envelopes.isError && <ErrorNotice code={errorCodeOf(envelopes.error)} />}
            {departments.isError && <ErrorNotice code={errorCodeOf(departments.error)} />}
            {/* AC14.4: the next step, shown only once both answers are in (no flash while loading). */}
            {settled && rows.length === 0 && (
              <p className="empty">{noDepartments ? b.emptyNoDepartments : b.empty}</p>
            )}
            <ul>
              {rows.map((e) => {
                const heading = e.period !== lastPeriod ? formatPeriod(e.period, lang) : null;
                lastPeriod = e.period;
                return (
                  <li key={e.id}>
                    {heading && <h2 className="grp-h">{heading}</h2>}
                    <a
                      className="row"
                      data-row={e.id}
                      href={hrefWith({ env: e.id })}
                      aria-current={e.id === selected ? "true" : undefined}
                      onClick={(ev) => {
                        if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
                        ev.preventDefault();
                        select(e.id);
                      }}
                    >
                      <span className="r-name">
                        {departmentLabel(t, e.departmentName, e.departmentArchived)}
                      </span>
                      <span className="r-amt">
                        <Amount minor={e.availableMinor} />
                      </span>
                      <span className="r-sub">
                        {b.usedOf(percent(e, lang))}
                        {e.closedAt && ` · ${b.closed}`}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
          <section id="pane" aria-label={b.paneLabel}>
            {settled && !env && <p className="empty">{b.noEnvelopeLedger}</p>}
            {env && (
              <BudgetPane
                env={env}
                ledger={ledger.data?.find((l) => l.envelopeId === env.id) ?? null}
              />
            )}
            {ledger.isError && <ErrorNotice code={errorCodeOf(ledger.error)} />}
          </section>
        </div>
      </Frame>
      {layer === "palette" && (
        <Palette items={items} docGroup={b.listLabel} onClose={() => setLayer(null)} />
      )}
      {layer === "help" && <Help desk={false} onClose={() => setLayer(null)} />}
    </div>
  );
}
