# ADR 0009 — Ayrıştırıcı Sağlayıcı Seçimi

- Durum: Proposed
- Tarih: 2026-12-13

## Bağlam

ADR-0008 §11 sağlayıcı kararını erteledi ve sentetik veriyle verilmesini yasakladı. Dilim 17 yalnız ölçme düzeneğini kurdu (`npm run eval`, PRODUCT V1–V9). Düzenek iki adaptörü aynı `LLMExtractorPort` ve aynı kapı üzerinden karşılaştırır: üretimdeki Anthropic adaptörü ve yalnız düzenekte duran Gemini adaptörü (`src/eval/gemini.ts`). Üretim adaptörü seçimi (`src/server/env.ts`) bu ADR kabul edilene kadar değişmez (AC17.8).

Dilim 17 sonunda elde yalnız sentetik set vardır (`eval/synthetic/`); `real` kökenli vaka yoktur. Sentetik PDF'ler kendi XML'lerimizden ASCII metinle üretilir ve iyimser sonuç verir.

## Karar

(Boş. Karar ölçümle verilir.)

## Kabul koşulu

Bu ADR **en az 20 `real` kökenli vaka (en az 5'i tarama/fotoğraf) ölçülmeden `Accepted` olamaz** (ADR-0008 §11, G17.3). Karar, köken ve tür bazında ayrı tablolarla (V4) verilmiş bir düzenek raporuna dayanır; harmanlanmış tek skora dayanmaz.

## Açık sorular

- **Yurt dışına veri aktarımı (KVKK) açıktır.** Bu proje hukuki uygunluk iddia etmez. Gemini API şartları (https://aistudio.google.com/docs/terms, "Effective March 23, 2026", okundu 2026-12-13): ücretsiz katmanda gönderilen içerik ürün geliştirmede kullanılır ve insanlar tarafından okunabilir ("Do not submit sensitive, confidential, or personal information to the Unpaid Services"); ücretli katmanda istemler eğitimde kullanılmaz, kötüye kullanım tespiti için sınırlı süre loglanır ve veri "may be stored transiently or cached in any country in which Google or its agents maintain facilities". Ürün sahibi kararı (2026-12-13): `real` vaka yalnız `EVAL_REAL_DATA_CONFIRMED=kvkk`, Gemini'ye ayrıca `EVAL_GEMINI_PAID_TIER=confirmed` beyanıyla gönderilir (V8). Beyan doğrulama değildir.
- **Gemini maliyeti hesaplanmıyor.** Fiyat sayfası çıktı fiyatını "including thinking tokens" diye verir; Interactions referansı `total_output_tokens`'ın düşünme token'larını içerip içermediğini yazmaz (`total_thought_tokens` ayrı alandır). Doğrulanana kadar düzenek Gemini maliyetini "hesaplanmadı (düşünme token'ı belirsiz)" basar (V5).

## Riskler

- **Interactions API `v1beta`'dır** (`POST /v1beta/interactions`). Biçim değişebilir; adaptör bilinmeyen biçimi `PROVIDER_ERROR` sayar.
- **Yapılandırılmış ret alanı yoktur.** Yanıtta yalnız `status` ve serbest metin `errors[].code` vardır; adaptör `REFUSAL` üretmez, engel `PROVIDER_ERROR` olarak `PARSE_FAILED`'a düşer. Canlı biçim ilk gerçek koşuda doğrulanır (#87).
- **`store` varsayılanı belgelenmemiştir.** Adaptör her istekte `store: false` gönderir.
- **`generateContent` uç noktasında `responseJsonSchema` desteği birincil metinde doğrulanamadı**; bu yüzden kullanılmadı.
- Sentetik set, tarama ve Türkçe karakter okumayı gerçeğinden kolay gösterir (V4).
