import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// AC17.4: unit prices come from src/eval/pricing.json, each with its source URL and the date it
// was read; a price without both is refused by the schema. Prices are integer US cents per
// million tokens and costs integer 1e-8 USD (tokens × cents), so no float money math is done.

const PROVIDERS = ["anthropic", "gemini"] as const;
export type Provider = (typeof PROVIDERS)[number];

const day = z.iso.date();
const entrySchema = z
  .object({
    provider: z.enum(PROVIDERS),
    model: z.string().min(1),
    inputUsdCentsPerMTok: z.int().nonnegative(),
    outputUsdCentsPerMTok: z.int().nonnegative(),
    /** Tiered prices are not modelled: a request above this many input tokens is not costed. */
    maxInputTokensPerRequest: z.int().positive().optional(),
    validFrom: day.optional(),
    validUntil: day.optional(),
    sourceUrl: z.url(),
    retrievedAt: day,
  })
  .refine(
    (e) => !e.validFrom || !e.validUntil || e.validFrom <= e.validUntil,
    "validFrom > validUntil",
  );
export type PriceEntry = z.infer<typeof entrySchema>;

const overlaps = (a: PriceEntry, b: PriceEntry) =>
  (a.validFrom ?? "0000-01-01") <= (b.validUntil ?? "9999-12-31") &&
  (b.validFrom ?? "0000-01-01") <= (a.validUntil ?? "9999-12-31");

export const pricingSchema = z.array(entrySchema).superRefine((entries, ctx) => {
  entries.forEach((a, i) => {
    entries.slice(i + 1).forEach((b) => {
      if (a.provider === b.provider && a.model === b.model && overlaps(a, b)) {
        ctx.addIssue({
          code: "custom",
          message: `two prices valid on one day: ${a.provider} ${a.model}`,
        });
      }
    });
  });
});

export const loadPricing = (file: string) =>
  pricingSchema.parse(JSON.parse(readFileSync(file, "utf8")));

/** pricing.json next to the given module; fileURLToPath decodes spaces and non-ASCII letters. */
export const pricingFileOf = (moduleUrl: string) =>
  fileURLToPath(new URL("./pricing.json", moduleUrl));

/** The entries of one model, and the one valid on the run's day (UTC YYYY-MM-DD), if any. */
export function selectPrice(
  pricing: readonly PriceEntry[],
  provider: Provider,
  model: string,
  runDay: string,
) {
  const entries = pricing.filter((e) => e.provider === provider && e.model === model);
  const valid = entries.find(
    (e) => (e.validFrom ?? "0000-01-01") <= runDay && runDay <= (e.validUntil ?? "9999-12-31"),
  );
  return { entries, valid };
}

export type RequestUsage = {
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number | null;
};
export type Cost =
  | { status: "computed"; usdE8: number }
  | { status: "not-computed"; reason: string };

export const NOT_COSTED = {
  fake: "fake adaptör: sağlayıcı çağrısı yok",
  noUsage: "kullanım verisi yok",
  thinking: "düşünme token'ı belirsiz",
  noModel: "fiyat dosyasında model yok",
  notValid: "koşu tarihinde geçerli fiyat yok (süresi doldu ya da başlamadı)",
  tier: "kademe: istek girdi token'ı eşiği aşıyor",
} as const;

/** One case's cost; every reason it cannot be computed is named instead of guessed. */
export function costOf(
  pricing: readonly PriceEntry[],
  provider: Provider | "fake",
  model: string,
  requests: readonly RequestUsage[],
  runDay: string,
): Cost {
  const no = (reason: string): Cost => ({ status: "not-computed", reason });
  if (provider === "fake") return no(NOT_COSTED.fake);
  if (requests.length === 0) return no(NOT_COSTED.noUsage);
  // Owner decision (docs/discovery/slice-17.md §4): the Interactions reference does not say
  // whether total_output_tokens includes thought tokens, while the price includes them.
  if (provider === "gemini") return no(NOT_COSTED.thinking);
  const { entries, valid } = selectPrice(pricing, provider, model, runDay);
  if (entries.length === 0) return no(NOT_COSTED.noModel);
  if (!valid) return no(NOT_COSTED.notValid);
  const max = valid.maxInputTokensPerRequest;
  if (max !== undefined && requests.some((r) => r.inputTokens > max)) return no(NOT_COSTED.tier);
  const usdE8 = requests.reduce(
    (sum, r) =>
      sum +
      r.inputTokens * valid.inputUsdCentsPerMTok +
      r.outputTokens * valid.outputUsdCentsPerMTok,
    0,
  );
  return { status: "computed", usdE8 };
}

/** 1e-8 USD as a decimal string, integer arithmetic only. */
export function formatUsdE8(usdE8: number): string {
  const frac = usdE8 % 100_000_000;
  return `$${(usdE8 - frac) / 100_000_000}.${String(frac).padStart(8, "0")}`;
}
