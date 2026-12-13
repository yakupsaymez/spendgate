# Dilim 17 — Keşif ve Ön Koşul Kanıtı

Dal: `slice/17-eval-harness`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; sonradan tamamlanacak kanıt `| KALAN: <adım>` ile yazılır.
Kaynaklar 2026-12-13'te okundu. `ai.google.dev` sayfaları 301 ile `aistudio.google.com`'a yönleniyor; Google sayfalarında "Last updated" tarihi yok.

## Ön koşullar

- **G17.1** İSTEĞE BAĞLI YOK: anahtar yok; gerçek koşu yapılmaz. Düzenek fake adaptör + sentetik setle kapanır; anahtarsız gerçek adaptör komutu eksik değişkeni adıyla söyleyip sıfırdan farklı kodla durur (AC17.6).
- **G17.2** İSTEĞE BAĞLI YOK: `eval/private/` boş. Tarama/fotoğraf tablosu yalnız `synthetic-degraded` vakalarla dolar; raporun başında "Bu rapor sağlayıcı seçimine dayanak olamaz" uyarısı basılır (AC17.3).
- **G17.3** İSTEĞE BAĞLI YOK: 20 gerçek fatura yok. ADR-0009 `Proposed` kalır, karar bölümü boştur (AC17.8).
- **K17.1** KARŞILANDI: Gemini **Interactions API** (`POST /v1beta/interactions`; sayfa: "The Interactions API is the recommended standard API for all new projects and applications using Gemini") `response_format: {type: "text", mime_type: "application/json", schema}` ile şemalı çıktıyı zorlar ("Enforces that the generated response is a JSON object that complies with the JSON schema specified in this field"). Araçsız çağrı: `tools` isteğe bağlı, `tool_choice` `none` değerini alır; adaptör `tools` göndermez ve `tool_choice: "none"` yazar. `store` ("Whether to store the response and request for later retrieval") varsayılanı yazılmamış → adaptör `store: false` gönderir. Durum: `status` ∈ `in_progress, requires_action, completed, failed, cancelled, incomplete, requires_continuation`; `incomplete` = "completed, but contains incomplete results (e.g. hitting max_tokens)". Yanıtta **yapılandırılmış ret/güvenlik alanı yoktur** (sayfanın tamamı okundu; yalnız `status` ve kodu serbest URI metni olan `errors[]`). Şema alt kümesi (`TextResponseFormat.schema`, verbatim): "`minLength`, `maxLength`, `minProperties`, `maxProperties`, `uniqueItems`, `contains`, `minContains`, and `maxContains` are ignored and not enforced… `minItems` and `maxItems` are enforced"; karmaşık şema 400 `INVALID_ARGUMENT`. Bu yüzden sınırlar Anthropic'teki gibi kabukta `extractionSchema.safeParse` ile zorlanır. `generateContent` + `responseJsonSchema` birincil metinde doğrulanamadı; kullanılmaz. Kaynak: https://aistudio.google.com/api-reference/interactions , https://aistudio.google.com/docs/structured-output | KALAN: merge sonrası — güvenlik engelinin canlı yanıt biçimi ilk gerçek koşuda doğrulanır (#87).
- **K17.2** KARŞILANDI: Fiyatlar (USD / 1M token, girdi/çıktı). Gemini https://aistudio.google.com/docs/pricing : `gemini-3.8-flash` "$0.75 through December 31, 2026" / "$3.75 through December 31, 2026", "$1.50 starting January 1, 2027" / "$7.50 starting January 1, 2027" (satır adı "Output price (including thinking tokens)"); `gemini-4-hydrogen` 1.50/7.50; `gemini-4-neon` 3/15; `gemini-4-carbon` 4/20. Anthropic https://platform.claude.com/docs/en/about-claude/pricing : Sonnet 5.5 2/10; Opus 5.5 4/20; Haiku 5.5 0.10/0.50 istek ≤100.000 token, üstü 0.50/2.50. Ürün sahibinin eleştirmeni iki fiyat sayfasını aynı gün okudu; rakamlar aynı. **Veri kullanımı** https://aistudio.google.com/docs/terms (Effective March 23, 2026): ücretsiz katmanda "Google uses the content you submit to the Services and any generated responses to provide, improve…", "human reviewers may read, annotate, and process your API input and output", "Do not submit sensitive, confidential, or personal information to the Unpaid Services"; ücretli katmanda "Google doesn't use your prompts (including associated system instructions, cached content, and files…", "Google logs prompts and responses for a limited period of time" (yalnız kötüye kullanım tespiti için), veri "may be stored transiently or cached in any country in which Google or its agents maintain facilities". Yurt dışı aktarım (KVKK) açık soru olarak ADR-0009'a yazılır; karar ürün sahibindedir (aşağıda).

