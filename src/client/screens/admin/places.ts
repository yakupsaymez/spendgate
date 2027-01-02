/**
 * An edited row stays where it is until the page is reloaded (Slice 37): `before` keeps its order,
 * and a row not seen yet goes after the one it follows in the server's `listed` order.
 */
export function keepPlaces(before: readonly string[], listed: readonly string[]): string[] {
  const kept = before.filter((id) => listed.includes(id));
  listed.forEach((id, i) => {
    if (kept.includes(id)) return;
    const previous = listed[i - 1];
    kept.splice(previous === undefined ? 0 : kept.indexOf(previous) + 1, 0, id);
  });
  return kept;
}
