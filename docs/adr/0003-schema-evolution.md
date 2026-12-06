# ADR 0003 — Canlı Şema Evrimi: Expand → Backfill → Contract

- Durum: Accepted
- Tarih: 2026-12-06

## Bağlam

Canlı şemaya veri kaybı olmadan yeni alan eklemek gerekiyor; ilk örnek `currency` alanıdır. `documents.currency` zaten mevcut ancak `budget_envelopes`, `reservations` ve `ledger_entries` tablolarındaki tutarların para birimi yalnız M1 sözleşmesinde yazıyor; şemada karşılığı yok. `ledger_entries` append-only olduğundan (ADR-0002 §5) satır UPDATE'i trigger tarafından reddediliyor. Bu yüzden klasik backfill bu tabloda çalışmıyor.

## Karar

1. **Üç ayrı migration.** Her şema değişikliği ayrı dosyalarda yapılır; bu dosyalar `drizzle-kit` ile üretilir:
   - **Expand:** Kolon nullable eklenir ve sabit bir `DEFAULT` verilir. Böylece eski kod, kolonu yazmadan çalışmaya devam eder.
   - **Backfill:** `UPDATE ... WHERE <kolon> IS NULL` çalışır; mümkünse etkisiz (idempotent) yazılır.
   - **Contract:** `NOT NULL` ve `CHECK` kısıtları eklenir.
2. **Append-only tablolarda backfill fast default ile yapılır.** PostgreSQL, `ADD COLUMN ... DEFAULT` ile mevcut satırları metadata üzerinden doldurur; satır yeniden yazılmadığı için trigger tetiklenmez. Backfill adımı bu tablolarda 0 satır etkilemelidir. NULL kalan bir satır varsa trigger hata verir ve migration durur. `DISABLE TRIGGER` kesinlikle kullanılmaz.
3. **`currency`:** `budget_envelopes`, `reservations` ve `ledger_entries` tablolarında `text NOT NULL DEFAULT 'TRY'` ve `CHECK (currency = 'TRY')` bulunur. Default korunur, bu yüzden uygulama kodu değişmez.
4. **Belge kısıtı durum kapsamlıdır:** `documents.currency = 'TRY'` kuralı yalnız doğrulamadan geçmiş durumlarda zorunludur: EXTRACTED, RESERVED, EXPIRED, POSTED, REJECTED ve REVERSED. QUARANTINED, DISCARDED ve UPLOADED belgeler USD, bozuk değer veya NULL taşıyabilir; bu AC1.7 karantinasını korur.
5. **Fazlar test edilir.** Drizzle bekleyen migration'ları tek transaction'da uygular. Bu yüzden her faz, ayrı bir veritabanında journal kesilerek tek tek uygulanır ve legacy verinin korunduğu testle kanıtlanır.
6. **Commit edilmiş migration değiştirilmez;** düzeltme yeni bir migration ile yapılır (ADR-0001).

## Reddedilen alternatifler

- **Backfill için `DISABLE TRIGGER`:** Append-only garantisini migration süresince deler ve denetim izi kaybolur.
- **Tek migration'da `NOT NULL DEFAULT`:** Fazları gözlemlenemez kılar ve tatbikatın kanıt değeri kaybolur.
- **PG enum `currency`:** Değer eklemek `ALTER TYPE` gerektirir. `text` ile `CHECK` daha kolay evrilir.
- **`documents.currency` için NOT NULL veya ISO-format CHECK:** PARSE_FAILED ve USD belgelerini 500 hatasına çevirir, bu da AC1.7'yi bozar.
- **Ledger para birimini zarftan türetmek:** Silinemez kaydın kendi içinde tam olmamasına yol açar.
