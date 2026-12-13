import { z } from "zod";
import { KINDS, ORIGINS } from "./cases";
import { formatUsdE8, type PriceEntry } from "./pricing";

// AC17.1 / AC17.3: one table per origin × kind, never a blended score. The report is checked
// against its own schema before it is written (AC17.6: CI validates the format).

const OUTCOMES = [
  "EXTRACTED",
  "PARSE_FAILED",
  "UNSUPPORTED_CONTENT",
  "ARITHMETIC_MISMATCH",
] as const;
const score = z.object({ correct: z.int().nonnegative(), total: z.int().nonnegative() });
const cost = z.discriminatedUnion("status", [
  z.object({ status: z.literal("computed"), usdE8: z.int().nonnegative() }),
  z.object({ status: z.literal("not-computed"), reason: z.string().min(1) }),
]);

const caseResult = z.object({
  id: z.string(),
  origin: z.enum(ORIGINS),
  kind: z.enum(KINDS),
  outcome: z.enum(OUTCOMES),
  expectedOutcome: z.enum(OUTCOMES),
  cause: z.string().nullable(),
  fields: z.record(z.string(), score),
  latencyMs: z.int().nonnegative(),
  cost,
});
export type CaseResult = z.infer<typeof caseResult>;

const group = z.object({
  origin: z.enum(ORIGINS),
  kind: z.enum(KINDS),
  cases: z.int().positive(),
  extractedWithoutCorrection: score,
  expectedOutcomeMatched: score,
  fieldAccuracy: z.record(z.string(), score),
  quarantine: z.object({
    PARSE_FAILED: z.int().nonnegative(),
    UNSUPPORTED_CONTENT: z.int().nonnegative(),
    ARITHMETIC_MISMATCH: z.int().nonnegative(),
    DUPLICATE_CONFLICT: z.literal("ölçülmedi"),
  }),
  latencyMs: z.object({ median: z.int().nonnegative(), max: z.int().nonnegative() }),
  costPerDocument: z.object({
    computedCases: z.int().nonnegative(),
    averageUsdE8: z.int().nonnegative().nullable(),
    notComputed: z.record(z.string(), z.int().positive()),
  }),
});

export const reportSchema = z.object({
  generatedAt: z.iso.datetime(),
  adapter: z.enum(["fake", "anthropic", "gemini"]),
  model: z.string(),
  manifest: z.string(),
  notices: z.array(z.string()).min(1),
  prices: z.array(
    z
      .object({
        model: z.string(),
        inputUsdCentsPerMTok: z.int(),
        outputUsdCentsPerMTok: z.int(),
        validFrom: z.iso.date().optional(),
        validUntil: z.iso.date().optional(),
        sourceUrl: z.url(),
        retrievedAt: z.iso.date(),
        /** The entry valid on the run's day (AC17.4). */
        applied: z.boolean(),
      })
      .loose(),
  ),
  groups: z.array(group).min(1),
  cases: z.array(caseResult).min(1),
});
export type Report = z.infer<typeof reportSchema>;

export const NOTICE = {
  noReal:
    "Bu rapor sağlayıcı seçimine dayanak olamaz: sette `real` kökenli vaka yok (ADR-0008 §11).",
  duplicate:
    'Mükerrer kapısı bu düzenekte ölçülmez: düzenek veritabanından bağımsızdır (`keyTaken=false`); D1, ETTN ve `file_sha256` denetlenmez, `DUPLICATE_CONFLICT` satırı "ölçülmedi" yazar.',
  ascii:
    "Sentetik belgeler Türkçe karakterleri (ç ğ ı İ ö ş ü) ASCII'ye çevirerek basar; bu vakalar Türkçe karakter okumayı ölçmez.",
  noFlags: "Beyan gerekmedi: `real` vaka sağlayıcıya gönderilmedi.",
  flags: (names: readonly string[]) =>
    `Beyan: ${names.join(", ")}. Bayraklar beyandır, doğrulanmadı (ücretli katman ve KVKK uygunluğu düzenekçe denetlenemez).`,
} as const;

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[(s.length - 1) >> 1] ?? 0;
};

function groupOf(origin: CaseResult["origin"], kind: CaseResult["kind"], rows: CaseResult[]) {
  const fieldAccuracy: Record<string, z.infer<typeof score>> = {};
  for (const r of rows) {
    for (const [f, s] of Object.entries(r.fields)) {
      const acc = fieldAccuracy[f] ?? { correct: 0, total: 0 };
      fieldAccuracy[f] = { correct: acc.correct + s.correct, total: acc.total + s.total };
    }
  }
  const count = (o: (typeof OUTCOMES)[number]) => rows.filter((r) => r.outcome === o).length;
  const computed = rows.flatMap((r) => (r.cost.status === "computed" ? [r.cost.usdE8] : []));
  const notComputed: Record<string, number> = {};
  for (const r of rows) {
    if (r.cost.status === "not-computed") {
      notComputed[r.cost.reason] = (notComputed[r.cost.reason] ?? 0) + 1;
    }
  }
  return {
    origin,
    kind,
    cases: rows.length,
    extractedWithoutCorrection: { correct: count("EXTRACTED"), total: rows.length },
    expectedOutcomeMatched: {
      correct: rows.filter((r) => r.outcome === r.expectedOutcome).length,
      total: rows.length,
    },
    fieldAccuracy,
    quarantine: {
      PARSE_FAILED: count("PARSE_FAILED"),
      UNSUPPORTED_CONTENT: count("UNSUPPORTED_CONTENT"),
      ARITHMETIC_MISMATCH: count("ARITHMETIC_MISMATCH"),
      DUPLICATE_CONFLICT: "ölçülmedi" as const,
    },
    latencyMs: {
      median: median(rows.map((r) => r.latencyMs)),
      max: Math.max(...rows.map((r) => r.latencyMs)),
    },
    costPerDocument: {
      computedCases: computed.length,
      // Integer 1e-8 USD; the remainder of the division is dropped (sub-1e-8 USD).
      averageUsdE8: computed.length > 0 ? Math.floor(sum(computed) / computed.length) : null,
      notComputed,
    },
  };
}

