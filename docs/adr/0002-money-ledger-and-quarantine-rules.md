# ADR 0002 — Para, Defter, Kilit ve AI Karantina Kuralları

- Durum: Accepted
- Tarih: 2026-12-06

## Bağlam

Çifte ödeme, bütçe aşımı ve AI okuma hatası bu ürünün ana riskleridir. Para aritmetiği deterministik, bütçe kontrolü yarış durumuna dayanıklı, defter değiştirilemez ve AI çıktısı güvenilmez kabul edilmelidir.

## Karar

1. **Kuruş tam sayı:** Tüm tutarlar TRY kuruş cinsinden DB'de `bigint`, TS'te `Number.isSafeInteger` ile korunan `number` olarak tutulur. Miktar `quantity_milli` (tam sayı binde) olarak tutulur. Yuvarlama yalnız domain'deki tek `roundHalfUp` yardımcısıyla yapılır.
2. **Başlık net'i esastır:** Bütçe, rezervasyon ve defter doğrulanmış başlık `net_minor` değerini kullanır. Başlık içinde `net_minor + vat_minor == gross_minor` 0 kuruş toleranslıdır. Satır KDV'sinde ±1 kuruş, kalem toplamları ile başlık net/KDV arasında en fazla satır sayısı kadar kuruş fark kabul edilir.
3. **Bütçe değişmezi:** `limit_minor − active_reserved_minor − net_ledger_minor ≥ 0`.
   - `active_reserved_minor = SUM(reservations.amount_minor WHERE released_at IS NULL)`; `net_ledger_minor = SUM(ledger_entries.amount_minor)` (POSTING pozitif + REVERSAL negatif).
   - Bakiye ayrı bir sayaç kolonunda tutulmaz; her seferinde kilit altında toplamlardan hesaplanır.
4. **Satır kilidi:** Bakiyeyi etkileyen her işlem (SUBMIT, APPROVE, REJECT, EXPIRE, REVERSE, limit değişikliği) tek transaction'da önce `budget_envelopes` satırını `SELECT ... FOR UPDATE` ile kilitler, sonra değişmezi domain'de doğrular.
5. **Silinemez defter:** `ledger_entries` ve `audit_events` yalnız ekleme alır. UPDATE/DELETE, DB trigger'ı ile reddedilir. İptal yalnız tam tutarlı REVERSAL kaydıyla yapılır: orijinalle aynı zarf, `reverses_entry_id` tekil, yetki yalnız FINANCE ve gerekçe zorunlu.
6. **Mükerrer:** `supplier_tax_id` + `invoice_no_normalized` üzerinde, canlı durumlara (EXTRACTED, RESERVED, EXPIRED, POSTED) sınırlı partial unique index kullanılır. Çakışma override edilemez: belge QUARANTINED (DUPLICATE_CONFLICT) olur; operatör ya DISCARD eder ya da OCR hatasını audit kaydıyla düzeltip yeniden doğrular.
7. **AI karantinası:** LLM çıktısı önce `src/contracts/` Zod şemasından, sonra domain aritmetik ve mükerrer kontrolünden geçer. Herhangi bir hata belgeyi QUARANTINED yapar (PARSE_FAILED, UNSUPPORTED_CONTENT, ARITHMETIC_MISMATCH veya DUPLICATE_CONFLICT). Elle düzeltme yalnız son ikisinde açıktır; ilk ikisi yalnız DISCARD edilir. AI hiçbir zaman SUBMIT yapamaz.
8. **Anthropic adaptörü:**
   - Structured output (`output_config.format` / `messages.parse()` ile Zod şeması) kullanır; SDK `timeout` ve `maxRetries` açıkça ayarlanır; `stop_reason` `refusal` veya `max_tokens` ise PARSE_FAILED.
   - Modele hiç araç verilmez. Belge içeriği yalnız veri olarak gönderilir ve içindeki talimatlar yok sayılır.
   - Model kimliği shell'deki konfigürasyondan gelir. Testler `FakeLLMAdapter` kullanır; CI gerçek API çağırmaz.

## Reddedilen alternatifler

- **`numeric`/float para:** float yuvarlama hatası üretir; `numeric` JS'te string/float dönüşümü ve gizli hassasiyet kaybı riski taşır.
- **Optimistic locking (version kolonu):** çakışmada tekrar deneme mantığı gerekir ve eşzamanlı rezervasyonlarda kullanıcıya rastgele hata döner.
- **Yalnız SERIALIZABLE izolasyon:** serileştirme hatası sonrası yeniden deneme zorunludur; açık satır kilidi daha öngörülebilirdir.
- **Bakiye sayaç kolonu:** defterle kayma (drift) riski taşır; toplamdan hesaplama tek doğruluk kaynağıdır.
- **Soft delete / UPDATE ile iptal:** denetim izini yok eder; ters kayıt muhasebe pratiğiyle uyumludur.
- **AI çıktısına doğrudan güven veya operatör override'ı:** finansal kapıyı tavsiyeye indirger.
