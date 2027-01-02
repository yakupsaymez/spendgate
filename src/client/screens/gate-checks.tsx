import { CURRENCY } from "../../contracts/budget";
import type { DocumentFields } from "../../contracts/documents";
import { type ArithmeticCheck, arithmeticChecks } from "../../domain/document";
import type { CheckKind } from "../i18n/contract-types";
import type { Dictionary } from "../i18n/dictionary";
import { useI18n } from "../i18n/provider";
import { CheckGlyph, StopGlyph } from "../ui/glyphs";
import { Amount } from "../ui/marks";

const PATH: Record<ArithmeticCheck["kind"], (line: number) => string> = {
  lineVat: (i) => `lines.${i}.vatMinor`,
  lineNet: (i) => `lines.${i}.netMinor`,
  discountCap: () => "documentDiscountMinor",
  netSum: () => "netMinor",
  vatSum: () => "vatMinor",
  withheldSum: () => "withheldVatMinor",
  headerGross: () => "grossMinor",
  headerPayable: () => "payableMinor",
};

/**
 * M3 through the domain's own report: the client re-states no tolerance, it only shows which check
 * the saved values break. `computedLines` is what the server computed for the same lines.
 */
export function gateChecks(
  fields: DocumentFields,
  computedLines: readonly { netMinor: number; vatMinor: number }[],
): { checks: ArithmeticCheck[]; failing: Set<string> } {
  const checks = arithmeticChecks({ ...fields, currency: CURRENCY }, computedLines);
  const failing = new Set(checks.filter((c) => !c.ok).map((c) => PATH[c.kind](c.line ?? 0)));
  return { checks, failing };
}

/** The check's own words: "Satır 2 KDV'si", "Net + KDV = brüt". */
export function checkName(c: { kind: CheckKind; line: number | null }, t: Dictionary): string {
  const g = t.documents.correction.checks;
  if (c.kind === "lineVat") return g.lineVat((c.line ?? 0) + 1);
  if (c.kind === "lineNet") return g.lineNet((c.line ?? 0) + 1);
  return t.labels.checks[c.kind];
}

/** "Satır 2 KDV: okunan 50,02, hesaplanan 50,00, fark 2 kuruş, tolerans ±1 kuruş" as a table. */
export function GateChecks({
  checks,
  currency,
}: {
  checks: readonly ArithmeticCheck[];
  currency?: string | null;
}) {
  const { t } = useI18n();
  const g = t.documents.correction.checks;
  const c = g.columns;
  const name = (k: ArithmeticCheck) => checkName(k, t);
  // A non-negative line net is only worth a row when it fails.
  const rows = checks.filter((k) => k.kind !== "lineNet" || !k.ok);
  return (
    <>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable. */}
      <section className="table-scroll" aria-label={g.title} tabIndex={0}>
        <table className="tbl">
          <caption>{g.title}</caption>
          <thead>
            <tr>
              <th scope="col">{c.check}</th>
              <th scope="col" className="num">
                {c.read}
              </th>
              <th scope="col" className="num">
                {c.computed}
              </th>
              <th scope="col" className="num">
                {c.difference}
              </th>
              <th scope="col" className="num">
                {c.tolerance}
              </th>
              <th scope="col">{c.result}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((k) => (
              <tr key={`${k.kind}-${k.line}`} className={k.ok ? undefined : "is-stop"}>
                <th scope="row">{name(k)}</th>
                <td className="num">
                  {k.kind === "lineNet" ? "—" : <Amount minor={k.read} currency={currency} />}
                </td>
                <td className="num">
                  <Amount minor={k.computed} currency={currency} />
                </td>
                <td className="num">
                  {k.kind === "lineNet" ? "—" : g.kurus(Math.abs(k.difference))}
                </td>
                <td className="num">
                  {k.kind === "lineNet"
                    ? g.nonNegative
                    : k.tolerance === 0
                      ? g.exact
                      : g.within(k.tolerance)}
                </td>
                <td>
                  <span className={k.ok ? "st" : "st stop-ink"}>
                    {k.ok ? <CheckGlyph /> : <StopGlyph />}
                    {k.ok ? g.passed : g.failed}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
