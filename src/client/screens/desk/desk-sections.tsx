import "./desk.css";
import { useId } from "react";
import { useI18n } from "../../i18n/provider";
import { SvMoney } from "../../ui/savak";
import { DeskGroup } from "./desk-group";
import { blockOf, type Group, type GroupKey, isSizde } from "./desk-groups";

const OTHERS: GroupKey = "pending";

type Board = {
  groups: readonly Group[];
  isOpen: (group: Group) => boolean;
  openId: string | null;
  now: Date;
  onToggleGroup: (group: Group) => void;
  onToggleRow: (id: string) => void;
  /** "Belgeyi aç": the row's document full screen. */
  onOpen: (id: string) => void;
};

function Section({
  title,
  groups,
  board,
  children,
}: {
  title: string;
  groups: readonly Group[];
  board: Board;
  children?: React.ReactNode;
}) {
  const id = useId();
  return (
    <section className="sv-sec" aria-labelledby={id}>
      <div className="sv-sec-head">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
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
export function DeskSections(board: Board) {
  const { t } = useI18n();
  const b = t.desk.board;
  const mine = board.groups.filter((g) => isSizde(g.key));
  const others = board.groups.filter((g) => g.key === OTHERS);
  const closed = board.groups.filter((g) => !isSizde(g.key) && g.key !== OTHERS);
  const count = mine.reduce((sum, g) => sum + g.rows.length, 0);
  return (
    <div className="sv-cols">
      <div className="sv-col">
        <Section title={b.sections.mine} groups={mine} board={board}>
          <p className="sv-sec-count">{b.documents(count)}</p>
          <ToSubmit groups={mine} />
        </Section>
      </div>
      <div className="sv-col">
        <Section title={b.sections.others} groups={others} board={board} />
        <Section title={b.sections.closed} groups={closed} board={board} />
        <p className="sv-kept">{b.kept}</p>
      </div>
    </div>
  );
}
