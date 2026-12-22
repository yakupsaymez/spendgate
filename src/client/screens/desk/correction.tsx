import type { FormEvent } from "react";
import type { DocumentFields } from "../../../contracts/documents";
import type { ArithmeticCheck } from "../../../domain/document";
import { fieldLabel } from "../../format/fields";
import { formatMinor } from "../../format/money";
import { useI18n } from "../../i18n/provider";
import { Chip } from "../../ui/chip";
import { HandMark, Stop } from "../../ui/marks";
import { ProblemNotice } from "../../ui/notice";
import {
  type Draft,
  draftText,
  type FieldErrors,
  type LiveGate,
  withDraftText,
} from "../correction-draft";
import { GateChecks } from "../gate-checks";
import type { CellMarks } from "../lines-table";
import { CorrectionOther } from "./correction-header";
import { equations, type Term } from "./equations";

/** The saved value at a contract path, for the "read as" reading of a corrected field. */
function valueAt(fields: DocumentFields, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (v, k) =>
        v !== null && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined,
      fields,
    );
}

const sameCheck = (a: ArithmeticCheck, b: ArithmeticCheck) =>
  a.kind === b.kind && a.line === b.line;

export function Correction({
  fields,
  saved,
  draft,
  onDraft,
  gate,
  failing,
  duplicate,
  savedComputed,
  marks,
  onSubmit,
}: {
  fields: DocumentFields;
  saved: Draft;
  draft: Draft;
  onDraft: (d: Draft) => void;
  gate: LiveGate;
  /** Checks the saved values fail: the equations stay put while the operator types. */
  failing: readonly ArithmeticCheck[];
  duplicate: boolean;
  savedComputed: readonly { netMinor: number; vatMinor: number }[];
  marks: CellMarks;
  onSubmit: () => void;
}) {
  const { t, lang } = useI18n();
  const c = t.documents.correction;
  const p = t.documents.pane;
  const computed = gate.computed ?? savedComputed;
  const eqs = equations(failing, duplicate, saved, computed, t, lang);
  const claimed = new Set<string>();
  const dirty = (path: string) => draftText(draft, path) !== draftText(saved, path);
  const hintOf: Record<FieldErrors[string], string> = {
    money: c.moneyHint,
    quantity: c.quantityHint,
    taxId: c.taxIdHint,
    date: c.dateHint,
  };

  const provenance = (path: string) => {
    if (dirty(path)) return <HandMark>{c.handDirty}</HandMark>;
    const was = marks.original(path, valueAt(fields, path));
    return was === null ? null : (
      <>
        <HandMark>{c.handSaved}</HandMark> <del>{was}</del>
      </>
    );
  };

  const term = (x: Term, key: string) => {
    if (typeof x === "string") {
      return (
        <span key={key} className="eq-sym" aria-hidden="true">
          {x}
        </span>
      );
    }
    if ("fixed" in x || claimed.has(x.path)) {
      const value = "fixed" in x ? x.fixed : draftText(draft, x.path);
      return (
        <span key={key} className="term">
          <span className="t-l">{x.label}</span>
          <span className="fixed n">{value}</span>
          <small>{"fixed" in x ? c.fixed : ""}</small>
        </span>
      );
    }
    claimed.add(x.path);
    const err = gate.errors[x.path];
    const id = `fx-${x.path}`;
    return (
      <span key={key} className="term">
        <label className="t-l" htmlFor={id}>
          {x.label}
        </label>
        <input
          id={id}
          data-fix={x.path}
          className={x.text ? "fix fix--code" : "fix"}
          inputMode={x.text ? undefined : "decimal"}
          autoComplete="off"
          spellCheck={false}
          aria-label={fieldLabel(x.path, t)}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}-err` : undefined}
          value={draftText(draft, x.path)}
          onChange={(e) => onDraft(withDraftText(draft, x.path, e.target.value))}
        />
        <small>
          {err ? (
            <span className="field-error" id={`${id}-err`}>
              {hintOf[err]}
            </span>
          ) : (
            provenance(x.path)
          )}
        </small>
      </span>
    );
  };

  const live = (k: ArithmeticCheck | null) =>
    k ? gate.checks?.find((x) => sameCheck(x, k)) : null;
  const stillFailing = gate.checks?.filter((k) => !k.ok).length ?? null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <section aria-labelledby="fx-h">
      <h3 id="fx-h">{c.title}</h3>
      <p className="mute">{c.intro}</p>
      <form id="fix" onSubmit={submit} noValidate>
        {eqs.map((eq) => {
          const now = live(eq.check);
          const holds = eq.check
            ? now?.ok === true
            : draft.invoiceNo.trim() !== saved.invoiceNo.trim();
          return (
            <div key={eq.key} className="eq" data-eq={eq.key}>
              <h4>{eq.title}</h4>
              <div className="eq-row">
                {eq.terms.map(({ key, term: x }) =>
                  x === "=" || x === "≥" ? (
                    <span
                      key={key}
                      className={holds ? "eq-op" : "eq-op is-stop"}
                      aria-hidden="true"
                    >
                      {holds ? x : "≠"}
                    </span>
                  ) : (
                    term(x, key)
                  ),
                )}
              </div>
              <p className="eq-res">
                {eq.check && now && now.kind !== "lineNet" ? (
                  <Chip
                    left={{ label: p.read, value: formatMinor(now.read, lang) }}
                    op={now.ok ? "=" : "≠"}
                    right={{ label: p.computed, value: formatMinor(now.computed, lang) }}
                    stop={!now.ok}
                    formula={t.labels.formulas[now.kind]}
                  />
                ) : null}
                {eq.check && now && now.kind !== "lineNet" && (
                  <span className="mute">
                    {p.off} {c.checks.kurus(Math.abs(now.difference))} · {p.tolerance}{" "}
                    {now.tolerance === 0 ? c.checks.exact : c.checks.within(now.tolerance)}
                  </span>
                )}
                {!eq.check && !holds && <span className="mute">{c.duplicate}</span>}
              </p>
            </div>
          );
        })}
        <div className="fx-sum">
          {stillFailing === null ? (
            <ProblemNotice problem={c.invalid} />
          ) : stillFailing > 0 ? (
            <Stop>{p.stop(stillFailing)}</Stop>
          ) : (
            <span className="mute">{p.pass}</span>
          )}
        </div>
        {gate.checks && (
          <details className="passed">
            <summary>
              {p.passedCount(gate.checks.filter((k) => k.ok).length, gate.checks.length)}
            </summary>
            <GateChecks checks={gate.checks} />
          </details>
        )}
        <CorrectionOther
          draft={draft}
          saved={saved}
          onDraft={onDraft}
          gate={gate}
          claimed={claimed}
          marks={marks}
          open={eqs.length === 0}
          provenance={provenance}
          hintOf={hintOf}
        />
      </form>
    </section>
  );
}
