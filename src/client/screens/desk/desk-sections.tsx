import "./desk.css";
import { type ReactNode, useId } from "react";
import { useI18n } from "../../i18n/provider";
import { SvMoney } from "../../ui/savak";
import { ClosedPicker } from "./closed-picker";
import { DeskGroup } from "./desk-group";
import { blockOf, type Group, type GroupKey, isClosedGroup, isSizde } from "./desk-groups";
import type { ClosedRange } from "./desk-range";
import { NoList } from "./desk-states";

const OTHERS: GroupKey = "pending";

type Board = {
  /** Without a list there are no groups, counts or sums: only what happened to it. */
  state: "loading" | "failed" | "ready";
  groups: readonly Group[];
  isOpen: (group: Group) => boolean;
  openId: string | null;
  now: Date;
  onRetry: () => void;
  onToggleGroup: (group: Group) => void;
  onToggleRow: (id: string) => void;
  /** "Belgeyi aç": the row's document full screen. */
  onOpen: (id: string) => void;
};

function Section({
  title,
  groups,
  board,
  mine = false,
  empty,
  head,
  notice,
}: {
  title: string;
  groups: readonly Group[];
  board: Board;
  mine?: boolean;
  empty: ReactNode;
  /** What stands at the end of the head. */
  head?: ReactNode;
  /** A warning between the head and the list. */
  notice?: ReactNode;
}) {
  const { t } = useI18n();
  const id = useId();
  const ready = board.state === "ready";
  return (
    <section className="sv-sec" aria-labelledby={id}>
      <div className="sv-sec-head">
        <h2 id={id} tabIndex={-1}>
          {title}
        </h2>
        {ready && (
          <p className="sv-sec-count">
            {t.desk.board.documents(groups.reduce((sum, g) => sum + g.rows.length, 0))}
          </p>
        )}
        {head}
      </div>
      {notice}
      {board.state !== "ready" && (
        <NoList failed={board.state === "failed"} mine={mine} onRetry={board.onRetry} />
      )}
      {ready && groups.length === 0 && empty && <p className="sv-nothing">{empty}</p>}
      {groups.map((g) => (
        <DeskGroup
          key={g.key}
          group={g}
          open={board.isOpen(g)}
          openId={board.openId}
          now={board.now}
          onToggle={() => board.onToggleGroup(g)}
          onToggleRow={board.onToggleRow}
          onOpen={board.onOpen}
        />
      ))}
    </section>
  );
}

/** What could be submitted now: passed the gate, or expired with nothing in the way. */
function ToSubmit({ groups }: { groups: readonly Group[] }) {
  const { t } = useI18n();
  const rows = groups
    .filter((g) => g.key === "gatePassed" || g.key === "expired")
    .flatMap((g) => g.rows)
    .filter((r) => blockOf(r) === null);
  if (rows.length === 0) return null;
  return (
    <p className="sv-sec-sum">
      {t.desk.board.toSubmit(rows.length)} ·{" "}
      <SvMoney minor={rows.reduce((sum, r) => sum + (r.netMinor ?? 0), 0)} unit />
    </p>
  );
}

/** The Desk's three sections: the operator's work, what waits on others, what is closed. */
export function DeskSections({
  notice,
  done,
  upload,
  range,
  onRange,
  undated,
  onAllPeriods,
  ...board
}: Board & {
  notice: ReactNode;
  /** What was just done, seen and said; empty until then. */
  done: string;
  upload: ReactNode;
  range: ClosedRange;
  onRange: (range: ClosedRange) => void;
  /** AC29.3: open work the chosen month cannot show, for want of a date. */
  undated: number;
  onAllPeriods: () => void;
}) {
  const { t } = useI18n();
  const b = t.desk.board;
  const s = t.desk.states;
  const mine = board.groups.filter((g) => isSizde(g.key));
  const others = board.groups.filter((g) => g.key === OTHERS);
  const closed = board.groups.filter((g) => isClosedGroup(g.key));
  const ready = board.state === "ready";
  const hidden = ready && undated > 0;
  return (
    <div className="sv-cols">
      <div className="sv-col">
        <Section
          title={b.sections.mine}
          groups={mine}
          board={board}
          mine
          notice={
            <>
              {notice}
              {/* On the page before its words, so that they are read out. */}
              <p className="sv-pass" role="status">
                {done}
              </p>
              {hidden && (
                <p className="sv-undated">
                  <span>{t.desk.periods.hidden(undated)}</span>
                  <button type="button" className="sv-link" onClick={onAllPeriods}>
                    {t.desk.periods.all}
                  </button>
                </p>
              )}
            </>
          }
          head={
            <>
              <ToSubmit groups={mine} />
              {upload}
            </>
          }
          empty={
            hidden ? null : (
              <>
                <span className="sv-pass">{s.emptyMine[0]}</span> {s.emptyMine[1]}
              </>
            )
          }
        />
      </div>
      <div className="sv-col">
        <Section title={b.sections.others} groups={others} board={board} empty={s.emptyOthers} />
        <Section
          title={b.sections.closed}
          groups={closed}
          board={board}
          head={ready && <ClosedPicker range={range} onRange={onRange} />}
          empty={s.emptyClosed[range]}
        />
        {ready && <p className="sv-kept">{b.kept}</p>}
      </div>
    </div>
  );
}
