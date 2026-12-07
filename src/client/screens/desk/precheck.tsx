import type { DeskRow } from "../../../contracts/desk";
import { formatMinor } from "../../format/money";
import { useI18n } from "../../i18n/provider";
import { Chip } from "../../ui/chip";
import { ArrowGlyph } from "../../ui/glyphs";
import { Stop } from "../../ui/marks";
import type { Reason } from "./desk-model";

/** The one red stop line of §8f, in the list row and in the pane head alike. */
export function StopText({ reason }: { reason: Extract<Reason, { kind: "stop" }> }) {
  const { t, lang } = useI18n();
  const r = t.desk.reasons;
  if (reason.stop === "SHORT") return <Stop>{r.short(formatMinor(reason.shortMinor, lang))}</Stop>;
  return <Stop>{reason.stop === "PERIOD_CLOSED" ? r.periodClosed : r.noEnvelope}</Stop>;
}

/**
 * Budget pre-check (EXTRACTED, EXPIRED): net ≤ limit − held − ledger. Information only; SUBMIT
 * decides under the row lock and may still answer 409 (DESIGN §8f). The red stop line lives once,
 * in the pane head; here the chip and the sentence carry it in ink.
 */
export function Precheck({ row, envelope }: { row: DeskRow; envelope: string }) {
  const { t, lang } = useI18n();
  const p = t.documents.pane;
  const pc = row.precheck;
  if (!pc) return null;
  const money = (v: number | null) => formatMinor(v, lang);
  return (
    <section aria-labelledby="pc-h">
      <h3 id="pc-h">
        {p.budget}: {envelope}
      </h3>
      {pc.kind === "NO_ENVELOPE" || pc.kind === "PERIOD_CLOSED" ? (
        <p>{pc.kind === "NO_ENVELOPE" ? p.noEnvelope(envelope) : p.periodClosed(envelope)}</p>
      ) : (
        <>
          <p>
            <Chip
              big
              left={{ label: p.net, value: money(row.netMinor) }}
              op={pc.kind === "OK" ? "≤" : ">"}
              right={{ label: p.available, value: money(pc.availableMinor) }}
              stop={pc.kind === "SHORT"}
              formula={p.budgetFormula}
            />
          </p>
          {pc.kind === "SHORT" ? (
            <p>{p.short(envelope, money(pc.shortMinor))}</p>
          ) : (
            <p>
              {p.ifSubmitted(envelope)} {money(pc.availableMinor)} <ArrowGlyph label={p.becomes} />{" "}
              <b>{money((pc.availableMinor ?? 0) - (row.netMinor ?? 0))}</b> {p.left}
            </p>
          )}
          <p className="mute">
            {p.breakdown(
              money(pc.limitMinor),
              money(pc.reservedMinor),
              money(pc.ledgerMinor),
              money(pc.availableMinor),
            )}
          </p>
        </>
      )}
    </section>
  );
}
