# Dilim 20 — Keşif ve Ön Koşul Kanıtı

Dal: `slice/20-data-protection`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; sonradan tamamlanacak kanıt `| KALAN: <adım>` ile yazılır.
Keşif 2026-12-16'da `main` (`79d3769`) üzerinde, `0 diff` iken yapıldı. Plan rev. 3 ürün sahibince onaylandı (rev. 1 bulguları 1–13, rev. 2 bulguları 1–17 ve onay notundaki 4 nokta işlendi).

## Ön koşullar

- **G20.1** KARŞILANDI: ürün sahibi `DISCARDED_RETENTION_DAYS = 90` gün seçti (varsayılanla aynı, açıkça seçildi; 2026-12-16 oturum mesajı).

`docs/ROADMAP.md` Dilim 20 bölümünde (`:245-262`) başka `G…` ya da `K…` kimliği yoktur.

## Keşif olguları (`dosya:satır`)

### Saklama süresinin başlangıcı
- `documents` tablosunda durum değişim zamanı yok; yalnız `created_at` (`src/db/schema-documents.ts:66`).
- DISCARDED anı: `DISCARDED` audit olayı, durum değişikliğiyle aynı transaction'da (`src/server/documents.ts:175-185`).
- PARSE_FAILED anı: satır bu durumla eklenir, `QUARANTINED` audit olayı aynı transaction'da (`src/server/document-store.ts:177-183`, `statusEvent` `:65`).
- dev'de audit olayı eksik DISCARDED satır yok (salt okunur sorgu: 0).

### Yükleme, kilit ve dosya yazma
- Bugünkü sıra: `put` (`src/server/documents.ts:123`) → LLM `safeExtract` transaction dışında (`:130-133`) → persist.
- `documents` satırı yazan bütün yollar iki transaction'da birleşir; ikisi de `liveFileHolder` (`src/server/document-store.ts:156-160`, `doc_sha:<sha>` xact advisory kilidi) çağırır:
  - LLM başarılı ya da karantina (ARITHMETIC_MISMATCH, DUPLICATE_CONFLICT, UNSUPPORTED_CONTENT): `persistExtraction` transaction `:221`, kilit `:223`.
  - LLM PARSE_FAILED: `persistExtraction` `:217` → `insertParseFailed` `:188` → `insertWithoutFields` transaction `:177`, kilit `:179`. `PERSIST_REJECTED` `:258` aynı yol.
  - XML EXTRACTED ve XML karantina: `persistEinvoice` (`src/server/einvoice/persist.ts:26`) → `persistExtraction` transaction `:221`.
  - XML PARSE_FAILED: `persist.ts:18` → `persistXmlParseFailed` `:192` → transaction `:177`. XML hassasiyet UNSUPPORTED: `persist.ts:25` → `persistXmlUnsupported` `:199` → transaction `:177`.
