import { describe, expect, it } from "vitest";
import { allocateDiscount, withheldOf } from "../src/domain/invoice-math";

const lines = (...nets: number[]) => nets.map((n, position) => ({ position, netMinor: BigInt(n) }));
const sum = (xs: readonly bigint[]) => xs.reduce((a, b) => a + b, 0n);

describe("allocateDiscount — AC10.2 deterministic integer-kuruş allocation", () => {
  it("allocates exactly D, proportionally, never above a line's net", () => {
    const input = lines(300_000, 50_000, 12_345);
    const alloc = allocateDiscount(input, 10_001n);
    expect(alloc).not.toBeNull();
    const a = alloc as bigint[];
    expect(sum(a)).toBe(10_001n);
    a.forEach((x, i) => {
      expect(x >= 0n).toBe(true);
      expect(x <= (input[i]?.netMinor ?? 0n)).toBe(true);
    });
    // Floor shares 8_280 / 1_380 / 340 leave 1 kuruş; it goes to the largest residue (line 3).
    expect(a).toEqual([8_280n, 1_380n, 341n]);
  });

  it("D = 0 allocates nothing", () => {
    expect(allocateDiscount(lines(100, 200), 0n)).toEqual([0n, 0n]);
  });

  it("D == Σnet is valid: every line is fully discounted", () => {
    expect(allocateDiscount(lines(100, 250, 0), 350n)).toEqual([100n, 250n, 0n]);
  });

  it("D > Σnet cannot be allocated", () => {
    expect(allocateDiscount(lines(100, 250), 351n)).toBeNull();
  });

  it("Σnet = 0: D = 0 gives zeros, D > 0 cannot be allocated (no division by zero)", () => {
    expect(allocateDiscount(lines(0, 0), 0n)).toEqual([0n, 0n]);
    expect(allocateDiscount(lines(0, 0), 1n)).toBeNull();
  });

  it("a negative line net blocks the allocation, even for D = 0", () => {
    expect(allocateDiscount(lines(100, -1), 10n)).toBeNull();
    expect(allocateDiscount(lines(100, -1), 0n)).toBeNull();
  });

  it("zero-net lines receive nothing", () => {
    const alloc = allocateDiscount(lines(0, 1, 0, 1), 1n) as bigint[];
    expect(alloc[0]).toBe(0n);
    expect(alloc[2]).toBe(0n);
  });

  it("ties on the residue go to the lower position", () => {
    expect(allocateDiscount(lines(100, 100, 100), 1n)).toEqual([1n, 0n, 0n]);
    expect(allocateDiscount(lines(100, 100, 100), 2n)).toEqual([1n, 1n, 0n]);
  });

  it("the result depends on position, not on the input order", () => {
    const input = lines(700, 300, 300, 1);
    const straight = allocateDiscount(input, 5n) as bigint[];
    const shuffled = [input[2], input[0], input[3], input[1]] as typeof input;
    const back = allocateDiscount(shuffled, 5n) as bigint[];
    const byPosition = new Map(shuffled.map((l, i) => [l.position, back[i]]));
    expect(straight).toEqual(input.map((l) => byPosition.get(l.position)));
    expect(straight).toEqual([3n, 1n, 1n, 0n]);
  });
});

describe("withheldOf — AC10.1 withholding in tenths, half-up", () => {
  it("rounds the withheld VAT half-up", () => {
    expect(withheldOf(20_000n, 5)).toBe(10_000n);
    expect(withheldOf(15n, 5)).toBe(8n); // 7.5 → 8
    expect(withheldOf(14n, 7)).toBe(10n); // 9.8 → 10
    expect(withheldOf(20_000n, 0)).toBe(0n);
    expect(withheldOf(20_000n, 10)).toBe(20_000n);
  });
});
