import "./delivery.css";
import type { DeskRow } from "../../../contracts/desk";
import { useI18n } from "../../i18n/provider";
import { StopNotice } from "../../ui/notice";

/**
 * AC18.1 / ADR-0011 §1: an approval email the worker gave up on, under the document's existing
 * notes. Only the recipient and an error class are shown, never the raw SMTP text.
 */
export function DeliveryNotice({ row }: { row: DeskRow }) {
  const { t } = useI18n();
  const d = t.desk.delivery;
  if (row.deliveryFailures.length === 0) return null;
  return (
    <StopNotice title={d.title}>
      <ul className="dl-list">
        {row.deliveryFailures.map((f) => (
          <li key={f.role}>{d.line(f.recipient, d.roles[f.role], d.classes[f.errorClass])}</li>
        ))}
      </ul>
      <p>{d.note}</p>
    </StopNotice>
  );
}
