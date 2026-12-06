import { CURRENCY } from "../../contracts/budget";
import type { DocumentFields } from "../../contracts/documents";
import { type ArithmeticCheck, arithmeticChecks } from "../../domain/document";
import { useI18n } from "../i18n/provider";
import { MarkGlyph } from "../ui/glyphs";
import { Stack } from "../ui/layout";
import { Amount } from "../ui/marks";

const PATH: Record<ArithmeticCheck["kind"], (line: number) => string> = {
  lineVat: (i) => `lines.${i}.vatMinor`,
  lineNet: (i) => `lines.${i}.netMinor`,
  netSum: () => "netMinor",
  vatSum: () => "vatMinor",
  headerGross: () => "grossMinor",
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

/** "Satır 2 KDV: okunan 50,02, hesaplanan 50,00, fark 2 kuruş, tolerans ±1 kuruş" as a table. */
export function GateChecks({ checks }: { checks: readonly ArithmeticCheck[] }) {
  const { t } = useI18n();
  const g = t.documents.correction.checks;
  const c = g.columns;
  const name = (k: ArithmeticCheck) =>
    k.kind === "lineVat"
      ? g.lineVat((k.line ?? 0) + 1)
      : k.kind === "lineNet"
        ? g.lineNet((k.line ?? 0) + 1)
        : g[k.kind];
  // A non-negative line net is only worth a row when it fails.
  const rows = checks.filter((k) => k.kind !== "lineNet" || !k.ok);
  return (
    <Stack gap={2}>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable. */}
      <section className="table-scroll" aria-label={g.title} tabIndex={0}>
        <table className="cetvel cetvel--checks">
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
              <tr key={`${k.kind}-${k.line}`} className={k.ok ? undefined : "check--failed"}>
                <th scope="row">{name(k)}</th>
                <td className="num">{k.kind === "lineNet" ? "—" : <Amount minor={k.read} />}</td>
                <td className="num">
                  <Amount minor={k.computed} />
                </td>
                <td className="num figure">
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
                  <span className="check-result">
                    <MarkGlyph mark={k.ok ? "done" : "problem"} />
                    {k.ok ? g.passed : g.failed}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="muted">{g.intro}</p>
    </Stack>
  );
}
