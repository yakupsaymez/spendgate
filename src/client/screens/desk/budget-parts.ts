/** The budget bar's widths, in whole percent of the bar (AC29.13). Pure; display only. */

type Budget = { limitMinor: number; ledgerMinor: number; reservedMinor: number };

export type BarParts = {
  posted: number;
  pending: number;
  mine: number;
  /** What the budget lacks, drawn beyond its wall. */
  short: number;
  /** The need is over twice the budget: the missing part is cut short and marked. */
  cut: boolean;
};

const WALL_MIN = 50;
const WALL_MAX = 98;

/** `limitMinor` is above zero: a budget of zero draws no bar. */
export function barParts(b: Budget, netMinor: number): BarParts {
  const held = b.ledgerMinor + b.reservedMinor;
  const need = held + netMinor;
  const over = need > b.limitMinor;
  // Where the budget ends: the end of the bar, or further left so that what is missing fits.
  const wall = over
    ? Math.max(WALL_MIN, Math.min(WALL_MAX, Math.floor((100 * b.limitMinor) / need)))
    : 100;
  // Cut from the running total, so the rounded parts never add up past the wall.
  const at = (minor: number) => Math.floor((minor * wall) / b.limitMinor);
  const posted = at(b.ledgerMinor);
  const pending = at(held) - posted;
  return {
    posted,
    pending,
    mine: (over ? wall : at(need)) - posted - pending,
    short: 100 - wall,
    cut: need > 2 * b.limitMinor,
  };
}
