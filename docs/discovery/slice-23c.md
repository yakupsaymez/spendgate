# Dilim 23C — Keşif, Ön Koşul Kanıtı ve Onaylı Plan

Dal: `slice/23c-schema-and-ops`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2026-12-22'de `main` (`3851a29`) üzerinde, `0 diff` iken yapıldı. Plan dış eleştirmen incelemesinden geçti ve ürün sahibince onaylandı. AC metinleri `docs/ROADMAP.md` "Dilim 23C" bölümündedir. Bu dosya, planın geçerli tek hâlidir; satır numaraları `3851a29` içindir.

## Ön koşullar

- **G23C.1** KARŞILANDI: #82 kapalı; yama `480e62b` (#146), 23B'den (`3851a29`) önce girdi; canlı kontrol şablonu `.claude/skills/slice-finish/SKILL.md:13-18`.
- **K23C.1** KARŞILANDI: açılışta red seçildi; ölçüm ve gerekçe aşağıda "K23C.1 — vekil güveni"; Filtre 2 tamam, kanıt C6 testleri: `tests/tls-config.test.ts` "a TLS host needs proxy trust (AC23C.6)" (host var + `false`/boş/yok → red; host var + `true` ve host yok/boş → açılır; compose adı `api`'ye geçirir)
- **K23C.2** KARŞILANDI: temizlik `TRUNCATE … CASCADE` iledir ve yalnız `tests/db-guard.ts:24`'tedir; tetikleyici bunu kırar, çözüm aşağıda "K23C.2 — test temizliği"; C2 testleri `tests/append-only-truncate.test.ts`'tedir; gerçek restore tatbikatı `3277ad5` üzerinde PASS: A aşamasında üç `TRUNCATE` reddi, B aşamasında check 1678 ve e2e 57 geçti (`backups/20261221T224758Z/drill-report.txt`, `var/reports/23c/drill-restore.log`; ikisi de git dışı)

`docs/ROADMAP.md` Dilim 23C bölümünde başka `G…`/`K…` kimliği yoktur.

## Ürün sahibi kararları (yeniden sorulmaz)

1. Bozuk `run.json`'da `stale_backup` 26 saat beklenmeden açılır.
2. Yedek beklemez, uyarı koşulu bekler: ops bozuklukta yedeği hemen alır; koşul, bozukluktan sonra başarılı yedek VAR ve 2 saat DOLDU olana kadar açık kalır. ops ile izleme arasında yeni bağ ve `health.json`'a bağımlılık kurulmaz. Bedeli: nabız en az 2 saat kesilir.
3. XML'in 413 reddi intake'te loglanır (AC23C.7); ayrıştırıcının 413'ü yükleme yolundan ulaşılamaz.
4. 15 dosya ve 35 satır sınırının aşılması kabul edildi.
5. PRODUCT §6 başlığı `## 6. Kapsam Dışı (v3.0.0)` olur.
6. #148, #149, #150, #152, #153, #154, #155, #156 ve #158 (`/healthz` `offsite`, C8'de bulundu) v3 sonrasına kalır; ADR-0019 ile ADR-0017 §6 listesine eklenir. #151 Dilim 24'te, #140 Dilim 24 öncesinde sorulur.
7. #152 (`tests/log-privacy.test.ts` port yarışı, `EADDRINUSE`) bir kapıda yinelenirse koşu tekrarlanmaz: dur ve sor.
8. 80/443 sorusu canlı kontrolden önce ürün sahibine sorulur.
9. Migration `spendgate_dev`'e yalnız `/slice-finish` 4a'da, inceleme bittikten sonra uygulanır.
10. Migration commit'lenmeden önce kopyada denenir ve incelenir. Commit'ten sonra bulgu çıkarsa DUR ve ürün sahibine sor; izlenen `drizzle/` dosyalarının hook kilidi (`guard-paths.sh`, `guard-bash.mjs`) aşılmaz.
11. Üretim yığınına dokunulmaz: `spendgate` compose projesinde docker/compose komutu yok, 3200'e istek yok, durdurma yok. `.env` okunmaz, şifre yazılmaz. Üretim yükseltmesi yalnız merge sonrası ve ürün sahibinin açık komutuyla.
12. Kapsam yalnız AC23C.1–7'dir; 23D ve arayüz girmez. Kilitli dosya değişikliği yama olarak hazırlanır, ürün sahibi uygular.

## Keşif bulguları

### K23C.1 — vekil güveni (#108)

- `docker-compose.yml:78` `TRUST_PROXY: ${SPENDGATE_TRUST_PROXY:-false}`; `:187` `SPENDGATE_TLS_HOST` yalnız `proxy`'ye gider, API görmez. `src/server/env.ts:76` şema, `:164` `trustProxy`.
- Ölçüm: stdin'den verilen temsilî bir compose dosyası, `docker compose -p k23c1-probe --env-file /dev/null -f - config` (daemon, proje dosyası ve `.env` kullanılmadı).

| Ortam | `${TLSH:+true}` | `${TP:-${TLSH:+true}}` |
|---|---|---|
| boş | boş | boş |
| `TLSH=h.local` | `true` | `true` |
| `TLSH=h.local`, `TP=false` | `true` | `false` |
| `COMPOSE_PROFILES=tls` | boş | boş |

- Sonuç: etkin profil enterpolasyonda görünmez; türetme ancak ana makine adından olur. İkinci biçim açık `false`'ta deliği bırakır. Birincisi operatörün açık `false`'unu sessizce ezer ve `tls` profili açık değilken de vekile güvenir. Bu yüzden açılışta red seçildi.
- TLS'siz kurulum ve smoke değeri boş alır. `--livecheck --tls` ikisini de verir (`scripts/smoke-livecheck.mjs`, `tlsEnv`).

### K23C.2 — test temizliği (#99)

- Bugünkü tetikleyiciler yalnız `BEFORE UPDATE OR DELETE … FOR EACH ROW`: `drizzle/0001_documents_and_audit.sql:64`, `drizzle/0003_budget_ledger.sql:75`, `drizzle/0026_admin_events.sql:18`. İşlev `reject_append_only_mutation()` (`0001:59`) `TG_TABLE_NAME` ve `TG_OP` kullanır; `TRUNCATE` için de aynen kullanılabilir.
- Tek `TRUNCATE` `tests/db-guard.ts:24`'tedir (`truncateTestTables`, `CASCADE`). Çağıranlar: `tests/harness.ts:119`, `tests/admin-support.ts:86`, `tests/auth.test.ts:26`, `tests/seed-demo.test.ts:21`, `tests/seed-demo-set.test.ts:29`, `tests/seed-production.test.ts:17`, `tests/log-privacy.test.ts:52`, `tests/load-xml.test.ts:44`, `tests/db-isolation.test.ts:34,49`, `e2e/global-setup.ts:19`, `e2e/first-run.spec.ts:39`, `e2e/seed.spec.ts:15`, `e2e/support/db.ts:20` (API açıkken de çağrılabilir).
- PostgreSQL 18 belgesi (`sql-truncate`): `BEFORE TRUNCATE` tetikleyicileri, CASCADE ile eklenen tablolarınkiler dahil, hiçbir silme olmadan önce çalışır. Boş tablo ve CASCADE davranışı `0 diff` altında denenmedi; C2'nin kırmızı testleri kanıtlar.
- `session_replication_role`'u yalnız superuser ya da `SET` yetkisi olan değiştirebilir (`runtime-config-client`). Ölçüm, salt okunur oturumla: yerel `spendgate_test` kullanıcısında `rolsuper = t` (PostgreSQL 18.7). CI `postgres:18` imajının `POSTGRES_USER`'ını kullanır (`.github/workflows/ci.yml:17-24`).
- Restore tatbikatı B aşamasında geri yüklenen `spendgate_restore_drill_test` üzerinde `npm run check` ve `npm run test:e2e` koşar (`scripts/restore-drill.sh:270-272`); aynı yardımcıdan geçer. `expect_rejected` listesi `:255-264`'tedir.

### İndeks (#92)

- `src/db/schema-budget.ts:90-109`. Ölçülen indeksler: `approval_tokens_pkey`, `approval_tokens_token_hash_unique` ve `CREATE UNIQUE INDEX approval_tokens_usable_role_idx ON public.approval_tokens USING btree (reservation_id, approver_role) WHERE (consumed_at IS NULL)`. `reservation_id` üzerinde düz indeks yok.
- Migration sayısını ya da son etiketi sabit yazan test bulunmadı. `tests/schema-evolution-signature.test.ts:13` yalnız yerel kesme noktasıdır.
- `--custom` ile üretim örneği: `docs/discovery/slice-15.md:60-62` (N13).

### `run.json` (#132, #125)

- `src/db/ops-run.ts:110-113` `readState`: her okuma hatasını yutar, boş dosyayı "hiç koşmadı" sayar, geçersiz JSON'da fırlatır. `null` içerikte `prev.lastSuccessAt` düşer.
- `:275` yapılandırma hatası yolundaki `readState` korumasızdır; reddederse süreç çıkar (ADR-0015 §3 E3'e aykırı). `:287` tur hatasını `ops.tour` olarak loglar.
- `runOnce` kaydı koşudan önce yazar (`:166`), `lastSuccessAt`'i yeni kayda taşır (`:164`). `writeJson` atomiktir (`src/db/ops-local.ts:16-20`).
- `src/domain/backup-policy.ts:41-61` `isDue`: okunamayan `lastAttemptAt` `NaN` olur ve sonuç hep `false`'tur. Okunamayan `lastSuccessAt` telafi koşusunu kapatır.
- `src/server/monitor-state.ts:24-30, 99-107`: yalnız ENOENT "yok" sayılır; `null` içerik de "yok" sayılır; boş dosya ve geçersiz JSON fırlatır. `lastAttemptAt` hiç okunmaz; `startedAt` yalnız `running` iken okunur.
- `src/domain/monitor.ts:50-56` okunamayan girdiyi `unknown` yapar; `:71-72` ileri tarihli `runningSince`'i taze sayar. `trustedPast` ve `FUTURE_TOLERANCE_MS` (1 dk) `backup-policy.ts:15-20`'dedir.
- Üçüncü okuyucu `/healthz`'in `offsite` alanıdır (`src/server/ops.ts:59-72`). Yalnız `JSON.parse` kullanır: dosya yoksa, okunamıyorsa, JSON olarak ayrıştırılamıyorsa ya da `offsite` alanı tanınmıyorsa `unknown`, `config_error`'da `invalid` der. Geçerli JSON olup başka yönden bozuk kayıtta son yazılan değeri gösterebilir (PRODUCT X3 sınırı). Bu dilimde değişmez; #158 v3 sonrasına kalır.
- Aralıklar: ops turu 60 sn (`ops-run.ts:38`); izleme varsayılan 5 dk, en çok 1 saat (`src/server/env-ops.ts`, `MONITOR_INTERVAL_MS`).
- Eski dosya biçimleri: `tests/monitor-inputs.test.ts:37-39` ve `tests/healthz.test.ts:136` `lastAttemptAt` yazmaz. `tests/monitor-inputs.test.ts:104` `cert.json`'ı bozar, `run.json`'ı değil; "öbür girdilerde kural aynı" kanıtı olarak kalır.

### Yedek kabı (#130)

- İki yol da yalnız ad listesine bakar: `scripts/restore-offsite.sh:84-87`, `src/db/offsite.ts:99-106`.
- Ölçüm, bellekte üretilen `db.dump` adlı girdiler, `LC_ALL=C tar -tvf -`, bsdtar 3.5.3: düz dosya `-`, sembolik bağ `l`, sabit bağ `h`, dizin `d`, fifo `p`. Addaki satır sonu `\n` olarak kaçışlı basılır, tek satır kalır.
- GNU tar yerelde yoktur, ölçülmedi: CI'ın `check` işi (iki yol) ve smoke'un `ops` konteyneri (gerçek kap) kanıtlar.

### XML reddi (#73)

- Sebep `src/server/einvoice/extract.ts:18`'de vardır, `src/server/documents.ts:106-109`'da kaybolur.
- `src/server/upload-intake.ts:28` XML adayı olmayan dosyayı 415 ile, `:29` 5 MiB'ı aşanı 413 ile ayrıştırıcıdan önce reddeder; sınır aynı `MAX_EINVOICE_XML_BYTES`'tır (`src/contracts/documents.ts:183-189`). Bu yüzden ayrıştırıcının `TOO_LARGE` ve `NOT_XML` sebepleri yükleme yolundan ulaşılamaz.
- 10 MiB üstü dosya tür okunmadan reddedilir (`upload-intake.ts:22`, `documents.ts` `uploadLimit`).

### Satır bütçesi

`src/db/ops-run.ts` 296, `tests/offsite.test.ts` 346, `tests/env.test.ts` 321, `tests/monitor-shell.test.ts` 299. Üç test dosyası büyümez; yeni testler yeni dosyalara gider. `tests/restore-offsite.test.ts` 230.

## Onaylı plan

Her commit tam kapıdan geçer. Testler uygulamadan önce kırmızı yazılır. Yeni API öneki ve arayüz değişikliği yoktur.

### C0 — bu dosya

### C1 — ön bölme

`src/db/ops-run.ts`'teki yapılandırma (şema, `parseConfig`) `src/db/ops-config.ts`'e taşınır. Davranış değişmez.

### C2 — AC23C.1 + AC23C.2, tek commit

- `0030`: `approval_tokens(reservation_id)` üzerinde düz btree `approval_tokens_reservation_idx` (`schema-budget.ts` + `npm run db:generate`).
- `0031` (`--custom`): `ledger_entries`, `audit_events`, `admin_events` için `BEFORE TRUNCATE … FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_mutation()`.
- `truncateTestTables` tek işlemde: `current_database()` `_test` denetimi → `SET LOCAL session_replication_role = replica` → `TRUNCATE … CASCADE`. Katalog değişmez, ek kilit alınmaz, hata olursa ayar işlemle geri döner. Yalnız test kodundadır; `src/` ve `drizzle/` içine tetikleyiciyi kapatan yol girmez. Çağıranlar değişmez.
- `restore-drill.sh` A aşamasına üç tablo için `TRUNCATE` reddi eklenir.
- **C2 kararı (dış eleştirmen, 2026-12-22):** `src/db/backup-snapshot.ts` `REQUIRED_TOC` üç yeni tetikleyiciyi de koşulsuz ister (Dilim 19'daki `admin_events` deseni).
  - Tetikleyici adları `<tablo>_no_truncate`'tir. `checkToc` dökümün listesinde `includes` ile arar; `<tablo>_append_only…` ile başlayan bir ad, eksik satır düzeyi tetikleyiciyi gizlerdi.
  - Yan etki: yeni kodla `npm run backup`, 0031 uygulanmamış veritabanında `dump is missing` ile reddeder. Yükseltme öncesi yedek `pg_dump` ile ya da eski kodla alınır (C8'de RUNBOOK ve ADR-0019'a girer).
- **Sıra:** üret → kopyada prova ve inceleme → C2 commit → temiz ağaçta restore tatbikatı → DUR.
  - Prova: `pg_dump --format=custom --file=backups/rehearsal-<UTC>.dump spendgate_dev` → `spendgate_dev_copy` → migrate → son migration kaydının raporu → kopya silinir. `spendgate_dev`'e uygulanmaz.
  - Tatbikat: `npm run drill:restore`; 5175 kapalı, ağaç temiz, aynı anda başka check, e2e ya da canlı kontrol yok.

■ DUR ve SOR: C2

### C3 — AC23C.4

`runningSince` de `trustedPast`'ten geçer.

### C4 — AC23C.3

Şema ve ayrıştırma `src/contracts/ops-run-state.ts`'te (Zod), saf karar (`corruptAt` açık mı, çekilir mi, silinir mi) `src/domain/run-state.ts`'te, ops'un okuma ve yazması `src/db/ops-state.ts`'tedir. Ops ve izleme aynı tanımı kullanır.

| `run.json` | ops | izleme |
|---|---|---|
| Dosya yok | hiç koşmadı, hemen koşar (bugünkü) | başlangıçtan sayar (bugünkü) |
| Geçersiz JSON, boş, `null`, nesne değil, bilinmeyen `status`, dolu ama tarihe çevrilemeyen `lastAttemptAt` / `lastSuccessAt` / `startedAt` / `corruptAt`; boş metin de bozuktur | `ops.state_corrupt` (yalnız `reason`, içerik yok), `corruptAt` yazar, hemen koşar | `stale_backup` hemen açılır |
| Okuma hatası (EACCES, EIO) | bozuk sayar; yoksa yedek ya durur ya sessizce sıfırlanır | `unknown`: API'nin kendi izin sorunu olabilir, ops'un bozukluğunu kanıtlamaz |

Sağlam sayılanlar:
- Olmayan ya da null tarih alanı null'dır.
- Tanınmayan ek alan yok sayılır.
- İleri tarihli geçerli tarih bozuk değildir.
- Tarih, bugünkü gibi `Date` ile ayrıştırılabilen metindir; katı ISO istenmez.
- `startedAt`'siz `running` kaydı geçerlidir ama koşulu ertelemez.

Metin olmayan tarih değeri (ör. sayı) bozuk sayılır (dış eleştirmen eki, 2026-12-22).

`corruptAt` kuralları:
- (a) ops her turda 1 dakikadan fazla ileri tarihli `corruptAt`'i `now`'a çeker. İzleme ileri tarihli değeri açık sayar.
- (b) Bozuklukta `lastSuccessAt` null yapılır. "Sonra başarılı yedek var" denetimi `lastSuccessAt !== null`'dır; saat karşılaştırması yapılmaz. Koşular `corruptAt`'i taşır.
- (c) Aynı ops turu, başarılı yedek varsa ve 2 saat dolduysa `corruptAt`'i o turda siler; sonraki koşu beklenmez. (a) önce, (c) sonra işler. Yalnız bu alan değişir, kaydın öbür alanları (`offsite`, `versionId` …) korunur.

Davranış:
- `run.json` bozukken izleme turu hatalı sayılmaz. Koşul açık olduğu için nabız atılmaz ve `health.json` `beat:false` yazar. `running` ertelemesi bu koşula uygulanmaz. `cert.json`, ölü mektup ve başlangıç kaydında X16'nın `unknown` kuralı aynen kalır.
- **ops nabzı (dış eleştirmen eki, 2026-12-22):** kaydı `corruptAt` taşıyan koşu başarılı olsa da ops nabız atmaz. Yoksa `opsHeartbeat`, izlemenin 15 dakikadan yeni ama bozukluktan önceki `beat:true` kaydına bakıp Karar 2'nin 2 saatlik kesintisini delerdi. ops bunu kendi kaydından bilir; izlemeyle yeni bağ kurulmaz. `corruptAt` silindikten sonraki koşu nabız atar.
- **Döngü sınırı:** süreç, bozukluk yüzünden başlattığı son koşunun zamanını bellekte tutar. 1 saat (`RETRY_AFTER_MS`) dolmadan yine bozuk okursa koşmaz, dosyaya yazmaz, yeniden loglamaz. `runOnce`, turun okuduğu durumu parametre alır, dosyayı ikinci kez okumaz. Gerekçe: her koşu kovaya 30 gün silinemeyen bir sürüm yükler.
- **`run.json` hiç yazılamıyorsa** yedek ve yükleme başlamaz (kayıt koşudan önce yazılır). Her turda `ops.tour` loglanır, süreç yaşar. İzleme bozuk dosyada hemen, dosya yoksa ya da eski kayıt sağlamsa 26 saatte uyarır.
- **Yapılandırma hatasında** okuma ve yazma korunur: süreç çıkmaz, `config_error` + `corruptAt` yazılır, koşul başarılı yedeğe kadar açık kalır.
- **Yarış:** ops en geç 60 sn'de onardığı için izleme bozuk dosyayı çoğunlukla göremez. 2 saatlik pencerede en az bir izleme turu vardır. Bastırma kaydı yalnız gönderim başarılı olunca yazılır; toplamda tek e-posta gider.
- **Kalan sınır (X16'ya yazılır):** API ya da uyarı SMTP'si, bozukluğu izleyen 2 saatin tamamında kapalıysa ve yedek başarılıysa e-posta gitmez. Nabız kesildiği için Healthchecks ayrıca DOWN bildirir; "tek uyarı" izlemenin e-postasıdır.

**Kabul edilen sınırlar (ürün sahibi, C4 onayı, 2026-12-22; kod değişmez):**
1. `run.json` koşu sürerken bozulursa koşu sonundaki yazma onu bellekteki doğru kayıtla düzeltir. Arada izleme turu olmazsa uyarı gitmez. Veri kaybı yoktur.
2. Yapılandırma hatası sürerken ops turu koşmaz, bu yüzden ileri tarihli `corruptAt` çekilmez. Hata düzelip ops yeniden başlayınca ilk tur düzeltir.
3. Bozuk ve yazılamayan `run.json`'da `ops.state_corrupt` ile `ops.tour` her turda loglanır.

**Kabul edilen sınır (ürün sahibi, `/slice-finish` incelemesi L6, 2026-12-22; değişiklik yok):** kabukta `SPENDGATE_TLS_HOST` export edilmişse `npm run test:e2e` ve `npm run drill:restore` API'yi açamaz ve sesli düşer (`playwright.config.ts`, `scripts/restore-drill.sh` adı sabitlemez).

■ DUR ve SOR: C4 (onaylandı)

### C5 — AC23C.5

İki yol da `tar -x`'ten önce `LC_ALL=C tar -tvf` çıktısında tam beş satır ve her satırda ilk karakter `-` ister. Ad denetimi kalır. Bash 3.2 ve UTF-8 yerel ayarı korunur.

### C6 — AC23C.6

- Compose `api`'ye `SPENDGATE_TLS_HOST` geçirir. `loadEnv`, değer doluyken `TRUST_PROXY` `true` değilse açılmaz: `SPENDGATE_TLS_HOST is set: SPENDGATE_TRUST_PROXY=true is required in .env (the API reads it as TRUST_PROXY)`.
- Bu, mevcut bir kurulumun açılışını durdurabilir. RUNBOOK'a yükseltme öncesi denetim girer: `.env`'de `SPENDGATE_TLS_HOST` doluysa `SPENDGATE_TRUST_PROXY=true` olmalı; TLS'i bırakan kurulum `SPENDGATE_TLS_HOST`'u boşaltmalı.

### C7 — AC23C.7

`warn` `einvoice.rejected` {`requestId`, `status`, `reason`}: ayrıştırıcının 415 sebepleri ve intake'teki XML 413'ü (`TOO_LARGE`). Dosya adı, içerik ve ham XML değeri yazılmaz; satır üretilmez. PDF/PNG/JPEG redleri ve `NOT_XML` loglanmaz.

### C8 — belgeler

**C8 commit'inden önce DUR:** ADR-0019 metni ve `var/patches/slice-23c-roadmap.patch` (git dışı) gösterilir. Dış eleştirmen yamayı temiz kopyada dener, ürün sahibi uygular.

- PRODUCT: L1, F1, H2, X6 (yedeğin aradığı `TRUNCATE` tetikleyicileri), X12, X14, X15, X16 ve §6 başlığı. F1 sınırı açık yazar: 10 MiB üstü dosya türü okunmadan reddedilir ve sebebi loglanmaz.
- RUNBOOK: C6 denetimi, `stale_backup` satırına bozuk `run.json` (`ops.state_corrupt`, 2 saat), girdi `unknown` metni; "Yükseltme notu"na şu cümle: "Yükseltme öncesi yedek `pg_dump` ile ya da eski kodla alınır."
- ADR-0019:
  1. `corruptAt`, 2 saat kuralı ve 1 saatlik döngü sınırı (ADR-0015 §3, §5).
  2. Yedek kabında yalnız düz dosya girdisi; "bilinen sınır (#130)" kapanır (ADR-0015 §4).
  3. Açılışta red (ADR-0014 §4'e mekanizma ekler, IP kuralı değişmez).
  4. XML 413'ünün intake'te loglanması; AC23C.7 metni için ROADMAP yaması.
  5. Karar 6'daki dokuz issue ADR-0017 §6 listesine girer (40 → 49).
  6. Yedek, üç `TRUNCATE` tetikleyicisi olmayan dökümü reddeder; 0031 uygulanmamış veritabanının yedeği `pg_dump` ile ya da eski kodla alınır (ADR-0007 §9).
- C4'te kabul edilen sınırlar: 1 ve 2 PRODUCT X16'ya ve ADR-0019'a, 3 RUNBOOK'a yazılır.
- ADR-0007, ADR-0014, ADR-0015 ve ADR-0017'ye yalnız `Durum:` satırı eklenir.
- `.claude/rules/db-api.md` yalnız-ekleme satırı üç tabloyu ve `TRUNCATE`'i sayar. `src/db/backup-snapshot.ts` yorumunda ve `tests/append-only-truncate.test.ts` başlığında ADR-0007 atfı §9 olur; davranış değişmez.

## AC başına kırmızı testler

- **AC23C.1** `tests/append-only-truncate.test.ts`: üç tabloda red ve satırlar kalır; boş tabloda red; `documents`/`users` CASCADE'i ile red; temizlikten sonra tetikleyici hâlâ etkin ve reddeder; temizlik yarıda düşünce de; `_test` olmayan veritabanında çözüm çalışmaz; üç tetikleyiciden biri düşürülmüş geçici `_test` veritabanında `takeBackup` `dump is missing` ile reddeder.
- **AC23C.2** aynı dosya: migration uygulanmış şemanın `pg_indexes`'inde düz btree var; `approval_tokens_usable_role_idx` tanımı yukarıdaki ölçümle birebir aynı.
- **AC23C.3** `tests/ops-state-corrupt.test.ts`:
  - geçersiz JSON, `null` ve okunamayan `lastAttemptAt` ayrı ayrı; boş dosya; okunamayan `lastSuccessAt`; dosya yok ≠ bozuk;
  - yapılandırma hatasıyla birlikte süreç yaşar; log dosya içeriği taşımaz;
  - bugünkü kodun yazdığı `running`, `ok`, `failed`, `config_error` kayıtlarının tam biçimi ve `corruptAt`'siz, `lastAttemptAt`'siz eski dosya geçerli: `ops.state_corrupt` yok, `corruptAt` yazılmaz;
  - her turda bozuk okunan dosyada bir saat içinde tek koşu, 1 saat dolunca ikincisi;
  - `run.json` yazılamıyorsa koşu ve yükleme yok, süreç yaşar;
  - başarı + 2 saatten sonraki ilk tur `corruptAt`'i siler, öbür alanlar kalır; ardından saat geri alınınca koşul yeniden açılmaz;
  - metin olmayan tarih değeri (sayı) bozuktur;
  - `health.json` taze ve `beat:true` iken onarım koşusu nabız atmaz; `corruptAt` silindikten sonraki koşu atar.
- **AC23C.3** `tests/monitor-corrupt-run.test.ts`: ops izlemeden önce onarırsa uyarı yine gider; izleme önce görürse hemen açılır; ikinci e-posta gitmez; ilk turda SMTP düşükse sonraki turda gider; yapılandırma hatasında başarılı yedeğe kadar açık; başarı var ama 2 saat dolmadıysa açık; ileri tarihli `corruptAt` sonsuza kadar açık tutmaz ve koşul yeniden açılmaz; EACCES → `unknown`.
- **AC23C.4** `tests/monitor.test.ts`: tam 60 sn ileri güvenilir, 60 sn + 1 ms güvenilmez.
- **AC23C.5** `tests/backup-container.test.ts` (`decryptBackup`) ve `tests/restore-offsite.test.ts` (betik): her yolda sembolik bağ, sabit bağ, fazla girdi, `../`; hedefte dosya kalmaz.
- **AC23C.6** `tests/tls-config.test.ts`: host var + `false`/boş → red ve mesajda `SPENDGATE_TLS_HOST` ile `SPENDGATE_TRUST_PROXY=true`; host var + `true` ve host yok → açılır; compose adı `api`'ye geçirir.
- **AC23C.7** `tests/einvoice-reject-log.test.ts`: `DOCTYPE`, `TOO_MANY_NODES`, 413 `TOO_LARGE`; yanıtın `X-Request-Id`'siyle aynı kimlik; dosya adı ve içerik yok; satır yok.

Bozulacak mevcut test: `tests/monitor.test.ts` `backup:` nesneleri (yeni zorunlu alan). `tests/env-example.test.ts` ve `tests/compose.test.ts` yeni ad yüzünden güncelleme isteyebilir.

## Dosyalar (`*` yeni)

- Kaynak (15): `src/contracts/ops-run-state.ts*`; `src/db/`: `backup-snapshot.ts`, `ops-run.ts`, `ops-config.ts*`, `ops-state.ts*`, `offsite.ts`, `schema-budget.ts`; `src/domain/`: `run-state.ts*`, `monitor.ts`; `src/server/`: `monitor-state.ts`, `env.ts`, `documents.ts`, `upload-intake.ts`, `einvoice/extract.ts`, `einvoice/safe-parse.ts` (son ikisi yalnız tip).
- Migration: `0030*`, `0031*` ve üretilen meta.
- Betik ve yapılandırma (4): `scripts/restore-drill.sh`, `scripts/restore-offsite.sh`, `docker-compose.yml`, `.env.example`.
- Test (10): `db-guard.ts`, `tar-fixture.ts*` (bağ girdili tar'ı iki işletim sisteminde aynı üretir), `append-only-truncate.test.ts*`, `ops-state-corrupt.test.ts*`, `monitor-corrupt-run.test.ts*`, `backup-container.test.ts*`, `einvoice-reject-log.test.ts*`, `monitor.test.ts`, `restore-offsite.test.ts`, `tls-config.test.ts`; gerekirse `env-example.test.ts` ve `compose.test.ts`.
- Belge (10): `docs/PRODUCT.md`, `docs/RUNBOOK.md`, `docs/ROADMAP.md` (yama), bu dosya, ADR-0019*, ADR-0007/0014/0015/0017 `Durum:` satırları, `.claude/rules/db-api.md`.

## Bitiş ve canlı kontrol

1. Son kapılar ardışık koşar: `npm run check`, `npm run test:e2e` (5175 kapalı), `npm run smoke`.
2. `/slice-finish` 4a: yedek ve prova, sonra `spendgate_dev`'e uygulama, `npm run db:check`.
3. Önce 80/443 ürün sahibine sorulur. Sonra `npm run smoke -- --livecheck up --tls --ops --port <boş N, 3200 değil>`; bitince `npm run smoke -- --livecheck down`.
   - **AC23C.3:** yalnız `spendgate-livecheck` projesinin `run.json`'ı bozulur. Beklenen: `ops.state_corrupt`, yeni yedek, `SpendGate alert [livecheck]: stale_backup` konulu tek e-posta. Koşulun kapanması 2 saatten uzun sürer.
   - **AC23C.6:** `--tls` yığını açılır.
   - **AC23C.7:** `tests/fixtures/einvoice/reject/doctype.xml` yüklenir. `npm run smoke -- --livecheck logs --tls` çıktısında `einvoice.rejected`, `reason:"DOCTYPE"` ve yanıtın `X-Request-Id`'siyle aynı `requestId` görülür.
4. Push ve PR yalnız canlı kontrol onayından sonra.

## Durum

- C0: `a84c804`. C1: `5affe88`. C2: `3277ad5`; migration'lar kopyada denendi, SQL dış eleştirmence onaylandı, restore tatbikatı PASS (K23C.2).
- C3: `701407e`.
- C4: `ef530e0`, onaylandı. Dosya listesine iki küçük ek: `src/domain/backup-policy.ts` (`RETRY_AFTER_MS` dışa açıldı) ve `src/server/monitor.ts` (`readBackup`'a `now` geçer).
- C5: `850a251`. Kırmızı kanıt: eski betik, iç `SHA256SUMS`'ı tutan sembolik ve sabit bağlı kabı `PASS` ile açıyordu; fazla girdi ve `../` iki yolda da ad denetimiyle zaten reddediliyordu.
- C6: `b5d6931`. Hata metni, öbür açılış redleri gibi `invalid environment: ` önekiyle başlar.
- C7: `971be76`. Üstünde e2e 57 geçti (kayıtlı 1 atlama) ve `smoke: OK` (`var/reports/23c/e2e-c7.log`, `smoke-c7.log`; git dışı). C5, C6 ve C7 dış eleştirmence onaylandı.
- C8: bu satırı ekleyen commit; yalnız belge, kural dosyası ve iki ADR atfı. Yama: `var/patches/slice-23c-roadmap.patch` (AC23C.7), ürün sahibi uygular.
- Kalan: "Bitiş ve canlı kontrol" bölümündeki dört adım.
