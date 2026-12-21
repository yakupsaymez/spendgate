import { z } from "zod";

/**
 * AC23C.3: what makes `ops_state/run.json` valid, for its writer (ops) and its reader (the monitor)
 * alike. A date is any text `Date` can parse; an absent or null one is null. Fields not named here
 * are kept and never make the record corrupt.
 */
const dateText = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)))
  .nullish();

const opsRunStateSchema = z.looseObject({
  status: z.enum(["running", "ok", "failed", "config_error"]),
  lastSuccessAt: dateText,
  lastAttemptAt: dateText,
  startedAt: dateText,
  /** Set when ops found the file corrupt; removed after a later success and 2 h. */
  corruptAt: dateText,
});
export type OpsRunState = z.infer<typeof opsRunStateSchema>;

/** Fixed words only: the reason is logged, the content never is. */
export type CorruptReason = "invalid_json" | "invalid_record" | "unreadable";

export function parseOpsRunState(
  raw: string,
): { ok: true; state: OpsRunState } | { ok: false; reason: CorruptReason } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
  const parsed = opsRunStateSchema.safeParse(json);
  return parsed.success
    ? { ok: true, state: parsed.data }
    : { ok: false, reason: "invalid_record" };
}
