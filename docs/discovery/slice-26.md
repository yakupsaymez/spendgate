# Dilim 26 — Keşif, Ön Koşul Kanıtı ve Onaylı Plan

Dal: `slice/26-read-models`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2026-12-26'da `main` (`b24c45b`) üzerinde, `0 diff` iken yapıldı. Plan r2'yi ürün sahibi aynı gün onayladı; eleştirmenin r1 bulguları (B1–B14) plana, r2 koşulları (K1–K4) bu dosyaya işlendi. AC metinleri `docs/ROADMAP.md` "Dilim 26" bölümündedir. Satır numaraları `b24c45b` içindir.

## Bağlam

Savak sayfaları (27–33) bugünkü yanıtlarda olmayan alanlar istiyor. Masa da en yeni 200 belgede kesiliyor; eski bir açık iş görünmeyebiliyor. Bu dilim alanları ve ADR-0024 §4'ü sunucuya koyar. Ekranların görünüşü değişmez; 200'den çok belgede eski Masa daha çok satır listeler.

## Ön koşullar

- **K26.1** KARŞILANDI: plan migration gerektirmiyor. Karar `reservations.released_at` ve `release_reason`, rol APPROVED/REJECTED olayının `after.role` alanı, ters kayıt `ledger_entries` (REVERSAL), elden çıkarma `audit_events.created_at`, dönem `budget_envelopes.period`, gönderim sayısı `approval_tokens` satırlarından gelir.
- **K26.2** KARŞILANDI: ürün sahibi 2026-12-26'da B seçeneğini seçti. Örnekler `persistExtraction` ile yazılır, `FakeLLMAdapter` hiç açılmaz, PRODUCT Q5 ve ADR-0007 §7 değişmez. Yol ve engelleri aşağıda "Örnek PDF yolu"ndadır.
- **K26.3** KARŞILANDI: sınır iki yerdedir. Masa'yı `src/contracts/desk.ts:121` (`DESK_LIMIT`) ve onu kullanan `src/server/desk-store.ts:28` besler. `src/server/documents.ts:90` (`.limit(200)`) yalnız `GET /documents` içindir; onu istemci kullanmaz, `scripts/smoke.mjs:24` ve `tests/documents.test.ts:259` çağırır. İstemcide ayrıca kesme yoktur.
- **K26.4** KARŞILANDI: eski "Onaya sunuldu" olayı olduğu gibi döner; `recipients` anahtarı yoktur. Sunucu tahmin etmez, boş liste de koymaz.

## Kapsam dışı ve yasaklar

- **#179 (iPhone'da beyaz zemin) bu dilimin kapsamı dışındadır.** Ürün sahibi kararıyla Dilim 27'ye yazılacaktır. Issue'nun metni "slice 26 keşfinde ele alınacak" der; geçerli olan bu karardır.
- Bütçe'nin okuma modelleri (34) ve her türlü ekran değişikliği kapsam dışıdır.
- Üretim yığınına (`spendgate`, port 3200) dokunulmaz. Canlı kontrol yalnız livecheck yığınındadır.
- `.env` okunmaz. Şifre hiçbir yere yazılmaz. Kilitli dosyalar yamayla değişir.
- Canlı kontrol onayından önce push ve PR yok.

## Ürün sahibi kararları (2026-12-26, yeniden sorulmaz)

1. Örnek PDF yolu: **B** (`persistExtraction`; sahte adaptör yok).
2. Hafta kuralı: **evet.** Hafta önceki ayda başladıysa Kapandı penceresi pazartesiden başlar (ADR-0026 §2).
3. Karar saati **yalnız** approve/reject yanıtındadır (ADR-0026 §4).
4. `GET /documents`'ın 200 sınırı **kalır**; kod değişmez.
5. Dosya sınırı 15 yerine **30** (15 kod, 10 test, 5 belge); yamayla `docs/ROADMAP.md` 31.
6. Plan sınırı 35 yerine **75** dolu satır.
7. Commit 3 sonrası: `tsconfig.json` için 31. dosya **kabul**; yamayla `docs/ROADMAP.md` 32. RUNBOOK'ta yalnız `--samples` bayrağı anlatılır, tam komut `CLAUDE.md`'dedir (yoksa `scripts/seal/runbook-map.json` da değişirdi).

## Bugünkü durum (`dosya:satır`)

