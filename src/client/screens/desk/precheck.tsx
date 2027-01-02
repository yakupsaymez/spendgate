import type { ReactNode } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { canDiscard } from "../../../domain/document";
import { formatMinor } from "../../format/money";
import { useI18n } from "../../i18n/provider";
import { Chip } from "../../ui/chip";
import { Button } from "../../ui/controls";
import { ArrowGlyph } from "../../ui/glyphs";
import { Stop } from "../../ui/marks";
import { type Block, submitStateOf } from "./desk-groups";

/** The one red stop line of §8f in the pane head. */
function StopText({ block }: { block: Block }) {
  const { t, lang } = useI18n();
  const r = t.desk.reasons;
  const text = {
    ARCHIVED: () => r.archived,
    PERIOD_CLOSED: () => r.periodClosed,
    NO_ENVELOPE: () => r.noEnvelope,
    SHORT: () => r.short(formatMinor(block.kind === "SHORT" ? block.shortMinor : 0, lang)),
  }[block.kind]();
  return <Stop>{text}</Stop>;
}

/**
 * The submit button and what stands in its way, from the one answer `submitStateOf` gives. A closed
 * period and a stale list keep the button, disabled; the other blocks draw none. `children` are the
 * actions that follow it.
 */
export function SubmitPart({
  row,
  doc,
  offline,
  onSubmit,
  children,
}: {
  row: DeskRow;
  /** The open document: its status is fresher than the row's. */
  doc: Parameters<typeof canDiscard>[0];
  offline: boolean;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const { status } = doc;
  const state = submitStateOf(row, { stale: offline, status });
  const block = state.kind === "stopped" ? state.block : null;
  const drawn =
    state.kind === "ready" || block?.kind === "OFFLINE" || block?.kind === "PERIOD_CLOSED";
  // With no connection the line says what cannot be done; submitting first, if only that is lost.
  const lost = block?.kind === "OFFLINE" || (state.kind === "ready" && offline);
  return (
    <>
      {block && block.kind !== "OFFLINE" && <StopText block={block} />}
      {drawn && (
        <Button variant="primary" kbd="S" onClick={onSubmit} disabled={state.kind !== "ready"}>
          {status === "EXPIRED" ? t.common.actions.resubmit.label : t.common.actions.submit.label}
        </Button>
      )}
      {children}
      {offline && canDiscard(doc) && (
        <span className="mute">{lost ? t.desk.states.noSubmit : t.desk.states.noDiscard}</span>
      )}
    </>
  );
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
  // The pre-check does not look at the archive: its sum would promise room the server refuses.
  if (!pc || row.departmentArchived) return null;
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
