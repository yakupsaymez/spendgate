import { describe, expect, it } from "vitest";
import { blockOf, deskGroups, submitStateOf } from "../src/client/screens/desk/desk-groups";
import { BLOCKS, precheck, row } from "./desk-group-rows";

const keyOf = (r: ReturnType<typeof row>) => deskGroups([r])[0]?.key;

describe("desk groups: the four blocks", () => {
  it.each(BLOCKS)("$name: passed the gate → cannot be submitted", ({ name, overrides }) => {
    const r = row({ status: "EXTRACTED", ...overrides });
    expect(blockOf(r)?.kind).toBe(name);
    expect(keyOf(r)).toBe("unsubmittable");
  });

  it.each(BLOCKS)("$name: expired", ({ name, overrides }) => {
    const r = row({ status: "EXPIRED", ...overrides });
    expect(blockOf(r)?.kind).toBe(name);
    expect(keyOf(r)).toBe(name === "ARCHIVED" ? "unsubmittable" : "expired");
    expect(submitStateOf(r, { stale: false })).toMatchObject({
      kind: "stopped",
      block: { kind: name },
    });
  });

  it("stops an archived department's document even when the pre-check says OK", () => {
    const r = row({ departmentArchived: true, precheck: precheck("OK") });
    expect(submitStateOf(r, { stale: false })).toEqual({
      kind: "stopped",
      block: { kind: "ARCHIVED" },
    });
  });

  it.each(["PERIOD_CLOSED", "NO_ENVELOPE", "SHORT"] as const)(
    "names the archived department before %s",
    (kind) => {
      expect(blockOf(row({ departmentArchived: true, precheck: precheck(kind) }))).toEqual({
        kind: "ARCHIVED",
      });
    },
  );

  it("carries the missing amount of a short budget", () => {
    expect(blockOf(row({ precheck: precheck("SHORT") }))).toEqual({
      kind: "SHORT",
      shortMinor: 2_500,
    });
  });
});

describe("desk groups: can it be submitted", () => {
  const ok = { precheck: precheck("OK") };

  it("is ready for a passed or expired document with room", () => {
    expect(submitStateOf(row(ok), { stale: false })).toEqual({ kind: "ready" });
    expect(submitStateOf(row({ status: "EXPIRED", ...ok }), { stale: false })).toEqual({
      kind: "ready",
    });
  });

  it("a stale list stops only an unblocked document and never changes its group", () => {
    const free = row(ok);
    expect(submitStateOf(free, { stale: true })).toEqual({
      kind: "stopped",
      block: { kind: "OFFLINE" },
    });
    expect(keyOf(free)).toBe("gatePassed");
    const short = row({ precheck: precheck("SHORT") });
    expect(submitStateOf(short, { stale: true })).toMatchObject({ block: { kind: "SHORT" } });
  });

  it.each(["RESERVED", "POSTED", "REJECTED", "DISCARDED", "REVERSED", "QUARANTINED"] as const)(
    "offers nothing for %s, even when the list is stale",
    (status) => {
      expect(submitStateOf(row({ status }), { stale: true })).toEqual({ kind: "none" });
    },
  );

  it("offers nothing without an amount", () => {
    expect(submitStateOf(row({ netMinor: null }), { stale: false })).toEqual({ kind: "none" });
  });

  it("believes the fresh status of the open document over the row", () => {
    expect(submitStateOf(row(ok), { stale: false, status: "RESERVED" })).toEqual({
      kind: "none",
    });
    expect(submitStateOf(row({ status: "RESERVED" }), { stale: false, status: "EXPIRED" })).toEqual(
      { kind: "ready" },
    );
  });
});
