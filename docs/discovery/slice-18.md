# Dilim 18 — Keşif ve Ön Koşul Kanıtı

Dal: `slice/18-approval-resilience`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; sonradan tamamlanacak kanıt `| KALAN: <adım>` ile yazılır.
Keşif 2026-12-13'te `main` (`7dd6e09`) üzerinde, `0 diff` iken yapıldı.

## Ön koşullar

- **K18.1** KARŞILANDI: DB kısıtı `src/db/schema-budget.ts:83-85` `approval_tokens.reservation_id .unique()` — rezervasyon başına tek token veritabanında zorunlu. Tek token varsayan kod yolları: `src/server/desk-store.ts:40-47` `deadlines()` belge başına `Map` kurar (iki token aynı `expires_at`'i taşır, üzerine yazma zararsızdır); `src/server/approval-view.ts:66-72` `approverOf` onaycıyı belgenin son `APPROVAL_LINK` outbox satırından okur (yedek onaycıda yanlış kişiyi verir → token'daki `approver_email`'e geçer); `src/server/approval-store.ts:109` yalnız tıklanan token'ı tüketir; `src/server/sla-store.ts:39-57` `lockTokenRows` zarf → belge → **tek** token kilitler; `src/server/sla-store.ts:85-90,102-117` süre taraması token başına çalışır (ikinci token kilitli yeniden denetimde `false` döner, zararsız). `findToken` (`src/server/approval-store.ts:18-33`, `token_hash` ile) ve `src/server/outbox-store.ts:39` (`approval_token_id` left join) 1:1 varsaymaz. Testler `tests/approval.test.ts:43-44,96-98` ve `tests/approval-view.test.ts:94-95,109-110` token'ı `reservationId` ile seçer; yedeksiz departmanda tek token kaldığı için geçerli kalırlar.

## Ürün sahibi kararları (plan onayı, 2026-12-13)

Ürün sahibi bu kararları plan onayıyla verdi; ADR-0011 bu yüzden **Accepted** yazılır.

1. **ADR-0011 §1:** ADR-0005 §5'teki "operatöre otomatik bir uyarı yoktur" maddesi değişir. Teslimatı tükenen onay e-postası Masa'da görünür (#33, AC18.1). İtme bildirimi (e-posta/SMS) yine yoktur. Gerekçe: ADR-0005 §5 uyarıyı #33'e park ediyor; "Masa'da görünmek otomatik uyarı değildir" diye dar yorumlamak o metinle çelişir.
2. **Süresi dolmuş rezervasyonda yeniden gönderim:** A3 yolu. E3 kilidi altında aynı transaction'da belge ve rezervasyon EXPIRED olur, yanıt 409 `RESERVATION_EXPIRED`, yeni token üretilmez.
3. **Alıcı:** departmanın güncel adresi (role göre asıl ya da yedek); yeni token'ın `approver_email` alanına o adres yazılır. Uç durumlar:
   - Rezervasyonda o rolün aktif token'ı yoksa ya da departmanda o rolün adresi artık yoksa (yedek SUBMIT'ten sonra silinmiş): 409 `RECIPIENT_UNAVAILABLE`, eski token dokunulmadan geçerli kalır.
   - Departman arşivlenmişse: yeniden gönderim izinlidir (onay akışı arşivde de sürer). Arşivli departman donmuştur (`src/server/admin-store.ts:150-168` `DEPARTMENT_ARCHIVED`), bu yüzden adresi düzeltilemez.
   - Asıl onaycının adresi değişmişse: yeni token yeni adrese gider, eski PRIMARY token 410 döner.
4. **Yalnız ilgili rolün token'ı yenilenir;** diğer token geçerli kalır. İlk karar ikisini de tüketir.
5. **Audit:** `APPROVAL_RESENT`; aktör, rol, adres, zaman. Ham link ya da token yazılmaz.
6. **Sınır:** rezervasyon ve rol başına en fazla 5 yeniden gönderim; sayı veritabanındaki token sayısından gelir (süreç belleğinden değil). Aşımda 409 `RESEND_LIMIT_REACHED`.
7. **`consumed_at` anlamı:** artık "kullanılamaz" demektir, "karar verildi" değil. Karar ile iptali audit ayırır (`APPROVED`/`REJECTED` ↔ `APPROVAL_RESENT`).
8. **Backfill yaklaşıktır:** mevcut token'ların `approver_email`'i, `approval_token_id`'si eşleşen en son outbox satırının `recipient`'ından gelir. `src/server/budget-store.ts:192` alıcıyı `dept?.approverEmail ?? ""` ile yazdığı için boş string "yok" sayılır; eşleşen satır yoksa ya da alıcı boşsa departmanın migration anındaki adresi kullanılır. Bu, o token'ın gerçekten gittiği adres olmayabilir.
9. ADR-0005 başlığına iki Durum satırı eklenir: `Kısmen değiştirildi (ADR-0008 §7)` (AC18.3) ve `Kısmen değiştirildi (ADR-0011 §1)`.
10. 15 dosya sınırı (`.claude/skills/slice-start/SKILL.md`) aşılır (~32 dosya); gerekçe PR gövdesine yazılır (Dilim 17 emsali).
11. Advisor kapalı kalır. Kapsam dışı: #37, #82'nin kalıcı çözümü, #83, #84.
12. **İstek sınırı (2026-12-13, uygulamadan sonra kabul edildi):** yeniden gönderim ucu IP başına dakikada 20 istekle sınırlıdır. Sayaç `/approvals/*` sayacından ayrıdır (`resend:<ip>`); aşımda 429 + `Retry-After` döner (ADR-0011 §6, PRODUCT H2). Gerekçe: AC18.2 "uç rate-limit altındadır" der. 6. maddedeki 5'lik sınır (rezervasyon, rol) başına bir kotadır, istek sınırı değildir. Kota yalnız başarılı yenilemeleri sayar; reddedilen ya da başka belgelere giden istekleri sınırlamaz. Bu sınır ilk planda yoktu, uygulamada eklendi ve ürün sahibi sonradan kabul etti.

## Keşif bulguları (`file:line`)

**Şema**
- `src/db/schema-core.ts:28-39` `departments`: `approver_email` NOT NULL, `archived_at`; yedek kolon yok.
- `src/db/schema-budget.ts:48-77` `reservations`; partial unique `reservations_active_document_idx` (`document_id WHERE released_at IS NULL`).
- `src/db/schema-budget.ts:80-89` `approval_tokens`: `token_hash` unique, `reservation_id` unique (K18.1), `expires_at`, `consumed_at`.
- `src/db/schema-budget.ts:92-125` `outbox_messages`: `approval_token_id` nullable FK (unique değil), `recipient`, `body`, `sent_at`, `attempt_count`, `last_error`, `next_attempt_at`; CHECK'ler `token_or_legacy`, `sent_is_final`, `scheduled_or_final`.
- `src/db/schema-documents.ts:36` `audit_event` bir pg enum'dur → `APPROVAL_RESENT` için `ALTER TYPE … ADD VALUE` gerekir.
- Son migration `drizzle/0022_documents_ettn_contract.sql`; journal 23 kayıt (0–22).

**SUBMIT**
- Route `src/server/budget.ts:69-86` (OPERATOR), 200 gövdesi `{ approvalLink, document }`.
- `src/server/budget-store.ts:136-205` `submitDocument`: kilit departman → zarf → belge; token `randomBytes(32)` `:171`, insert `:172-179`, departman adresi `:181-184`, link `:185`, outbox `:188-194` (`recipient = dept?.approverEmail ?? ""`), audit `SUBMITTED` `:196-202`.
- `src/domain/budget.ts:6,132` `APPROVAL_TTL_MS` 72 saat.

**Karar ve süre**
- `src/server/budget.ts:28-34,103-110` approvals uçları; `GONE` → 410 `TOKEN_GONE`.
- `src/server/approval-store.ts:96-134` `decideToken` → `lockTokenRows` (`src/server/sla-store.ts:39-57`, zarf → belge → token `FOR UPDATE`; departman kilitlenmez); `decideApproval` (`src/domain/budget.ts:144-149`); EXPIRED'da `expireLocked` aynı TX (`:104`); OK'de yalnız o token tüketilir (`:109`); audit `after.approver` `approverOf`'tan.
- `src/server/sla-store.ts:63-76` `expireLocked` token satırına dokunmaz; token'lar rezervasyon serbest kaldığı için geçersizdir.
- `src/server/department-guard.ts:13-22` `lockDepartment` `FOR SHARE` ve arşivde `DEPARTMENT_ARCHIVED` döner; yorum (`:9-11`) "canonical lock order: departments → budget_envelopes → documents".

**Outbox işçisi**
- `src/server/outbox-store.ts:27-76` `claimDue` (TX1): `FOR UPDATE SKIP LOCKED`, parti 20; ölü token → `TOKEN_INACTIVE` kapanış (`:55-65`); canlı satırda `attempt_count + 1` **SMTP'den önce** yazılır. `:100-127` `settle` (TX2) fencing.
- `src/domain/outbox.ts:6` `OUTBOX_MAX_ATTEMPTS = 5`, `:15` `TOKEN_INACTIVE`, `:26-32` `afterFailure` (≥5'te `next_attempt_at = NULL` + redakte), `:44` `redactApprovalLink`.
- `src/server/email.ts:6` `SendResult` hata metni hamdır (nodemailer `err.message`); hata sınıfı enum'u yoktur.
- Sonuç: 5. denemesi yolda (lease'li) satır `attempt_count = 5, sent_at NULL` taşır ama ölü değildir. Ölü ölçütü: `sent_at IS NULL AND next_attempt_at IS NULL AND last_error NOT IN ('TOKEN_INACTIVE','LEGACY_PRE_V2')`.

**Masa**
- `src/server/desk.ts:14` `GET /desk`; `src/server/desk-store.ts:18-25` `recentDocuments` `createdAt desc` + `DESK_LIMIT` (`src/contracts/desk.ts:75`, 200); `:122-164` `listDesk`. Yanıt dizisinde üst sınır şeması yok.
- Eski yüklenip yeni sunulan RESERVED belge 200'ün dışında kalabilir → ölü mektuplu RESERVED belgeler limitten bağımsız eklenir.
- Süzgeç istemcide: `src/client/screens/desk/desk-model.ts:5-14,62,135-171`; satır gerekçesi `desk-list.tsx:23-69`.
- Ham link bir kez: `src/client/queries/documents.ts:101-104`, `confirm.tsx:44-49`, `desk.tsx:49,182,276`, `link-band.tsx:6-12`.

**Yönetim**
- `src/server/admin.ts:55-74` departman uçları (FINANCE); `src/server/admin-store.ts:150-168` `updateDepartment` arşivde reddeder; `src/contracts/admin.ts:30-33` `departmentInputSchema`; istemci `src/client/screens/admin/department-dialogs.tsx:41-75`.

**Rate-limit**
- `src/domain/rate-limit.ts:9,11`, `src/server/security.ts:22-41,90-104`, `src/server/app.ts:52`. Yeniden gönderim sınırı süreç belleğinde değil, DB'de sayılır (karar 6).

**Satır bütçesi (`wc -l`)**
- `src/client/screens/desk/desk.tsx` 295 → yeşilken bölünür (link bandı durumu `desk-link.ts`'e). `pane.tsx` 275; diğer dokunulan dosyalar <250.

## AC18.7 — değişmeden geçecek v2 test dosyaları

Komut: `git show --diff-filter=A --name-only --format= 5c99f57 cda5c9f a300673 | grep -E '^(tests|e2e)/' | sort` (Dilim 4, 5, 11), artı `tests/approval-view.test.ts` (Dilim 7, onay akışı):

```
e2e/budget.spec.ts
tests/approval.test.ts
tests/approval-view.test.ts
tests/budget.test.ts
tests/domain-budget.test.ts
tests/domain-outbox.test.ts
tests/domain-rate-limit.test.ts
tests/env.test.ts
tests/origin-guard.test.ts
tests/outbox-worker.test.ts
tests/rate-limit.test.ts
tests/schema-evolution-outbox.test.ts
tests/sla.test.ts
tests/worker.test.ts
```

Kanıt: `git diff --exit-code main -- <liste>` + yeşil kapı. `tests/schema-evolution-outbox.test.ts` 0025 contract'tan sonra da değişmeden geçer.

## Kilit sırası

`departments` `FOR SHARE` → `budget_envelopes` `FOR UPDATE` → `documents` `FOR UPDATE` → rezervasyonun tüm `approval_tokens` satırları `ORDER BY id FOR UPDATE`. Departman adımı yalnız SUBMIT ve yeniden gönderimdedir (yeni para ya da link üreten yollar). Karar ve SLA taraması departmanı kilitlemez, zarftan başlar. Bir yol adım atlayabilir ama sırayı tersine çeviremez. SLA her adımda `SKIP LOCKED` kullanır.

## Canlı kontrol: ölü e-posta ve işçi yarışı

- `npm run dev:dead-approval -- <belge kimliği>` (`dev:expiring-approval` deseni, yalnız `spendgate_dev`, `NODE_ENV=production`'da ret): gerçek `deliverOutbox`'ı her zaman başarısız olan bir sender ve ileri alınan saatle 5 kez koşturur. **Plandan sapma:** yardımcı belgeyi kendisi yüklemez; e-Fatura XML'i yükleme ve sunma canlı kontrolde arayüzden yapılır (yükleme yolu zaten canlı kontrolün parçası), yardımcı o RESERVED belgenin kimliğini alır. Böylece yardımcı yalnız outbox'a dokunur.
- Yarış şöyle kapanır: (a) bu adımda API `WORKER_ENABLED=false` ile çalışır; (b) yardımcı başlamadan önce teslim bekleyen (`sent_at IS NULL AND next_attempt_at IS NOT NULL`) herhangi bir outbox satırı varsa hiçbir şey yazmadan sıfırdan farklı kodla çıkar, böylece başarısız sender başkasının satırına dokunamaz; (c) sonda kendi satırlarında `attempt_count = 5`, `next_attempt_at IS NULL`, `sent_at IS NULL` olduğunu doğrular, değilse sıfırdan farklı kodla çıkar. Yeniden gönderim e-postasını Mailpit'te görmek için API işçi açık yeniden başlatılır.
- **Sonuç (2026-12-14, ürün sahibi onayı):** dev yığını, `LLM_ADAPTER=fake COMPANY_TAX_ID=1234567890 npm run dev:server` (B'de başına `WORKER_ENABLED=false`), dev Mailpit `docker run … -p 127.0.0.1:1025:1025 -p 127.0.0.1:8025:8025 axllent/mailpit:latest`. Fixture'lar `temel-satis.xml` (Engineering, yedekli), `temel-kdv-sifir.xml` (Facilities, yedeksiz), `tevkifat.xml` (Engineering); canlı anahtar çakışması ve 2026-11 zarf bakiyesi önceden salt okunur sorguyla doğrulandı. A (AC18.8, AC18.4, AC18.5, AC18.7), B (AC18.1, AC18.2, AC18.3) ve C (TR/EN) geçti; ek olarak yedek onaycının kararı ve yedek rol için yeniden gönderim denendi. İlk liste `COMPANY_TAX_ID`'yi ve SMTP 1025'i dinleyen Mailpit'i atlamıştı (Dilim 16 dersi); koşulmadan geri çevrildi.
  - **Düzeltme (ürün sahibi bildirimi, 2026-12-14):** canlı kontrolü ürün sahibinin isteğiyle eleştirmen oturumu yürüttü (Claude masaüstü uygulamasının yerleşik tarayıcısı). Terminal adımlarını (sunucu yeniden başlatma, `dev:dead-approval`) ürün sahibi çalıştırdı. Onay ürün sahibinindir.
  - Kullanılan XML'ler: `temel-satis.xml` (Engineering; ürün sahibi arayüzden yükledi, asıl onayladı, POSTED); `temel-kdv-sifir.xml` (Facilities, yedeksiz, arayüzden, POSTED); `tevkifat.xml` (Engineering; B: ölü e-posta, asıl için yeniden gönderim, REJECTED); `belge-iskonto.xml` (Engineering; yedek onayladı, POSTED); `ticari-satis-iskonto.xml` (Facilities, yedeksiz; TICARIFATURA uyarısı göründü, REJECTED); `xml-stylesheet.xml` (Engineering; EN turu: ölü e-posta, yedek rol için yeniden gönderim, yedek REJECT etti).
  - Son dört belge dosya seçici yerine sayfadan `POST /documents` (FormData) ile yüklendi, çünkü tarayıcı paneli dosya seçiciyi açamıyor. Sunum, karar, süzgeç ve yeniden gönderim arayüzden yapıldı.
  - Demo belgeleri `SG2026120021` ve `SG2026120023` de sunulup onaylandı (yalnız dev verisi).
- Mailpit chaos yedek yoldur; compose `axllent/mailpit:latest` kullanır, sürüm ve belge doğrulanmadan kullanılmaz. **Sonuç: kullanılmadı.** `npm run dev:dead-approval` yazıldı ve testlendi (`tests/dev-dead-approval.test.ts`), bu yüzden chaos doğrulaması gerekmedi.
- AC18.7 kanıtı: `git diff --exit-code main -- <yukarıdaki 14 dosya>` → çıkış 0 (2026-12-13).

## Kırmızı-önce raporu

Yöntem: yeni ve değişen test dosyaları (ve `tests/approvers.ts` yardımcısı), uygulama olmadan, pre-split commit'i `7792194` üzerinde scratchpad'deki ayrı bir `git worktree`'de koşuldu. Koşu, eski şemayla (22 migration) yeni açılan geçici `spendgate_red_test` veritabanına karşı yapıldı; çünkü `spendgate_test` 0025'e taşınmıştı. Sonra worktree silindi, geçici DB düşürüldü; `git worktree list` tek satır.

| Dosya | Test | Başarısız | İlk hata |
| :--- | ---: | ---: | :--- |
| `tests/approval-backup.test.ts` | 10 | dosya | `update "departments" set  where …` (yedek kolonu yok; 10 atlandı) |
| `tests/approval-resend.test.ts` | — | dosya | `Cannot find module '../src/domain/approval-resend'` |
| `tests/desk-delivery.test.ts` | 5 | dosya | `update "departments" set  where …` (yedek kolonu yok; 5 atlandı) |
| `tests/dev-dead-approval.test.ts` | — | dosya | `Cannot find module '../src/db/dev-dead-approval'` |
| `tests/domain-delivery.test.ts` | — | dosya | `Cannot find module '../src/domain/approval-resend'` |
| `tests/schema-evolution-approvers.test.ts` | 3 | 3 | `migration 0023_approvers_expand exists: expected -1 to be greater than or equal to 0` |
| `tests/admin-departments.test.ts` | 3 | 1 | AC18.8: `expected undefined to be 'second@test.local'` (eski iki test geçer) |
| `tests/client-desk-model.test.ts` | — | 0 | yalnız fixture'a `deliveryFailures`/`resendTargets` eklendi; davranış değişmedi |

Toplam: 8 dosyanın 7'si kırmızı (3 modül yokluğu, 2 `beforeAll`'da şema, 2 davranış). Uygulamadan sonra aynı dosyalar yeşil; tam sayım gate-runner raporundadır.

## Uygulama notları

- **Pre-split:** planda `desk-link.ts` yazıyordu; modal katmanları `desk-layers.tsx`'e taşındı (desk.tsx 295 → 261). Link durumu `desk.tsx`'te `links` dizisi olarak kaldı.
- **AC18.2 rate-limit:** plan bu şartı atlamıştı; uygulamada eklendi. `RESEND_RULE` IP başına 20 / dk, `/approvals/*` sayacından ayrı anahtar (`resend:<ip>`); ADR-0011 §6 ve PRODUCT H2'ye yazıldı. Test: `tests/approval-resend.test.ts` "rate limit".
- **Diyalog verisi:** yeniden gönderim diyaloğunun "token'sız rol pasif" kuralı için Masa satırı `resendTargets` ({rol, güncel adres, kullanılabilir mi}) taşır; token ya da link taşımaz (`src/server/desk-delivery.ts`).
- **Yönetim etiketi:** "Yedek onaycı (isteğe bağlı)"; "Yedek onaycı e-postası" olsaydı E2E'nin `getByLabel("Onaycı e-postası")` alt dize eşleşmesi iki alana düşerdi.
- **E2E ölü e-posta:** E2E sunucusu gerçek saatte çalışır; `e2e/support/db.ts` `failApprovalEmail` satırı işçinin beşinci başarısızlıktan sonra bıraktığı duruma getirir. Canlı kontrolde aynı durum `npm run dev:dead-approval` ile gerçek işçi koduyla üretilir.

## Gözlenen tuhaflıklar

PR'ın "Gözlenen tuhaflıklar" listesi: #92, #93, #94, #95, #30.
- #95: yeniden gönderimden sonraki tek linkli bant linkin kime gittiğini (rol, alıcı) göstermez; iki linkli bant gösterir (`src/client/screens/desk/link-band.tsx:21`, `:64-66`). Canlı kontrolde bulundu, bu dilimde düzeltilmedi.
- #94: `PUT /departments/:id` gövdesinde `backupApproverEmail` yoksa `.default(null)` yedek onaycıyı sessizce siler (`src/contracts/admin.ts:34`); arayüz alanı her zaman gönderir. Adversarial review'da bulundu, bu dilimde düzeltilmedi.
- #92: 0025'ten sonra `approval_tokens.reservation_id` üzerinde yalnız kısmi index kalıyor.
- #93: ana JS paketi Vite'ın 500 kB uyarı sınırını geçti (503,95 kB).
- #30: E2E'deki `<p> cannot contain a nested <div>` konsol hatası. Main'de açık olan sorundur (#89 onun kopyası olarak kapandı), bu dilimde ortaya çıkmadı; yeni issue açılmadı.
