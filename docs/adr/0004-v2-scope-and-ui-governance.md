# ADR 0004 — v2.0 Ürünleştirme Kapsamı ve Arayüz Yönetişimi

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0008 §2)
- Durum: Kısmen değiştirildi (ADR-0022 §1)
- Tarih: 2026-12-06

## Bağlam

v1.0.0 çekirdek finansal kapıyı ve silinemez defteri mühürledi; canlı kullanım için tam ürün arayüzü, kullanıcı/departman yönetimi, gerçek PDF/görsel alımı, tevkifat/iskonto hesabı, dönem kapatma, arka plan SLA/SMTP işçisi ve konteyner dağıtımı gerekiyor. PRODUCT.md v1.0 metni değiştirilmeden §6 kapsam açılışı bu ADR ile yönetilir.

## Karar

1. **Kapsam hiyerarşisi:** PRODUCT.md v1.0 metni korunur (şema + ADR üstündür). §6'dan yalnız kullanıcı/departman yönetimi, PDF/PNG/JPEG + SHA-256 erken mükerrer, KDV tevkifatı + belge altı iskonto, dönem kapatma + CSV çıktı, TR/EN arayüz, otomatik SLA/SMTP işçisi ve Docker paketleme v2.0'da açılır; e-Fatura/GİB, banka ödeme, çok seviyeli/aşım onayı, multi-tenant/SSO, döviz, stopaj/ÖTV ve rollover kapsam dışı kalır.
2. **Korunan çekirdek:** ADR-0001..0003 kuralları (TRY tam sayı kuruş, saf domain, untrusted AI sınırı, SELECT ... FOR UPDATE, append-only defter/audit, maks. 350 satır/dosya) aynen geçerlidir.
3. **Arayüz yönetişimi ve TR/EN:** Dilim 7'de görsel tasarım kısıtsız kurulur ve TR/EN sözlük altyapısı baştan eklenir; canlı tarayıcı onayından sonra tasarım `src/client/tokens.css`, `src/client/ui/` primitifleri ve `check-boundaries.mjs` ham hex/inline-style yasağıyla kilitlenir.
4. **Kimlik ve erken mükerrer:** Kullanıcılar silinmez (`disabled_at`); pasif hesap anında 401 alır, son aktif FINANCE hesabı kapatılamaz (409). `file_sha256` partial unique kısıtı yalnız canlı durumlarda (`EXTRACTED, RESERVED, EXPIRED, POSTED`) AI öncesi engeller; `DISCARDED` ve `PARSE_FAILED` yeniden yüklemeye açıktır.
5. **Tevkifat, dönem ve işçi:** Tevkifatta bütçe blokesi ve defter kaydı başlık `net_minor` değeridir (`payable_minor = gross_minor - withheld_vat_minor`); belge altı iskonto satırlara deterministik tam sayı kuruş dağıtılır. Açık rezervasyonlu ay kapatılamaz (409); kapalı aya SUBMIT yapılamaz (409 PERIOD_CLOSED), FINANCE tam REVERSE kaydı açıktır. SLA/Outbox işçisi `FOR UPDATE SKIP LOCKED` ile idempotent çalışır; CI dış SMTP çağırmaz.
6. **Veritabanı izolasyonu:** Canlı tarayıcı kontrolü `spendgate_dev` veritabanını kullanır; `npm run check` ve `test:e2e` ardışık olarak `spendgate_test` üzerinde koşar.

## Reddedilen alternatifler

- **PRODUCT.md v1.0 metnini düzenlemek:** v1.0.0 tarihsel kontrat izini bozar ve her doküman senkronunda gereksiz ADR üretir.
- **Koşulsuz `file_sha256` unique kısıtı:** DISCARDED veya geçici PARSE_FAILED sonrası aynı PDF'in yeniden yüklenmesini kalıcı olarak kilitler.
- **Kullanıcı satırını silmek (`DELETE`):** `documents`, `ledger_entries` ve `audit_events` yabancı anahtar ve denetim bütünlüğünü bozar.
- **TR/EN desteğini son dilime bırakmak:** Tasarım kilidi sonrası tüm bileşenlerin sökülmesine ve 350 satır tavanının aşılmasına yol açar.
- **Tasarım dilini yalnız sözlü kuralla korumak:** Oturumlar arası bağlam kaybında görsel kayma üretir; token + boundary kilidi deterministiktir.