- Kilit LLM çağrısını kapsamaz (transaction `:221` LLM'den sonra açılır). Bugün `put` kilidin dışındadır.
- Depo: key `ab/<sha>` (`src/server/blob-store.ts:20`), dosya 0444 (`:44`), silme API'si yok (`:30-31`). Var olan dosyada `put` yazmaz ve mtime'ı yenilemez (`:39`).
- Depo kökü veritabanını izler: `FILE_STORAGE_DIR`, yoksa `var/storage/<db adı>` (`src/server/blob-store.ts:80-85`). `databaseUrl()` varsayılanı `spendgate_dev` (`src/db/client.ts:5-9`).

### Önizleme
- `serveDocumentFile` satırdan yalnız key/mime okur; dosya eksikse çıplak 500 (`src/server/document-file.ts:77-87`). Yetki matrisi `:46-67`.
- İstemci boş durumu `fp-missing` (`src/client/screens/preview/file-preview.tsx:49-56`); çağıranlar `desk/pane.tsx:195`, `approver/approval-page.tsx:96-100`.
- Masa'da DISCARDED belge "Kapanan" sekmesindedir (`src/client/screens/desk/desk-model.ts:16-17`); adres `?tab=closed&doc=<id>`. Liste son 200 belgedir (`src/contracts/desk.ts:112`).

### Yedek ve restore
- Manifest kümesi süzgeçsiz: `SELECT DISTINCT file_storage_key … WHERE file_storage_key IS NOT NULL` (`src/db/backup-manifest.ts:43-45`).
- `checkBlobs` hem yedekte (`write`, sorun varsa çıkış 3; `INCOMPLETE_EXIT_CODE` `src/domain/backup-manifest.ts:4`) hem restore `verify` yolunda çağrılır (`src/db/backup-manifest.ts:61-91`).
- Drill: fixture adımı `scripts/restore-drill.sh:212-213`; kaynakta durum listesi `:214-217`; "stored PDF" sayımı `:221-222`. Fixture DISCARDED üretmez (`tests/restore-drill-fixture.test.ts:41-68`). İsim koruması `case` beyaz listesiyle (`restore-drill.sh:40,46`).

### TCKN'nin sunucudan çıktığı yerler
- Masa listesi `src/server/desk-store.ts:163` (kontrat `src/contracts/desk.ts:86`, serbest `z.string()`).
- Zarf kayıtları `src/server/budget-read.ts:24` (kontrat `src/contracts/desk.ts:118`).
- Defter sayfası ve CSV `src/server/ledger-query.ts:24,88` (kontratsız).
- Onaycı `src/server/approval-store.ts:66` (kontratsız); onaycı ekranının başlığı ve e-Fatura düz metin önizlemesi aynı yanıttan çizilir (`approval-page.tsx:96-108` → `einvoice-preview.tsx:44,82`). Onaycıya giden düzeltme geçmişi `src/server/approval-view.ts:52-53`.
- Belge ayrıntısı `src/server/document-read.ts:19-33`, rota `requireSession` (`src/server/documents.ts:83`): oturumsuz 401, onay token'ı bu rotada geçmez.
- E-posta gövdesi yalnız fatura no + link (`src/server/approval-link.ts:44`; `src/server/outbox-store.ts:88`): maskeleme gerekmez.

### Log
- `src/server/index.ts:23` `err.message`; `src/server/worker.ts:38` ham `err`; `src/server/document-store.ts:257` ham `err`. İstek logu yok. `src/` `.env` yüklemez (dotenv / `--env-file` yok).

### Livecheck yığını
- Compose ortamı `composeEnv` ile verilir; `COMPANY_TAX_ID` vb. interpolasyonla gelir (`scripts/smoke.mjs:53-70`, `--env-file /dev/null` `:73`).
- API depo hacmi `storage:/app/var/storage` (`docker-compose.livecheck.yml:13-14`); Mailpit yayınlanmaz (`:17-18`).
- Sunucu paketinin girişleri `vite.server.config.ts:13-17`; Dockerfile `dist-server`'ı kopyalar.

### Fixture'lar
- Kökteki bütün e-Fatura fixture'larının tedarikçisi VKN 1288331521; alıcı VKN 1234567890 = smoke/livecheck `COMPANY_TAX_ID` (`scripts/smoke.mjs:63`). UBL-TR'de TCKN tarafı `cac:Person` taşır (`tests/fixtures/einvoice/gib/HASTANE.xml:95-124`).

### dev verisi (salt okunur sorgu, 2026-12-16)
- mark: durumca uygun 9 satır (DISCARDED 4, QUARANTINED/PARSE_FAILED 5); en eskisi 2026-12-07 → 90 günde **0 uygun**.
- clean: `var/storage/spendgate_dev` altında `ab/<sha>` dosyası 8, desen dışı 0; dolu `file_storage_key` farklı değer 8; dosyasız satır 43 → **beklenen sahipsiz 0**, atlanan 0.

### Satır bütçesi
- Hedeflerin hiçbiri 300+ değil: `desk/pane.tsx` 282, `restore-drill.sh` 279, `smoke.mjs` 261, `document-store.ts` 260, `harness.ts` 233. Ön bölme yok.

## Ürün sahibi kararları (plan rev. 3 onayı, 2026-12-16)

1. Canlı kontrolde `spendgate_dev`'de saklama ve temizlik işleri yalnız kuru çalışır; gerçek işaret ve silme yalnız `npm run smoke -- --livecheck` yığınında, yalnız e-Fatura XML fixture'larıyla yapılır. Mekanizma: `--apply` dev korumasıyla reddedilir (ADR-0013 §4).
2. Defter CSV'sinde de TCKN maskelenir; CSV `docs/DATA.md`'de sistem dışına çıkan akış olarak listelenir (maskeli TCKN, VKN, varsa tedarikçi adı).
3. Yalnız ekleme alan tablolar (`audit_events`, `admin_events`, `outbox_messages`, `ledger_entries`) süresiz tutulur; silme ya da anonimleştirme yok. #99 parkta.
4. Saklama ve temizlik production'da elle çalıştırılır; zamanlama Dilim 22'ye bırakılır.
5. Canlı kontrol listesindeki her komut ajanın denediği haliyle verilir; livecheck yığını için sarmalayıcı (`--livecheck retention …`, `--livecheck logs`).
6. Onaycı ekranının e-Fatura önizlemesi de maskelenir (aynı yanıt); `GET /documents/:id` oturumsuz ve yalnız token'la 401 döner (testli).
7. 15 dosya sınırı aşılır; commit'ler AC grubuna göre ayrılır (maskeleme, log, saklama+temizlik, yedek, belge).

## Uygulama notları

- **Saklama CLI'sinin ortamı (#52):** `src/db/file-retention.ts` `loadEnv`'i çağırmaz. dev'de `LLM_ADAPTER` vb. olmadan çalışır; yalnız `DATABASE_URL` (yoksa `databaseUrl()` varsayılanı `spendgate_dev`), `FILE_STORAGE_DIR` (yoksa `var/storage/<db>`), `DISCARDED_RETENTION_DAYS`, `FILE_CLEANUP_GRACE_HOURS` okunur. `.env` hiçbir yerde yüklenmez.
- **`put` taşındı:** `src/server/documents.ts` artık `storeFile` thunk'ı verir; `liveFileHolder` (`src/server/document-store.ts`) kilit → canlı sahip denetimi → sahip yoksa `storeFile()` sırasıyla çalışır. Yarış testi (`tests/file-retention-race.test.ts`) eski yerleşimde beş yolun beşinde düştü, yenisinde geçti.
- **Log testi süreç düzeyindedir:** API `tsx src/server/index.ts` olarak sıfırdan kurulan ortamla açılır (`tests/log-capture.ts`); `WORKER_INTERVAL_MS` bu test için `env.ts`'e eklendi (varsayılan 60000). Üç yol testi eski log satırlarıyla düştü.
- **Sınıflandırıcı engeli:** dev korumasını `spendgate_dev` adıyla gerçekten süreç başlatarak sınayan ilk test, auto mode sınıflandırıcısınca engellendi. Test yeniden kuruldu: hiçbir test süreci `spendgate_dev`'e ya da dev deposuna yöneltilmez; ret yolu geçici bir "dev deposu" verilerek süreç içinde (`runRetention(..., devRoot)`) sınanır, `spendgate_dev` adı yalnız `devGuard`'a saf değer olarak verilir.
- **İnceleme bulgusu (adversarial-reviewer, HIGH-RISK):** `src/server/app.ts`'te `onError` yoktu; Hono'nun varsayılanı (`hono-base.js:21` `console.error(err)`) Drizzle hatasının `params`'ını (e-posta, TCKN) loga basardı. Düzeltildi: `app.onError` → `describeError`, 500 korunur; `tests/log-privacy-routes.test.ts` eski kodda kırmızıydı (3f54cfb).
- **Doğrulama (sırayla):** gate-runner `check` 1246 geçti / 1 atlandı, `test:e2e` 52 geçti / 1 atlandı (23d45c4). Düzeltmeden sonra `npm run drill:restore` PASS, rapor commit'i `3f54cfb` = HEAD, içinde `check` ve `test:e2e` PASS. ADR-0006 provası: `spendgate_dev_copy` (pg_dump → pg_restore) → migrate → `db:check` yeşil → `spendgate_dev` migrate → `db:check` yeşil; son kayıt id 28 (`df69d997…`), işaretli satır 0; kopya silindi.
- **Canlı kontrol ön koşusu (2026-12-16, komutlar listede verildiği haliyle):**
  - `npm run retention:mark` → çıkış 0, "candidates 4, due 0, not yet 4; no start event 0". Keşifteki 9 aday durum sayısıydı; dosyası saklı olan (aday) 4'tür, 5 PARSE_FAILED satırın dosyası yok.
  - `npm run retention:clean` → çıkış 0, "files 8, referenced 8, young 0; orphans 0, deleted 0, skipped 1" (`.tmp` dizini atlanır).
  - `npm run retention:mark -- --apply` (dev'de ret, çıkış 2): ajanın denemesi auto mode sınıflandırıcısınca engellendi; ön koşusu **yapılmadı**, ürün sahibi canlı kontrolde koşar. Ret yolu `tests/file-retention-cli.test.ts`'te süreç içinde kanıtlı.
  - `npm run smoke -- --livecheck up`: 3200'ü bu dilimin başlatmadığı `spendgate-api-1` tutuyordu (dokunulmadı) → `--port 3201` ile çıkış 0, `http://localhost:3201`.
  - `npm run smoke -- --livecheck retention mark|clean --port 3201` → çıkış 0. Aynı hacim kanıtı: API'ye yüklenen `temel-satis-tckn.xml` (`0e/0e4234…`) `docker compose … exec -T api find var/storage` çıktısında ve sarmalayıcının `clean` kuru koşusunda "files 1, referenced 1" olarak görüldü.
  - `npm run --silent smoke -- --livecheck logs --port 3201 | wc -l` → 1 (açılış satırı); aynı çıktıda `grep -E '10000000146|operator@livecheck.local|approver@livecheck.local|finance@livecheck.local|/approve/'` → eşleşme yok.
  - `npm run smoke -- --livecheck down --port 3201` → hacimler silindi.
- **Gözlenen tuhaflık:** #104 — `scripts/check-slice-preconditions.mjs:42` `**G20.1 (isteğe bağlı)**` biçimini yakalamaz; bu dilim için "answers 0 precondition(s)" basar.
