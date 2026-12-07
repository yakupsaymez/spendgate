import type { ReactNode } from "react";
import type { ArithmeticCheck } from "../../../domain/document";
import { formatMinor, formatVatRate, parseMoney } from "../../format/money";
import type { Dictionary } from "../../i18n/dictionary";
import type { Lang } from "../../i18n/lang";
import { Code } from "../../ui/marks";
import type { Draft } from "../correction-draft";
import { checkName } from "../gate-checks";

export type Term =
  | { path: string; label: string; text?: boolean }
  | { fixed: ReactNode; label: string }
  | string;
type Equation = {
  key: string;
  check: ArithmeticCheck | null;
  title: string;
  /** Terms carry their own key: an equation's terms are positional and never reordered. */
  terms: { key: string; term: Term }[];
};

/** Each failing check as an editable equation (DESIGN §8a); a path is an input only once. */
export function equations(
  failing: readonly ArithmeticCheck[],
  duplicate: boolean,
  saved: Draft,
  computed: readonly { netMinor: number; vatMinor: number }[],
  t: Dictionary,
  lang: Lang,
): Equation[] {
  const c = t.documents.correction;
  const f = t.labels.fields;
  const money = (v: number) => formatMinor(v, lang);
  const raw: { key: string; check: ArithmeticCheck | null; title: string; terms: Term[] }[] =
    failing.map((k) => {
      const i = k.line ?? 0;
      const title = checkName(k, t);
      const key = `${k.kind}-${i}`;
      switch (k.kind) {
        case "lineVat":
          return {
            key,
            check: k,
            title,
            terms: [
              { fixed: money(computed[i]?.netMinor ?? 0), label: c.lineNet(i + 1) },
              "×",
              {
                fixed: formatVatRate(saved.lines[i]?.vatRate ?? 0, lang),
                label: t.labels.lineColumns.vatRate,
              },
              "=",
              { path: `lines.${i}.vatMinor`, label: c.lineVat(i + 1) },
            ],
          };
        case "lineNet":
          return {
            key,
            check: k,
            title,
            terms: [
              { path: `lines.${i}.quantityMilli`, label: t.labels.lineColumns.quantityMilli },
              "×",
              { path: `lines.${i}.unitPriceMinor`, label: t.labels.lineColumns.unitPriceMinor },
              "−",
              { path: `lines.${i}.discountMinor`, label: t.labels.lineColumns.discountMinor },
              "≥",
              { fixed: money(0), label: c.fixed },
            ],
          };
        case "discountCap":
          return {
            key,
            check: k,
            title,
            terms: [
              { fixed: money(k.computed), label: c.sumNets },
              "≥",
              { path: "documentDiscountMinor", label: f.documentDiscountMinor },
            ],
          };
        case "withheldSum":
          return {
            key,
            check: k,
            title,
            terms: [
              { fixed: money(k.computed), label: c.sumWithheld },
              "=",
              { path: "withheldVatMinor", label: f.withheldVatMinor },
            ],
          };
        case "headerPayable":
          return {
            key,
            check: k,
            title,
            terms: [
              { path: "grossMinor", label: f.grossMinor },
              "−",
              { path: "withheldVatMinor", label: f.withheldVatMinor },
              "=",
              { path: "payableMinor", label: f.payableMinor },
            ],
          };
        case "netSum":
        case "vatSum": {
          // AC10.2: with a document discount the sums run on allocated lines, so the domain's
          // own figure is shown; without one the live line sums still follow the operator's typing.
          const discounted = parseMoney(saved.documentDiscountMinor, lang) !== 0;
          const sum = discounted
            ? k.computed
            : computed.reduce((s, l) => s + (k.kind === "netSum" ? l.netMinor : l.vatMinor), 0);
          return {
            key,
            check: k,
            title,
            terms: [
              { fixed: money(sum), label: k.kind === "netSum" ? c.sumNets : c.sumVats },
              "=",
              {
                path: k.kind === "netSum" ? "netMinor" : "vatMinor",
                label: f[k.kind === "netSum" ? "netMinor" : "vatMinor"],
              },
            ],
          };
        }
        default:
          return {
            key,
            check: k,
            title,
            terms: [
              { path: "netMinor", label: f.netMinor },
              "+",
              { path: "vatMinor", label: f.vatMinor },
              "=",
              { path: "grossMinor", label: f.grossMinor },
            ],
          };
      }
    });
  if (duplicate) {
    raw.push({
      key: "duplicate",
      check: null,
      title: f.invoiceNo,
      terms: [
        { path: "invoiceNo", label: f.invoiceNo, text: true },
        "=",
        { fixed: <Code>{saved.invoiceNo}</Code>, label: c.onFile },
      ],
    });
  }
  return raw.map((e) => ({
    ...e,
    terms: e.terms.map((term, n) => ({ key: `${e.key}-${n}`, term })),
  }));
}