export function buildReport(input: {
  generatedAt: string;
  adapter: Report["adapter"];
  model: string;
  manifest: string;
  notices: string[];
  prices: readonly (PriceEntry & { applied: boolean })[];
  cases: CaseResult[];
}): Report {
  const groups = ORIGINS.flatMap((origin) =>
    KINDS.flatMap((kind) => {
      const rows = input.cases.filter((c) => c.origin === origin && c.kind === kind);
      return rows.length > 0 ? [groupOf(origin, kind, rows)] : [];
    }),
  );
  const prices = input.prices.map((p) => ({ ...p }));
  return reportSchema.parse({ ...input, prices, groups });
}

/** Integer US cents as dollars, without float arithmetic. */
const usd = (cents: number) =>
  `$${(cents - (cents % 100)) / 100}.${String(cents % 100).padStart(2, "0")}`;
const KIND_LABEL = { digital: "dijital PDF", scan: "tarama-fotoğraf" } as const;
const ratio = ({ correct, total }: { correct: number; total: number }) =>
  total === 0 ? "—" : `${correct}/${total} (%${Math.round((correct * 1000) / total) / 10})`;
const costLine = (c: Report["groups"][number]["costPerDocument"]) => {
  const reasons = Object.entries(c.notComputed).map(([r, n]) => `hesaplanmadı (${r}): ${n} vaka`);
  const avg =
    c.averageUsdE8 === null ? [] : [`${formatUsdE8(c.averageUsdE8)} (${c.computedCases} vaka)`];
  return [...avg, ...reasons].join("; ");
};

export function renderMarkdown(r: Report): string {
  const out = [
    `# Ayrıştırıcı değerlendirme raporu — ${r.adapter} (${r.model})`,
    "",
    ...r.notices.map((n) => `> ${n}`),
    "",
    `Manifest: \`${r.manifest}\` · Üretildi: ${r.generatedAt}`,
    "",
    "## Fiyatlar (AC17.4)",
    "",
    ...(r.prices.length === 0
      ? ["Bu model için fiyat girdisi yok."]
      : r.prices.map(
          (p) =>
            `- ${p.model}: girdi ${usd(p.inputUsdCentsPerMTok)} / çıktı ${usd(p.outputUsdCentsPerMTok)} (1M token); ` +
            `geçerlilik ${p.validFrom ?? "—"} → ${p.validUntil ?? "—"}; ` +
            `kaynak ${p.sourceUrl}, alındığı tarih ${p.retrievedAt}; ` +
            (p.applied ? "**bu koşuda uygulanan girdi**" : "bu koşuda uygulanmadı"),
        )),
  ];
  for (const g of r.groups) {
    out.push(
      "",
      `## Köken: ${g.origin} · Tür: ${KIND_LABEL[g.kind]} (${g.cases} vaka)`,
      "",
      "| Ölçü | Değer |",
      "| :--- | :--- |",
      `| Düzeltmesiz EXTRACTED | ${ratio(g.extractedWithoutCorrection)} |`,
      `| Beklenen sonuç tuttu | ${ratio(g.expectedOutcomeMatched)} |`,
      `| PARSE_FAILED | ${g.quarantine.PARSE_FAILED} |`,
      `| UNSUPPORTED_CONTENT | ${g.quarantine.UNSUPPORTED_CONTENT} |`,
      `| ARITHMETIC_MISMATCH | ${g.quarantine.ARITHMETIC_MISMATCH} |`,
      `| DUPLICATE_CONFLICT | ${g.quarantine.DUPLICATE_CONFLICT} |`,
      `| Gecikme (medyan / en çok) | ${g.latencyMs.median} ms / ${g.latencyMs.max} ms |`,
      `| Belge başı maliyet | ${costLine(g.costPerDocument)} |`,
      "",
      "| Alan | Doğruluk |",
      "| :--- | :--- |",
      ...Object.entries(g.fieldAccuracy).map(([f, s]) => `| ${f} | ${ratio(s)} |`),
    );
  }
  out.push(
    "",
    "## Vakalar",
    "",
    "| Vaka | Köken | Tür | Sonuç | Beklenen | Sebep | ms | Maliyet |",
  );
  out.push("| :--- | :--- | :--- | :--- | :--- | :--- | ---: | :--- |");
  for (const c of r.cases) {
    const money =
      c.cost.status === "computed" ? formatUsdE8(c.cost.usdE8) : `hesaplanmadı (${c.cost.reason})`;
    out.push(
      `| ${c.id} | ${c.origin} | ${KIND_LABEL[c.kind]} | ${c.outcome} | ${c.expectedOutcome} | ${c.cause ?? "—"} | ${c.latencyMs} | ${money} |`,
    );
  }
  return `${out.join("\n")}\n`;
}
