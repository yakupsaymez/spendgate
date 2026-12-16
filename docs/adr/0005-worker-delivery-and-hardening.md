# ADR 0005 — Arka Plan İşçisi, E-posta Teslimatı ve Güvenlik Sertleştirmesi

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0008 §7)
- Durum: Kısmen değiştirildi (ADR-0011 §1)
- Durum: Kısmen değiştirildi (ADR-0014 §4)
- Tarih: 2026-12-08

## Bağlam

v1.0'da onay linki yalnız `outbox_messages` tablosuna yazılıyordu (PRODUCT A2); ADR-0004 §5 v2.0 için otomatik SLA/Outbox işçisi ve SMTP teslimatını açtı. SMTP dış bir ağ çağrısıdır: DB transaction'ı içinde yapılırsa satır kilitleri ağ süresince tutulur, dışında yapılırsa çift gönderim ve kayıp riski doğar. Ayrıca giriş ve onay uçları sınırsızdı ve durum değiştiren uçlarda Origin kontrolü yoktu.

## Karar

1. **Lease ile teslimat.** Bir tur üç adımdır:
   - **TX1:** `sent_at IS NULL AND next_attempt_at <= now` satırları `FOR UPDATE OF outbox_messages SKIP LOCKED` ile alınır. Her satır için `attempt_count + 1` ve `next_attempt_at = now + OUTBOX_LEASE_MS` yazılıp commit edilir.
   - **SMTP:** transaction dışında çağrılır.
   - **TX2:** sonuç yazılır. Güncelleme, işçinin aldığı `attempt_count` değerine bağlıdır (fencing); lease süresi dolmuş bir işçi yeni bir denemenin üzerine yazamaz.
2. **Gönderim garantisi.** Eşzamanlı işçiler aynı satırı alamaz: canlı bir lease için e-posta tam 1 kez gider (AC11.2). İşçi SMTP'den sonra, TX2'den önce çökerse lease bitiminde yeniden gönderilir (**at-least-once**). Alıcı tarafında tekrarlar deterministik `Message-ID: <outbox-id@spendgate>` ile tanınır.
3. **Zaman aşımı bütçesi.** `connection + greeting + socket` SMTP zaman aşımlarının toplamı `OUTBOX_LEASE_MS` değerinden küçüktür (`src/domain/outbox.ts`). Yavaş bir gönderim, aynı satırın başka bir işçideki yeniden denemesiyle çakışamaz.
4. **Token bağlılığı ve ham link.**
   - Her satır `approval_token_id` taşır. Token tüketilmiş veya süresi geçmişse satır gönderilmeden kapanır (`last_error = TOKEN_INACTIVE`).
   - Satır gönderildiğinde, kapandığında veya MAX denemede, body'deki `/approve/<token>` silinir. Ham link sunucudan yalnız SUBMIT yanıtında bir kez çıkar.
   - Token referansı olmayan v1.0 satırları `LEGACY_PRE_V2` olarak kapatılır ve gönderilmez. Bunu `CHECK (approval_token_id IS NOT NULL OR last_error IS NOT DISTINCT FROM 'LEGACY_PRE_V2')` korur.
5. **Yeniden deneme ve bilinen sınır.**
   - Hata sonrası bekleme 1, 2, 4… dakikadır ve en fazla 1 saattir.
   - `OUTBOX_MAX_ATTEMPTS` (5) denemeden sonra satır kalıcı olarak kapanır (`next_attempt_at = NULL`) ve link silinir.
   - Operatöre otomatik bir uyarı yoktur. Link SUBMIT yanıtında zaten gösterilmiştir; uyarı fikri Issue #33'te park edilmiştir.
