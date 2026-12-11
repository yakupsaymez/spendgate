/** Half-up rounding of a non-negative rational `numerator / denominator`, in exact integer math. */
export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (2n * numerator + denominator) / (2n * denominator);
}

/** M2: VAT of a line net at a whole-percent rate, half-up; a negative net yields zero VAT. */
export const vatOf = (net: bigint, rate: number): bigint =>
  net < 0n ? 0n : roundHalfUp(net * BigInt(rate), 100n);

type AllocLine = { position: number; netMinor: bigint };

/**
 * AC10.2 / ADR-0004 §5: splits a document-level discount `D` across the lines in proportion to
 * their nets, in integer kuruş. Each line first gets floor(D·net/Σnet); the kuruş left over go one
 * by one to the largest residues, ties to the lower `position`. The result follows the input order,
 * sums to exactly `D` and never exceeds a line's net.
 *
 * `null` = not allocatable (the caller reports ARITHMETIC_MISMATCH): a negative line net, a
 * discount above Σnet, or any discount over a zero Σnet (no division by zero).
 */
export function allocateDiscount(lines: readonly AllocLine[], discount: bigint): bigint[] | null {
  if (discount < 0n || lines.some((l) => l.netMinor < 0n)) return null;
  const total = lines.reduce((sum, l) => sum + l.netMinor, 0n);
  if (discount > total) return null;
  if (discount === 0n) return lines.map(() => 0n);
  const shares = lines.map((l) => (discount * l.netMinor) / total);
  let left = discount - shares.reduce((sum, s) => sum + s, 0n);
  const order = lines
    .map((l, i) => ({ i, position: l.position, residue: (discount * l.netMinor) % total }))
    .sort((a, b) =>
      a.residue === b.residue ? a.position - b.position : a.residue > b.residue ? -1 : 1,
    );
  // left < lines.length, since each floor loses less than one kuruş.
  for (const { i } of order) {
    if (left === 0n) break;
    shares[i] = (shares[i] ?? 0n) + 1n;
    left -= 1n;
  }
  return shares;
}

/** AC10.1: the withheld part of a line's VAT, as a ratio in tenths (5 = 5/10), half-up. */
export function withheldOf(vatMinor: bigint, tenths: number): bigint {
  return roundHalfUp(vatMinor * BigInt(tenths), 10n);
}
