import { useState } from "react";
import type { DeskRow } from "../../../contracts/desk";
import { useClosedRange } from "./closed-picker";
import {
  deskGroups,
  firstOpenGroup,
  type Group,
  type GroupKey,
  isClosedGroup,
} from "./desk-groups";
import { type ClosedRange, inClosedRange, undatedOpenCount, widenedRange } from "./desk-range";

type View = {
  /** All open work and this week's or month's closed documents. */
  listed: readonly DeskRow[];
  /** The row the address asks for, if the Desk answered with it. */
  linked: DeskRow | null;
  /** The row open in the list. */
  openId: string | null;
  /** The month the operator chose. */
  chosen: string | null;
  now: Date;
};

const holds = (g: Group, id: string | null) => g.rows.some((r) => r.id === id);

/** Which rows the list draws, under which period and range, and which groups stand open. */
export function useDeskView({ listed, linked, openId, chosen, now }: View) {
  /** What the operator opened or closed by hand; the rest follows the rules below. */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const { range, choose } = useClosedRange(linked, now);

  /** The linked document is of another month: the filter gives way while it is the open one. */
  const lifted = chosen !== null && linked !== null && linked.period !== chosen;
  const period = lifted ? null : chosen;
  const inPeriod = chosen ? listed.filter((r) => r.period === chosen) : listed;
  const groups = deskGroups(inClosedRange(period ? inPeriod : listed, range, now));
  const first = firstOpenGroup(groups);

  // A closed group is remembered per range: under Bugün they come open, else shut (rule 12).
  const keyOf = (key: GroupKey, at: ClosedRange) => (isClosedGroup(key) ? `${key}:${at}` : key);
  const isOpen = (g: Group) =>
    toggled[keyOf(g.key, range)] ??
    (g.key === first || holds(g, openId) || (range === "today" && isClosedGroup(g.key)));
  const setOpen = (key: GroupKey, open: boolean, at: ClosedRange = range) =>
    setToggled((v) => ({ ...v, [keyOf(key, at)]: open }));

  /** Opens the group the row will stand in once the range has widened to it. */
  const openGroupOf = (row: DeskRow) => {
    const group = deskGroups(listed).find((g) => holds(g, row.id));
    if (group) setOpen(group.key, true, widenedRange(row, range, now));
  };
  /** Pinned as it is now, so closing a row does not close its group. */
  const pinGroupOf = (id: string) => {
    const group = groups.find((g) => holds(g, id));
    if (group) setOpen(group.key, isOpen(group));
  };

  return {
    range,
    chooseRange: choose,
    period,
    lifted,
    inPeriod,
    groups,
    undated: undatedOpenCount(listed, period),
    isOpen,
    setOpen,
    openGroupOf,
    pinGroupOf,
  };
}