6. **SLA işçisi.** Aynı E3 kilit zinciri (`lockTokenRows`) `SKIP LOCKED` seçeneğiyle kullanılır. Zarf, belge veya token başka bir işlemde kilitliyse aday bu turda atlanır ve sonraki turda işlenir. Tıklama anındaki süre kontrolü (A3) bekleyerek kilitlemeye devam eder.
7. **İşçi dayanıklılığı.** Tur kendi içinde yeniden başlamaz (re-entrancy guard). Adımlar (expire, deliver, purge) birbirinden bağımsız hata yakalar ve interval ölmez.
8. **Origin politikası (AC11.4).**
   - Güvenli olmayan metotlarda, `Origin` varsa ve `APP_ORIGIN` ile birebir eşleşmiyorsa ya da `Sec-Fetch-Site: cross-site` ise istek `403 FORBIDDEN_ORIGIN` alır.
   - İkisi de yoksa istek geçer (curl, sunucu betikleri). `SameSite=Strict` oturum çerezi yabancı sayfadan zaten taşınmaz.
   - E-postadaki APPROVER linki SPA'yı açan bir GET'tir; karar POST'u aynı origin'den gider.
9. **Rate-limit (AC11.3).**
   - Sabit pencere kullanılır. Giriş: normalize e-posta + IP başına yalnız başarısız denemeler sayılır (5 / 5 dk), başarılı giriş sayacı sıfırlar. `/approvals/*`: IP başına tüm istekler sayılır (60 / dk). Aşımda `429` + `Retry-After` döner.
   - IP soket adresinden okunur. `X-Forwarded-For` yalnız `TRUST_PROXY=true` iken kullanılır.
   - **Onay ucu limiti neden 60 / dk / IP:**
     - Token 32 bayt rastgeledir (A1); tahminle bulmak bu sınırdan bağımsız olarak imkânsızdır. Sınırın amacı brute-force değil, tek kaynaktan gelen sel trafiğini kesmektir.
     - Meşru bir onaycı dakikada birkaç istek üretir: sayfa açılışı, TanStack Query yeniden çekmeleri, dosya önizlemesi ve karar POST'u.
     - Aynı NAT'ın ya da kurumsal proxy'nin arkasında birden çok onaycı tek IP paylaşabilir. Yerel ve E2E kurulumda tüm istekler Vite proxy üzerinden tek IP'den gelir.
     - 20/dk bu durumda meşru kullanıcıları `429`'a düşürme riski taşıyordu. 60/dk tek IP'den gelen sürekli taramayı yine de saniyede 1 isteğe indirir.
10. **Süreç içi bellek varsayımı.** Rate-limit sayaçları API sürecinin belleğindedir ve dağıtım başına tek API süreci varsayılır. Kovalar her işçi turunda budanır ve 10.000 kovalık tavan aşılınca en eski düşer. Yeniden başlatma sayaçları sıfırlar; bu, sınırı en fazla bir pencere için gevşetir.
11. **Yapılandırma.** Tek Zod modülü vardır (`src/server/env.ts`).
    - `production`: `SMTP_HOST` ve `APP_ORIGIN` zorunludur, yoksa açılış durur.
    - `development` (`NODE_ENV` boşsa da): `APP_ORIGIN=http://spendgate.localhost:5175`, `SMTP_HOST=localhost`, `SMTP_PORT=1025` (Mailpit) varsayılır.
    - `test`: capturing sender kullanılır ve CI dış ağa çıkmaz.

## Reddedilen alternatifler

- **SMTP'yi TX1 içinde çağırmak:** Satır ve bağlantı ağ süresince kilitli kalır; SMTP askıda kalırsa havuz tükenir.
- **Exactly-once iddiası:** SMTP ile DB arasında ortak commit yoktur; dürüst garanti at-least-once + deterministik Message-ID'dir.
- **SLA işçisi için ayrı (token-önce) kilit zinciri:** E3 sırasını bozar ve tıklama yoluyla deadlock riski doğurur.
- **Yalnız Hono `csrf()`:** Yalnız form içerik tiplerini denetler; JSON uçları korumasız kalır.
- **Redis/DB tabanlı rate-limit sayacı:** Tek süreçli dağıtım için ek altyapıdır; çok süreçli dağıtımda yeniden değerlendirilir.
