import { useId, useLayoutEffect, useRef } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { useI18n } from "../../i18n/provider";
import { SvMoney } from "../../ui/savak";
import { type Group, groupTotal, isUrgent } from "./desk-groups";
import { DeskRowItem } from "./desk-row";
import { RowDetail } from "./row-detail";

const VISIBLE = 5;

type Rows = { now: Date; onToggleRow: (id: string) => void };

/** At most `size` rows high; what stands above an open row is shown from its end. */
function Box({
  rows,
  size,
  label,
  fromEnd = false,
  now,
  onToggleRow,
}: Rows & { rows: DeskRow[]; size: number; label: string; fromEnd?: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (fromEnd && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [fromEnd]);
  return (
    <ul ref={ref} className="sv-box" data-rows={size} aria-label={label}>
      {rows.map((r) => (
        <DeskRowItem key={r.id} row={r} open={false} now={now} onToggle={onToggleRow} />
      ))}
    </ul>
  );
}

/**
 * A group: its head, then its rows in a box of five. The open row leaves the box and stands whole.
 * A closed "in approval" group still shows what has under twelve hours left.
 */
export function DeskGroup({
  group,
  open,
  openId,
  onToggle,
  onOpen,
  ...rows
}: Rows & {
  group: Group;
  open: boolean;
  openId: string | null;
  onToggle: () => void;
  onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  const b = t.desk.board;
  const id = useId();
  const name = b.groups[group.key];
  const total = groupTotal(group, open);
  const visible = open
    ? group.rows
    : group.rows.filter(
        (r) => r.id === openId || (group.key === "pending" && isUrgent(r, rows.now)),
      );
  const at = visible.findIndex((r) => r.id === openId);
  const opened = visible[at];
  const before = opened ? visible.slice(0, at) : visible;
  const after = opened ? visible.slice(at + 1) : [];
  // Four other rows beside the open one: two below it where there are, the rest above.
  const above = Math.min(before.length, 4 - Math.min(after.length, 2));
  const below = Math.min(after.length, 4 - above);
  const box = { ...rows, label: b.scrollBox(name) };
  return (
    <section className="sv-group" aria-labelledby={id}>
      <h3>
        <button type="button" className="sv-group-head" aria-expanded={open} onClick={onToggle}>
          <span id={id}>{name}</span>
          <span className="sv-group-count">{group.rows.length}</span>
          {total && (
            <span className="sv-group-total">
              {total.known < total.count && `${b.inDocuments(total.known)} `}
              <SvMoney minor={total.minor} unit />
            </span>
          )}
        </button>
      </h3>
      {before.length > 0 && (
        <Box
          key={`above-${openId}`}
          {...box}
          rows={before}
          size={opened ? above : Math.min(before.length, VISIBLE)}
          fromEnd={opened !== undefined}
        />
      )}
      {opened && (
        <ul>
          <DeskRowItem row={opened} open now={rows.now} onToggle={rows.onToggleRow}>
            <RowDetail row={opened} now={rows.now} onOpen={onOpen} />
          </DeskRowItem>
        </ul>
      )}
      {after.length > 0 && <Box {...box} rows={after} size={below} />}
      {open && !opened && group.rows.length > VISIBLE && (
        <p className="sv-box-note">{b.shownOf(group.rows.length)}</p>
      )}
    </section>
  );
}