- Masa: `listDesk(db)` `src/server/desk-store.ts:131-183`, saat almaz; route `src/server/desk.ts:14`, `readModelRoutes(db, auth)` `src/server/app.ts`. Bütün sorgular topludur, belge başına sorgu yoktur.
- Mükerrer: `duplicateHolders` `desk-store.ts:59-91` yalnız D1'e ve yaşayan belgeye bakar. Eski Masa'nın cümlesi `duplicateOf.invoiceDate`'e bağlıdır (`src/client/screens/desk/desk-model.ts:155`).
- Çakışan anahtar: `statusEvent` `src/server/document-rows.ts:47-63`, `after.duplicateKey` (`D1`, `ETTN` ya da `FILE`); sahibin kimliği yazılmaz (`docs/PRODUCT.md:282`, #79).
- Gönderim: `resendTargets` `src/server/desk-delivery.ts:58-104`; sınır `RESEND_LIMIT = 5` (`src/domain/approval-resend.ts:4`), sayı o rolün linkleri − 1'dir.
- Onay: `readApproval` `src/server/approval-store.ts:42-93` rol, dönem ve saat vermez; kullanılmış ya da süresi dolmuş link 410 alır (`:58`). Karar yanıtı yalnız `{status}` (`src/server/budget.ts:35`).
- Sunma: SUBMITTED olayı `src/server/budget-store.ts:198-204`; alıcı rolleri `links` içinde orada hazırdır.
- Kapıdan geçiş: sonucu tek işlev yazar (`document-rows.ts:59`). PDF `src/server/document-store.ts:223-225`; e-Fatura `src/server/einvoice/persist.ts:62` aynı işlevi çağırır; düzeltme sonrası `src/server/document-correct.ts:104`. Düzeltme yalnız karantinada açıktır (`src/domain/document.ts:211-213`), bu yüzden bir belgede en çok bir EXTRACTED olayı olur.
- UPLOADED veritabanına hiç yazılmaz (`document-store.ts:176`); sütunun varsayılanıdır (`src/db/schema-documents.ts:46`).
- Ana JS: `dist/assets/index-CJa3b-mg.js` 525.762 B (`b24c45b`).

### Durum sınıfı ve kapanış anı

| Durum | Sınıf | `closedAt` kaynağı |
|---|---|---|
| UPLOADED, EXTRACTED, QUARANTINED, RESERVED | açık | yok |
| EXPIRED | açık | yok; yeniden sunulabilir (`canSubmit`, `src/domain/budget.ts`) |
| POSTED, REJECTED | kapanmış | `reservations.released_at` (APPROVED ya da REJECTED) |
| REVERSED | kapanmış | ters kaydın `ledger_entries.created_at` değeri; `decidedAt` ilk onayın saati kalır |
| DISCARDED | kapanmış | DISCARDED olayının `audit_events.created_at` değeri |

### 27–33 taraması

Bütün AC'ler okundu; bu dilimin eklediklerinden başka okuma alanı kalmıyor. Dosya bilgisi (`fileOf`), sunma ve yeniden gönderme yanıtındaki `links`, bütçelerin `closedAt` ve arşiv bilgisi bugün vardır. AC32.5 kayıtlı belgeyi Masa yanıtından okur, çünkü açık belge hiç kesilmez. Sunucu davranışı değişen AC'ler kendi dilimlerinde kalır: AC27.11, AC28.1, AC28.8, AC30.4, AC33.4, AC33.5.

## Örnek PDF yolu (K26.2, B seçeneği)

`npm run smoke -- --livecheck up [--tls] --samples`. Adım `persistExtraction` ile yazar (kapı ve mükerrer denetimi gerçektir), sonra `submitDocument`, `decideToken`, `reverseDocument` ve `correctDocument` çağırır. Elden çıkarma örneği yoktur: o işlem route'un içindedir (`src/server/documents.ts:198-216`), ürün sahibi canlı kontrolde bir belgeyi eski Masa'da kendisi elden çıkarır.

**Hesaplar.** Livecheck `src/db/seed.ts`'i çalıştırmaz: `docker-compose.yml:165` → `vite.server.config.ts:16` → `src/db/seed-production.ts:57-59` yalnız bir FINANCE açar. OPERATOR ve departman yoktur (`/slice-finish` adım 5'teki yanlış cümle: #181). Adım `operator@livecheck.local` hesabını, FINANCE'in o koşudaki şifresiyle açar. Şifre betiğin belleğinden ortam değişkeniyle geçer; dosyaya, loga ve komut satırına yazılmaz. `--rm` kabı yaşarken `docker inspect` ile okunabilir; seed'de de böyledir (`docker-compose.yml:169`).

**Üretimde neden kapalı.** Dört ayrı engel:

1. Paket imajda yoktur: `var/livecheck/`'e derlenir, `.dockerignore` `var/`'ı dışlar, `vite.server.config.ts` girişlerinde yoktur.
2. Varsayılan compose'da servisi yoktur.
3. Compose proje adı `spendgate-livecheck` değilse veritabanına bağlanmadan çıkar.
4. Veritabanı boş livecheck kurulumu değilse yazmaz: tek kullanıcı FINANCE `finance@livecheck.local`, sıfır departman, sıfır belge.

Livecheck ve üretim veritabanının adı aynıdır (`spendgate`, `docker-compose.yml:10`); ada bakmak ayırt etmez. Dev'in koruması (`assertDemoDatabase`, `src/db/seed-demo.ts:110,116`) 0 diff kalır.

**Konteynerde denendi (2026-12-26).** `--livecheck up --port 3399 --samples` 13 belge yazdı: Masa'da yedi durum (elden çıkarma yok), dört karantina nedeni ve üç bütçe ön izlemesi (`OK`, `NO_ENVELOPE`, `SHORT`) görüldü, 13 PDF'in hepsi API'den açıldı. `LIVECHECK_PROJECT=spendgate` ile aynı paket ağsız kapta 1 koduyla durdu. `spendgate:smoke` imajında adımın dosyası yoktur. Yığın `down` ile silindi; üretim yığınının kap kimlikleri ve başlangıç saatleri önce ve sonra aynıydı. TLS yolu yalnız sahte docker ile sınandı (`tests/livecheck-samples.test.ts`); gerçek yığında ilk kez canlı kontrolde koşar.

## Eleştirmen koşulları (plan r2, 2026-12-26 17:35)

- **K1 — AC26.9 ölçümü ürün sahibindedir.** Canlı kontrol sürerken ajana iş gitmez. Canlı kontrol listesi iki tek satırlık komut verir: biri API logundan yalnız `/desk` isteklerinin `durationMs` değerlerini basar, öteki salt okunur `SELECT` ile durum başına satır sayısını. Çıktılarında şifre, e-posta ve token yoktur. Sayıları PR gövdesine ajan, canlı kontrol onayından sonra yazar.
- **K2 — üçüncü engel sabit yazı değildir.** Proje adı örnek servisine compose'un kendi değişkeniyle geçer (`${COMPOSE_PROJECT_NAME}`); `-p spendgate` verilirse değer `spendgate` olur ve adım durur. 2026-12-26'da `docker compose config` ile iki proje adında da denendi. `tests/compose-livecheck.test.ts` değerin sabit yazılmadığını ve `-p`'yi izlediğini ölçer.
- **K3 — örnek belgelerin dosyası depoya da yazılır.** `persistExtraction`, `file` ve `storeFile` verilirse dosyayı yüklemedeki yolla, dosya kilidi altında yazar (`document-store.ts` `liveFileHolder`, `documents.ts:138-146`). Örnek adımı ikisini de verir ve livecheck'in `storage` hacmini bağlar; bu yüzden dosya Belge'de ve onay sayfasında açılır. Test bunu depodan okuyarak doğrular.
- **K4 — kayıtlı belge "o anahtarı taşıyan son kapanmış belge"dir** (yaşayan yoksa); çakışılan belgenin kendisi olmayabilir, çünkü olay sahibin kimliğini yazmaz. ADR-0026 §3 bunu bir cümleyle söyler.

Commit 3 incelemesinin koşulları (2026-12-26 18:20):

- **G1** Son QUARANTINED olayı `audit_events.id` sırasıyla seçilir; `created_at` işlemin başladığı andır.
- **N1** Karar yanıtındaki `decidedAt`, `reservations.released_at` ile aynı değerdir; saat ikinci kez okunmaz.
- **N2** Onaycıya departman kimliği gitmediğini ölçen test, eski ve yeni departmanın UUID'sini ham yanıtta arar.
- **N3** `vite.samples.config.ts` `tsconfig.json`'ın `include` listesindedir; yoksa `tsc` onu görmez.

Commit 5 incelemesinin koşulları (2026-12-26 18:45, engelleyici yok):

- **Kırmızı koşu.** Commit 5'in testleri koddan önce yazıldı ama uygulamadan önce koşulmadı; eleştirmen kendi kopyasında 10 mutant denedi ve 10'u da testlerde kırmızı verdi. Bu cümle PR gövdesine de yazılır.
- **C1, C2** ADR-0026'nın madde numaraları koddaki atıflarla aynıdır. PRODUCT'ta Masa sınırı I4'e geçti; belge listesi ve defter sayfası §8'de #43 ile kaldı.
- **G3** Ters kayıt gerekçesini OPERATOR da görür (PRODUCT L5, AC26.1). Bu bütünüyle yeni değildir: `GET /documents/:id` olay geçmişini her oturuma `b24c45b`'de de veriyordu (`src/server/document-read.ts:81-111`), belge bölmesi gerekçeyi gösteriyordu (`src/client/screens/audit-trail.tsx:50`). Yeni olan Masa yanıtıdır.
- **C4** ROADMAP yaması #179'u ve G27.2'yi Dilim 27'ye ekler. G27.2 bakım PR'ına (#183) bağlıdır: `var/patches/slice-26-roadmap.patch` (git dışı), sha256 `aea9ececd886c10711a315194b701d29f10153e39358b388e092cd29186b063b`; ürün sahibi uygular.
- **C5** aşağıdaki canlı kontrol listesindedir.

## Canlı kontrol listesine girecekler

- `--tls --samples` gerçek yığında ilk kez burada koşar. Örnek adımı hata verirse betik FINANCE şifresini basmadan durur (`scripts/smoke-livecheck.mjs`, `upTls`). Çaresi `--livecheck down`, sonra yeniden `up`'tır.
- K1'in iki komutu: `/desk` isteklerinin `durationMs` değerleri ve durum başına satır sayısı.
- Ürün sahibi bir belgeyi eski Masa'da elden çıkarır; örneklerde o durum yoktur.

## Seam kararları

- **Masa penceresi:** `listDesk(db, now)` = bütün açık belgeler + penceredeki bütün kapanmışlar + en yeni 200 kapanmış belge (bugünkü listenin üst kümesi). Pencere, İstanbul saatiyle bu ayın başı ile bu haftanın pazartesisinden erken olanda başlar ve kapanış anına bakar. Sınıf, dokuz durumun hepsini isteyen tek tablodadır; SQL "kapanmış olmayan her şey açıktır" der.
- **Kapanış:** `closing {closedAt, decidedAt, decidedByRole, reversalReason}`; açık belgede `null`. Rolü yazılmamış eski kararda rol, kaynağı bulunamayan kapanışta saat `null`'dır.
- **Belge alanları:** `supplierName`, `einvoiceProfile`, `source`, `currency`, `registeredDocument {id, status, invoiceDate, key}`. Anahtarı son QUARANTINED olayı söyler; olay ile alanlar ayrışırsa olay geçerlidir ve başka anahtara geçilmez. Anahtarı yazılmamış eski olayda yalnız D1 aranır. `duplicateOf` aynen kalır.
- **Gönderim:** `resendTargets` satırına `resendCount` ve `hasLink`.
- **Onay:** GET'e `approverRole`, `period`, `submittedAt`, `gatePassedAt`; approve/reject yanıtına `decidedAt`. SUBMITTED olayına `recipients: ["PRIMARY"]` ya da `["PRIMARY","BACKUP"]`, adres yazılmadan.

## Commit sırası

1. Bu dosya.
2. Masa penceresi ve kapanış.
3. Belge alanları, kayıtlı belge, gönderim. ■ DUR ve SOR: commit 3
4. Onay yanıtı ve alıcılar.
5. Örnek PDF adımı. ■ DUR ve SOR: commit 5
6. ADR-0026, PRODUCT, RUNBOOK, CLAUDE.md, ROADMAP yaması.

## Gözlenen tuhaflıklar

- #181: `/slice-finish` adım 5 livecheck için yanlış seed'i anlatıyor.
- #182: Masa her istekte `audit_events`'i olay türü ve tarihle tarıyor; bunu kapsayan indeks yok (G2). Çözüm migration ister, bu dilimin kapsamı dışındadır.