## Ürün sahibi kararları (plan onayı, 2026-12-13)

1. `real` kökenli vaka hangi sağlayıcı olursa olsun yalnız `EVAL_REAL_DATA_CONFIRMED=kvkk` ile gönderilir; Gemini'ye ayrıca `EVAL_GEMINI_PAID_TIER=confirmed` gerekir. Eksikse koşu, hiçbir çağrı yapmadan, değişkenin adını söyleyip durur. Rapor bu bayrakların beyan olduğunu, doğrulama olmadığını yazar.
2. 15 dosya sınırı (`.claude/skills/slice-start/SKILL.md:18`, `docs/ROADMAP.md:108`) aşımı gerekçesiyle kabul edildi; gerekçe PR gövdesine yazılır.
3. Commit sırası: (1) bu dosya → (2) refactor (ortak kapı + ortak istem; testlere dokunulmaz, tam kapı yeşil) → (3) kırmızı testler ile uygulama **tek commit** (#60: pre-commit tam kapısı kırmızı testi reddeder) → belgeler. Önce-kırmızı raporu aşağıdaki tabloya yazılır.
4. Gemini maliyeti: fiyat sayfası çıktı fiyatını "including thinking tokens" diye verir. Interactions referansı (`usage`): `total_output_tokens` "Total number of tokens across all the generated responses.", `total_thought_tokens` "Number of tokens of thoughts for thinking models.", `total_tokens` "Total token count for the interaction request (prompt + responses + other internal tokens)." `total_output_tokens`'ın düşünme token'larını içerip içermediği **yazılmamış**; tek örnekte 7 + 23 + 49 = 79 ayrı olduklarını düşündürür, ama örnek kural değildir. **Karar:** doğrulanamadığı için Gemini maliyeti "hesaplanmadı (düşünme token'ı belirsiz)" yazılır; token sayıları raporda yine görünür.
5. `pricing.json` girdileri isteğe bağlı `validFrom`/`validUntil` taşır; koşu tarihine göre geçerli girdi seçilir. `gemini-3.8-flash` için iki girdi: `validUntil: 2026-12-31` 0.75/3.75 ve `validFrom: 2027-01-01` 1.50/7.50. Aynı tarihe iki geçerli girdi düşerse şema reddeder. (Gemini maliyeti 4. madde yüzünden şimdilik hesaplanmaz; seçim kuralı yine testlidir ve Anthropic girdileri için çalışır.)
6. Gemini `completed` yanıtında tam olarak bir `model_output` adımı ve onun içinde tam olarak bir `text` içeriği beklenir; sıfır ya da birden çok → `MALFORMED_OUTPUT`.
7. Eval kuralları `docs/PRODUCT.md`'de yeni "Değerlendirme (V)" grubuna V1, V2… kimlikleriyle girer; Q5 ve H4'ün daraltılması yerinde kalır.

## Keşif bulguları (`file:line`)

**Port ve adaptör**
- `src/server/llm/extractor.ts:4-13` hata sebepleri (`TIMEOUT, REFUSAL, MAX_TOKENS, MALFORMED_OUTPUT, UNSUPPORTED_MEDIA, PROVIDER_ERROR`), hepsi PARSE_FAILED; :19 `ExtractionResult`; :21-23 `LLMExtractorPort`; :30-40 `FakeLLMAdapter` (dosya adına göre).
- `src/server/llm/config.ts:9-13` `createExtractor` tek kablolama; seçim `src/server/env.ts:99-118` `llmConfig` (production'da fake reddi :101-106).
- `src/server/llm/anthropic.ts`: `fetch` enjeksiyonu :16-17 ve :100; şema `zodOutputFormat` :24-25; medya izin listesi :27-30; `SYSTEM_PROMPT` :32-45 (enjeksiyon izolasyonu :34); `INSTRUCTION` :47; base64 sarmalama `documentBlock` :63-72; `stop_reason` önce okunur :75-89; araç verilmez :108-114.
- `tests/anthropic-adapter.test.ts:155` şema alt kümesi testi deseni; :232-267 env testleri.

**Kapı**
- `src/server/document-store.ts:207-253` `persistExtraction`: Zod :213-216 (`SCHEMA_INVALID` ya da adaptör sebebi `insertParseFailed` :188), `validateExtraction` :218, XML sebebi önceliği :220, mükerrer :231-232, audit :236-238, yarış ve `PERSIST_REJECTED` :243-252.
- `src/domain/document.ts:163-173` `validateExtraction` (UNSUPPORTED > ARITHMETIC), :178-184 `applyDuplicateGate`.
- `src/server/einvoice/extract.ts:13-25` `extractEinvoice` → `REJECTED | PARSE_FAILED | MAPPED`; `src/server/einvoice/map.ts:37-46` `Mapped` (`causes`, `extraction | null`), :151-187 `mapInvoice`.
- Mükerrer kapısı DB ister: `src/server/duplicate-key.ts` (`takenKey`, `fileHolder`, index adları :8-12). Eval DB'siz olduğundan `applyDuplicateGate(reason, false)` kullanır; `DUPLICATE_CONFLICT` raporda "ölçülmedi".

**Persistance davranışını bugün koruyan testler** (refactor commit'inde dokunulmaz)
- `tests/documents.test.ts` :11 AC1.1, :22 AC1.2, :26 AC1.3, :32 AC1.4, :40 AC1.5, :48 AC1.6, :67 AC1.7, :166 AC1.7 (oran).
- `tests/duplicates.test.ts` :104 "ARITHMETIC_MISMATCH wins over DUPLICATE_CONFLICT", :181 / :197 AC2.5, :233 boş fatura no → PARSE_FAILED.
- `tests/anthropic-adapter.test.ts` :56 AC3.1 rota + audit, :63 AC3.2, :111 AC3.3 araç yok, :187 AC3.4.
- `tests/einvoice-upload.test.ts` :118 AC15.3, :130 AC15.6, :190 E1, :250 DUPLICATE; `tests/einvoice-gate-parity.test.ts` :178 / :186 D1.
- `npm run test:replay` (`documents` + `duplicates`, kayıtlı Anthropic yanıtıyla).

**Kapılar ve yollar**
- `scripts/check-boundaries.mjs:11` taranan kökler `src, tests, e2e`; :12 saf katmanlar; :18-36 yasaklar. `src/eval/` → uygulama yönü için kural yok (eklenir).
- `package.json` `check` (tek satır), `check:process`, knip `project` (entry yok).
- `.gitignore:19` `var/` → `git check-ignore -v var/reports/eval/x.json` = `.gitignore:19:var/	var/reports/eval/x.json`. `eval/private/` bugün yok sayılmıyor (`git check-ignore` boş döndü).
- `.dockerignore` `var/` içeriyor, `eval/` içermiyor; `Dockerfile:13` `COPY . .` → eklenir.
- `tsconfig.json` `include: src, tests, e2e…` → `src/eval/` tsc kapsamında. `vitest.config.ts` `tests/**/*.test.ts`.

**Issue'lar**
- #86 (idea): devir paketi `.claude/settings.local.json` varlığını ve izin kurallarını bassın.
- #87 (idea): Gemini güvenlik yanıt biçimini ilk gerçek koşuda doğrula.

## Önce-kırmızı raporu

Yöntem: yeni ve değişen test dosyaları, uygulama olmadan, refactor commit'i `dcc0992` üzerinde ayrı bir `git worktree`'de (scratchpad) koşuldu; sonra worktree silindi. Testler uygulamayla aynı oturumda yazıldığı için "kırmızı" çoğunlukla modülün yokluğudur; davranış düzeyindeki kırmızı `check-boundaries` ve `check-eval-tracked`'tedir.

| Dosya | Test | Başarısız | İlk hata |
| :--- | ---: | ---: | :--- |
| `tests/check-boundaries.test.ts` | 22 | 1 | `import { g } from "../../eval/gemini";: expected +0 to be 1` (kural yok) |
| `tests/check-eval-tracked.test.ts` | 4 | 4 | `expected 1 to be +0` (betik yok) |
| `tests/eval-harness.test.ts` | — | dosya | `Cannot find module '../src/eval/cases'` |
| `tests/eval-pricing.test.ts` | — | dosya | `Cannot find module '../src/eval/cases'` |
| `tests/llm-adapter-contract.test.ts` | — | dosya | `Cannot find module '../src/eval/gemini'` |

Toplam: toplanabilen 26 testten 5'i başarısız, 3 dosya modül yokluğuyla düştü. Uygulamadan sonra aynı beş dosya: 60/60 geçti.

## Uygulama notları

- **Knip:** `package.json` knip'e `entry: ["src/eval/run.ts"]` eklendi; knip "Configuration hints: src/eval/run.ts — Remove redundant pattern from package.json → knip → entry" verip sıfırdan farklı kodla çıktı. Giriş, `eval` betiğindeki `tsx src/eval/run.ts`'ten zaten bulunuyor; açık girdi kaldırıldı. `ignore` yok; Gemini adaptörü `run.ts` → `gemini.ts` zinciriyle kullanılıyor (knip yeşil).
- **Süre:** `check` içindeki `eval:ci` adımı kendi süresini basar (`eval: 7 case(s), 2 table(s) in N ms`). `time` kullanılmadı: npm betikleri CI'da `sh` ile koşar, `time` orada yerleşik değildir.
- **Dosya ayrımı:** plandaki `report.ts` 350 satır sınırını aşmasın diye fiyat ve maliyet `src/eval/pricing.ts`'e ayrıldı (plana göre +1 dosya).
- **Sentetik set:** `eval/synthetic/manifest.json` XML kâhini olarak Dilim 15'in şematrondan geçen fixture'larına (`tests/fixtures/einvoice/*.xml`) göreli yolla bakar; XML kopyalanmadı. PDF/PNG commit'lenmez, koşuda bellekte üretilir.
- **Tuhaflık:** `scripts/check-slice-preconditions.mjs` kalın yazının içinde son ek taşıyan kimlikleri (`**G17.1 (isteğe bağlı)**`) görmüyor; bu dalda 5 kimlikten yalnız 2'si zorlandı (#88).

## Karşıt inceleme sonrası (ürün sahibi kararı, 2026-12-13)

Canlı kontrol onaylanmadı; inceleme bulguları şöyle kapatıldı:
- **LOW-3 → HIGH (KVKK beyanını delen yol):** girdi ya da kâhin yolu `realpath` ile çözülünce `eval/private/` altına düşen, kökeni `real` olmayan vaka manifest hatası; ret `loadCases`'te, bayrak ve adaptör kurulmadan önce (V8). Test: `tests/eval-private.test.ts` (doğrudan yol, kâhin yolu, sembolik bağ, `..` yolu; fetch 0 çağrı).
- **LOW-4:** fiyat dosyası yolu `fileURLToPath` ile (`pricingFileOf`); test "ş klasör".
- **LOW-5:** rapor her fiyat girdisinin `validFrom`/`validUntil` değerini ve koşuda uygulanan girdiyi gösterir (V5).
- **LOW-2:** `check-eval-tracked`, `.gitignore`/`.dockerignore`'da `eval/` ya da `eval/private/`'ı geri açan `!` satırında düşer (V9).
- **LOW-1:** #87'ye yorum olarak eklendi.
