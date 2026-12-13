# ADR 0011 — Onay Dayanıklılığı: Teslim Edilemeyen E-posta, Yeniden Gönderim ve Yedek Onaycı

- Durum: Accepted
- Tarih: 2026-12-13
- Kabul: 2026-12-13, ürün sahibi (`docs/discovery/slice-18.md`, "Ürün sahibi kararları")

## Bağlam

ADR-0005 §5 teslimatı beş denemeden sonra kalıcı kapatır ve "operatöre otomatik bir uyarı yoktur" der; uyarı fikri #33'e park edilmiştir. ADR-0008 §7 tek onaycı kuralını yedek onaycıyla değiştirir ve ham linkin "token'ı üreten yanıtta" bir kez çıkmasına izin verir. Dilim 18 (AC18.1–AC18.9) ikisini birlikte açar. Yeniden gönderimin süre, alıcı, sınır ve kilit kuralları hiçbir ADR'de yoktu; bu belge onları bağlar.

ADR-0001..0010 bu belgede açıkça değiştirilenler dışında aynen geçerlidir. Değiştirilen yer: ADR-0005 §5'in "otomatik uyarı yok" maddesi (§1).

## Karar

1. **Teslim edilemeyen onay e-postası Masa'da görünür.** ADR-0005 §5'teki "operatöre otomatik bir uyarı yoktur" maddesi değişir.
   - Ölü mektup ölçütü: `sent_at IS NULL AND next_attempt_at IS NULL AND last_error NOT IN ('TOKEN_INACTIVE', 'LEGACY_PRE_V2')`. Kiralanmış (lease) beşinci deneme ölü sayılmaz, çünkü `next_attempt_at` dolu kalır.
   - Yalnız hâlâ kullanılabilir token'ın e-postası sayılır; belge RESERVED olmalıdır.
   - Masa alıcıyı, rolü ve hata sınıfını (`TIMEOUT`, `CONNECTION`, `AUTH`, `RECIPIENT_REJECTED`, `OTHER`) gösterir; ham SMTP metni gösterilmez.
   - Ölü mektuplu belgeler Masa'nın 200 satırlık penceresinden bağımsız olarak listelenir.
   - İtme bildirimi (e-posta, SMS) yine yoktur.
2. **Süresi dolmuş rezervasyonda yeniden gönderim A3 yolunu izler.** Belge RESERVED ama `now ≥ expires_at` ise E3 kilitleri altında aynı transaction'da belge ve rezervasyon EXPIRED olur, bütçe serbest kalır, yanıt `409 RESERVATION_EXPIRED`'dır ve token üretilmez.
3. **Alıcı departmanın güncel adresidir** (role göre asıl ya da yedek). Yeni token'ın `approver_email` alanına o adres yazılır.
   - Rezervasyonda o rolün kullanılabilir token'ı yoksa ya da departmanda o rolün adresi yoksa (ör. yedek SUBMIT'ten sonra silinmiş) yanıt `409 RECIPIENT_UNAVAILABLE`'dır; eski token'a dokunulmaz.
   - Arşivli departmanda yeniden gönderim reddedilmez (200): onayda bekleyenler sonuçlanır (U4). Arşivli departman donmuş olduğundan adresi düzeltilemez.
   - Asıl onaycının adresi değişmişse yeni link yeni adrese gider.
4. **Yalnız ilgili rolün token'ı yenilenir.** Eski token kullanılamaz olur (410), diğer rolün token'ı geçerli kalır. `expires_at` değişmez: yeniden gönderim 72 saatlik süreyi uzatmaz. İlk karar (APPROVE/REJECT) rezervasyonun bütün kullanılabilir token'larını tüketir.
5. **Audit `APPROVAL_RESENT`.** Aktör, rol, adres ve zaman yazılır; ham link ya da token yazılmaz. Yeni ham link yalnız yeniden gönderim yanıtında bir kez çıkar (ADR-0008 §7).
6. **Sınırlar.**
   - Rezervasyon ve rol başına en fazla 5 yeniden gönderim. Sayı DB'deki token satırlarından sayılır, süreç belleğinden değil. Aşımda `409 RESEND_LIMIT_REACHED`.
   - Uç ayrıca istek sınırı altındadır: IP başına dakikada 20 istek, `/approvals/*` sayacından ayrı; aşımda 429 + `Retry-After` (H2 düzeni, ADR-0005 §9–§10).
7. **`consumed_at` artık "kullanılamaz" demektir, "karar verildi" değil.** Bir token karar, yeniden gönderimle yenilenme ya da süre dolumu yüzünden kullanılamaz olur. Karar ile iptali audit ayırır: `APPROVED`/`REJECTED` (`after.approver`, `after.role`) ↔ `APPROVAL_RESENT`.
8. **Geçmiş token'ların `approver_email` değeri yaklaşıktır.** Backfill (migration 0024) önce token'ın en son outbox satırındaki alıcıyı (boş metin yok sayılır), yoksa departmanın migration anındaki adresini yazar. v2'de alıcı token'a bağlı tutulmadığından kesin değer bilinemez.

### Kilit sırası

`departments FOR SHARE → budget_envelopes FOR UPDATE → documents FOR UPDATE → approval_tokens` (rezervasyonun bütün token'ları, `ORDER BY id FOR UPDATE`). Departman adımı yalnız yeni para ya da yeni link üreten yollardadır (SUBMIT, yeniden gönderim). Karar ve SLA taraması zarftan başlar; SLA her adımda `SKIP LOCKED` kullanır. Bir yol adım atlayabilir ama sırayı tersine çeviremez.

### Şema

Üç ayrı migration (ADR-0003 §1): 0023 genişletme (`departments.backup_approver_email`, `approval_tokens.approver_role` / `approver_email` boş geçilebilir, `audit_event` değerine `APPROVAL_RESENT`), 0024 doldurma (§8), 0025 daraltma (`NOT NULL`, rol `CHECK`, yedek ≠ asıl `CHECK`, `reservation_id` tekilliği yerine `consumed_at IS NULL` iken `(reservation_id, approver_role)` kısmi tekilliği). Yönetimde aynı adres (harf duyarsız) `422 BACKUP_SAME_AS_PRIMARY` alır (AC18.8).

## Sonuçlar

- Operatör ölü e-postayı görür ve kopyalanabilir yeni bir link üretir; onaycıya ulaşmanın tek yolu artık ilk SUBMIT yanıtı değildir.
- Yedek onaycı çok seviyeli onay değildir: iki kişiden biri karar verir (AC18.5, AC18.6).
- Yedeksiz departmanda v2 davranışı aynıdır (AC18.7).
- Bilinen sınır: canlıda ölü e-postayı üretmek beş deneme ister; geliştirme ortamında `npm run dev:dead-approval` bunu gerçek işçi koduyla, işçi kapalıyken yapar (`docs/discovery/slice-18.md`).
