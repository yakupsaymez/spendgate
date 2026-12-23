# Dilim 24 — Keşif, Ön Koşul Kanıtı ve Onaylı Plan

Dal: `slice/24-v3-seal`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2026-12-22'de `main` (`f520ec0`) üzerinde, `0 diff` iken yapıldı. Plan r2, on bağlayıcı düzeltmeyle ürün sahibince onaylandı. Bu dosya planın geçerli tek hâlidir: r1, r2, deney sonuçları ve düzeltmeler burada birleşti. AC metinleri `docs/ROADMAP.md` "Dilim 24" bölümündedir; satır numaraları `f520ec0` içindir.

## Bağlam

Mühürden önce üç şey gerçek koşuyla kanıtlanır: v2.0.0 yedeği v3'e kayıpsız yükselir, eski imaj yeni şemada açılmaz, geri dönüş çalışır. RUNBOOK'a kurulum, yükseltme ve geri dönüş yazılır; komutlarını tatbikat koşar. Şema, `src/` davranışı ve arayüz değişmez.

## Yasaklar (bütün dilim boyunca)

- Üretim yığınına dokunulmaz: compose projesi `spendgate`, konteynerleri ve hacimleri, 3200/5433/8125 portları, `spendgate:2.0.0` ve `spendgate-ops:2.0.0` etiketleri, `var/compose`, `backups/ops`.
- Gerçek `.env` hiçbir yoldan okunmaz. `spendgate_dev`'e bağlanılmaz.
- Docker yalnız korumalı betikten çağrılır; elle `docker` ya da `docker compose` komutu yazılmaz. Bu dilimde otomatik onay kipi kullanılmaz.
- Arşivin aslında koşulmaz, kopyasında koşulur. Token hiçbir rapora ya da loga yazılmaz.
- v2 kodu değiştirilmez. Canlı kontrol onayından önce push yok.

## Ön koşullar

- **G24.1** KARŞILANDI: ürün sahibi 2026-12-22'de denetledi; ajan arşivi salt okunur yeniden denetledi: yedek 7/7 OK, imaj `197daf0c…` OK, `RepoTags` `spendgate:2.0.0`. Yol ve iki özet RUNBOOK'un "v2.0.0 arşivi (G24.1)" bölümündedir; 2026-12-23'te arşivle yeniden karşılaştırıldı: `SHA256SUMS` `1c171935…`, imaj `197daf0c…`, yedek 7/7.
- ROADMAP bölümünde `K…` kimliği yok.

## Keşif

**Arşiv ve v2 imajı**
1. Yedek, v2 tatbikatının fixture'ıdır (`spendgate_drill_src_test`), üretim verisi değildir: 6 belge, 4 zarf (net 0, 0, 0, 250000), 3 defter, 14 audit, 6 dosya, 4 gönderilmemiş outbox satırı, 18 migration.
2. 4 outbox gövdesi ham `/approve/<token>` linki taşır. 4 token'ın ikisi kullanılmıştır, ikisinin süresi dolmuştur (2020-01-04 ve 2026-12-11). `RESERVED` belgenin token'ı 2026-12-11 02:49 +03'te doldu.
3. İmaj adı arşivde iki yerdedir: `manifest.json` (`RepoTags`) ve `index.json` (`io.containerd.image.name`, `ref.name`).
4. v2 imajının config'i `com.docker.compose.project=spendgate` etiketini taşır; betik ezmezse konteyner üretimin parçası görünür.

**Kod**
5. v2'nin 18 migration dosyası bugün bayt bayt aynıdır. `cb167d7` ve `f520ec0`'da 32 migration vardır; `drizzle/`, `Dockerfile`, `docker-compose.yml`, `package-lock.json`, `src/db/` ve `scripts/` ikisinde aynıdır.
6. Migration kapısı `unknown in database` satırını kayıt başına bir `created_at=` ile basar (`src/domain/migration-gate.ts:73`). 32 − 18 = 14 kayıt beklenir.
7. `collectManifestIn` (`src/db/backup-manifest.ts:27`) `file_purged_at` ister, v2 şemasında düşer. `compareManifests` (`src/domain/backup-manifest.ts:26`) bütün tabloları karşılaştırır, yükseltmeden sonra kullanılamaz.
8. `npm ci`, `prepare` ile `core.hooksPath` yazar. Worktree'de bu gerçek deponun ayarıdır; bu yüzden **klon** kullanılır.
9. `WORKER_ENABLED` iki sürümün compose dosyasında da `"true"` sabittir. v2'nin compose dosyasında `ops` ve `proxy` yoktur, `mailpit` `latest`'tir.
10. v2 `tests/migration-gate.test.ts` 3298'de sunucu açar, 3299'u `APP_ORIGIN` olarak kullanır.
11. `restore-drill.sh --from` yedeğin içine rapor ve `SHA256SUMS` satırı yazar (`:138-157`).

**Üretim ve hedefler**
12. Üretim `cb167d7`'dedir (`cb167d725f2248bbd824bd0344a80e90702861b1`, 23C, 32 migration). 0027 ve 0029 yalnız eski `ops` yedeklerinin migration'ıdır.
13. Depo klasörünün HEAD'i üretimin commit'i değildir ve imaj hangi commit'ten geldiğini taşımaz. Çalışan commit `var/compose/commit.txt`'e yazılacaktır.
14. Argümansız `npm run backup` ve `db:check` `spendgate_dev`'e gider (`scripts/backup.sh:19`, `src/db/client.ts:5`).
15. `postgres.js` parolayı `PGPASSWORD`'den okur. `db:check` ve `backup-manifest.ts` `.env` okumaz; `backup.sh` ve `restore-drill.sh` yalnız `PGPASSWORD` boşsa okur (`scripts/pg-env.sh`).
16. `backup.sh` klasör yolunu stdout'a basar, öbür çıktılar stderr'dedir; çıkış 3 `INCOMPLETE`'tir.
17. `secret-scan`'in docker'lı biçimi üretim dahil her konteyneri okur; tatbikat yalnız `--no-docker` koşar.
18. Bölünmesi gereken 300+ satırlık kaynak dosya yok.

## Deney sonuçları (ürün sahibi koştu, 2026-12-22; ikisi de geçti)

**Deney 1: imaj, üretim etiketi değişmeden yüklenir ve arşivdekiyle aynıdır.** Arşiv geçici klasöre açıldı, ad `manifest.json` ve `index.json`'da `spendgate-seal:v2.0.0` yapıldı, yeniden paketlenip yüklendi.
- Arşiv özeti OK. Depo containerd (`overlayfs`, `io.containerd.snapshotter.v1`).
- Yüklenen: `spendgate-seal:v2.0.0`, kimlik `sha256:803b32248fe82c5974f0a3cbf28b612e6713611f2e2d958483b5ac9b7366f6aa`.
- Config özeti arşivde ve yüklenende aynı: `391eaf76df5e76ea89955ba1076071f69581cfb1439fc9c348bca7b4b287e869`.
- Konteyner etiketi `spendgate-seal/v2`. Üretim etiketleri ve konteynerleri AYNI.
- **Sonuç:** betik kimliği değil config özetini karşılaştırır; bu, depo türünden bağımsızdır.

**Deney 2: iki ağlı postgres, dışarı çıkamayan v2, v2 `check` bugün.**
- Makineden PostgreSQL 18.7. v2 konteynerinden `pg:5432` açık, dış ağ kapalı.
- Klon commit'i `565100de994d482b7b6dc5a829a92581dea1aa93`, `.env` yok, node v26.13.1.
- v2 `check` çıkış 0: 57 dosya geçti, 1 atlandı; 464 test geçti, 1 atlandı; `test:replay` 34/34. Üretim konteynerleri AYNI, temizlendi.
- **Sonuç:** `v2-check` aşaması bu sayılarla karşılaştırılır; fark varsa durulur.

Deney imajı ve konteyneri silindi, artık yok. Üretim imajlarının referans kimlikleri:
- `spendgate:2.0.0` = `spendgate:pre-24` = `sha256:45cd416b0996df13f44f6ea61ef097c86682ddf318032c418813d2e2f8543d04`
- `spendgate-ops:2.0.0` = `spendgate-ops:pre-24` = `sha256:06b063dc5884aa0eeecbb86f07e7bb6b087cfa414375b21a068d0f2992e251bd`

Betik önce/sonra karşılaştırmasını kendisi ölçer; C7 raporu ayrıca bu değerlerle karşılaştırılır.

## Dikişler

1. `scripts/seal-drill.mjs` tek giriştir: `npm run seal:drill -- --archive ~/spendgate-arsiv --stage <v2|upgrade|data|gates|v2-check|runbook|all>`, ayrıca `--keep` ve `--stage down`. Docker'a yalnız `scripts/seal/guard.mjs` üzerinden gider.
2. Tatbikatın postgres konteyneri iki ağdadır: `spendgate-seal-int` (`--internal`; v2 konteynerinin tek ağı) ve `spendgate-seal-host` (makineye `127.0.0.1:15432`).
3. AC24.4 ve AC24.5'in kanıtı `docker run` ile alınır: `WORKER_ENABLED=false`, `SMTP_HOST=smtp.invalid`, port yok, repo bağlanmaz. RUNBOOK'un geri dönüş bölümü ayrıca compose ile koşar.
4. RUNBOOK komutları kopyalanmaz: betik işaretli `sh` bloklarını RUNBOOK'tan okur ve aynen koşar.

## Commit'ler

- **C0** bu dosya. **C1** ADR-0021, iki `Durum:` satırı, ROADMAP yaması (ürün sahibi uygular). `settings.json` yaması C2'den önce uygulanır.
- **C2** korumalar ve kırmızı testleri. **C3** `v2` ve `upgrade` aşamaları (AC24.1, AC24.4, AC24.5).
- **C4** `data`, `gates`, `v2-check` aşamaları ve ilk gerçek koşu (AC24.2, AC24.3, AC24.5).
- **C5** RUNBOOK, compose katmanları, `runbook` aşaması, kapsama ve davranış testleri (AC24.6).
- **C6** AC24.7 düzeltmeleri ve **3.0.0**: `package.json:3`, `package-lock.json:3,9`, `docker-compose.yml`'deki dört etiket, `tests/compose.test.ts:46`, PRODUCT başlığı, smoke/livecheck yorumları.
- **C7** mühürlenecek kodla `--stage all`; sonuçlar bu dosyaya.

**Akış (ürün sahibi onayladı, 2026-12-22; önceki durak listesinin yerine geçer)**
1. Duraklar üçtür: C2, C4 ve C6'dan sonra. Eleştirmen C2'deki korumaları repodan okur; "C2 onaylandı, devam" yazılmadan hiçbir aşama gerçek docker'la koşmaz. C3 ile C4 arasında ve C5'ten sonra durak yoktur.
2. `adversarial-reviewer` C6'dan hemen sonra bir kez, erken koşar; bulguları C7'den önce düzeltilir.
3. C7'nin `--stage all` koşusu `/slice-finish`'in canlı kontrol adımında (5. adım) ürün sahibinin eliyle bir kez yapılır. Aynı koşu hem C7'nin hem canlı kontrolün kanıtıdır.
4. Gerçek koşu 02:30–04:00 (+03) arasında başlatılmaz ve sürdürülmez: 03:00'te üretimin gece yedeği alınır.

**Oturum planı.** Tek dal, tek PR, iki oturum. C1'de bağlam %56 olduğu için devir C4 yerine C1'den sonra yapılır; C4'teki DUR aynen kalır.

**Merge sonrası sıra:** main'deki commit'e `v3.0.0` etiketi → 23C'nin ilk gece yedeği başarılı görülür → ürün sahibinin açık komutuyla üretim yükseltmesi (23D onunla gider).

**Yeniden koşma kuralı.** C7'den sonra `src/`, `scripts/`, `drizzle/`, `docker-compose*.yml`, `Dockerfile`, `Caddyfile`, `package*.json` ya da `docs/RUNBOOK.md` değişirse (`adversarial-reviewer` düzeltmesi dahil) `--stage all` baştan koşar. Rapor koştuğu commit'i yazar; `/slice-finish`'ten önce `git diff --name-only <rapor commit'i> HEAD` bu yollarda boş olmalıdır.

## Betik tasarımı

| Tür | Ad |
|---|---|
| Kök | `~/spendgate-tatbikat/` (işaret dosyası `.spendgate-seal`): `kaynak/` arşiv kopyası; `v2/`, `v3/`, `kurulum/` klonlar; `depo/`; `katman/`; `kanit/` |
| İmaj | `spendgate-seal:v2.0.0`, `spendgate-seal:cb167d7`, `spendgate-seal-ops:cb167d7`, `spendgate-seal:v3`, `spendgate-seal-ops:v3`, `spendgate-ops:probe` |
| Konteyner / ağ | `spendgate-seal-pg`, `spendgate-seal-v2`, `spendgate-seal-run`, `spendgate-seal-probe`, `spendgate-seal-int`, `spendgate-seal-host` |
| Compose projesi | `spendgate-seal` |
| Veritabanı | `spendgate_restore_drill`, `spendgate_seal_up`, `_approve`, `_expire`, `_gate_test`, `_v2_test`; compose yığınında `spendgate` |
| Kullanılan port (127.0.0.1) | 15432; compose: 13200, 15433, 18125, 19000, 10080, 10443 |
| Ayrıca boş olması gereken | 3100, 3298, 3299, 3300, 5174, 5175 |

**Korumalar**
- Sarmalayıcı yalnız tablodaki adları kabul eder. `spendgate`, `spendgate-ops`, `spendgate-smoke` ve `spendgate-livecheck` adlarında durur. `prune` ve serbest argüman yoktur; her `run` `--pull never` alır.
- Tek istisna salt okunurdur: `spendgate-{postgres,migrate,api,ops,mailpit,proxy}-1` için yalnız `container inspect`, yalnız koddaki sabit biçimle (`Id`, `State.StartedAt`, `RestartCount`). Ortam değişkenleri okunmaz.
- Başta ve sonda bu değerler ile dört üretim imajının kimliği karşılaştırılır; fark FAIL'dir. Olmayan ad "yok" diye kaydedilir ve sonda da yok olmalıdır.
- `com.docker.compose.project` ve `.service` etiketleri her `docker run`'da ezilir.
- Compose'dan önce `docker compose config --format json` okunur: proje, imaj, hacim ya da port tabloda değilse hiçbir şey kalkmaz.
- Arşiv kopyalanmadan önce ve en sonda 7/7 ile imaj özeti denetlenir. Özet tutmazsa `docker load` çağrılmaz.
- Alt süreçler sıfırdan kurulan ortamla başlar. `PGPASSWORD` koşu başına rastgeledir ve hep doludur. `DATABASE_URL`, `TEST_DATABASE_URL` ve `PG_BASE_URL` her zaman verilir.
- Çıktıda `/approve/<…>` maskelenir. Sonda 4 ham token `kanit/` içinde aranır; bulunursa FAIL, token basılmaz.
- İki sürümün kapıları sırayla koşar: ikisi de `spendgate_gate_test` ve `spendgate_migration_test`'i silip kurar.

**`.env` okuyucuları**

| Okuyucu | Ne engeller |
|---|---|
| `scripts/pg-env.sh:16-29` | `PGPASSWORD` hep dolu |
| `docker compose` | Yalnız `kurulum/` klonunda koşar; oradaki `.env`'i tatbikat üretir |
| RUNBOOK'taki `grep … .env` | Aynı yer tutucu dosya |
| Vite / Vitest | `v2/` ve `v3/` klonlarında `.env` yok |
| `scripts/secret-scan.mjs:202` | Klonda koşar |
| `scripts/smoke-livecheck.mjs:283` (`--ops`) | Tatbikat livecheck çağırmaz |

- `kurulum/.env`'in ilk satırı `# SPENDGATE-SEAL-YER-TUTUCU <koşu kimliği>`'dir ve bütün değerleri yer tutucudur. İşaret bu koşununkiyle birebir aynı değilse durur.
- `v2/` ve `v3/` klonlarında `.env` ya da `.env.*` (`.env.example` hariç) görülürse içi okunmadan durur.
- Gerçek depo yalnız `git clone` kaynağıdır; `.env`'ine bakılmaz.

**Temizlik:** her çıkışta konteyner, ağ, `spendgate-seal` hacimleri ve tablodaki imaj etiketleri sabit adla silinir. Kökte işaret dosyası varsa `kanit/` dışındaki her şey silinir; yoksa hiçbir şey silinmez.

### C2'de yazılan korumalar

| Dosya | Sorumluluk |
|---|---|
| `scripts/seal/names.mjs` | Bütün adlar, portlar, imajlar, bağlanabilir yollar |
| `scripts/seal/rules.mjs` | Docker izin listesi; `docker load` öncesi arşivdeki adların denetimi |
| `scripts/seal/compose-config.mjs` | `docker compose config` çıktısının denetimi |
| `scripts/seal/root.mjs` | Kök, silme koruması, `.env` işareti, token araması |
| `scripts/seal/guard.mjs` | Süreç başlatma, ortam, üretim okuması, temizlik |
| `scripts/seal/lifecycle.mjs` | Sıra: üretim okuması → aşama → temizlik → üretim karşılaştırması; sinyaller |

- **İzin listesi** `tests/seal-rules.test.ts`'teki `ALLOWED` tablosudur; test, listenin tamamının o tablo olduğunu denetler. Düz docker komutları argümanı argümanına sabit kalıptır. Compose'da proje, klasör, `.env` ve dosyaları betik koyar.
- **`docker compose config`'te plan dışı istisna yoktur:** tatbikat kökü dışına hiçbir bağlama kabul edilmez. Kökün içinde de yalnız beş yol bağlanır: `var/compose/storage`, `backups/ops`, `var/compose/tls` (salt okunur), `Caddyfile` (salt okunur), `scripts/minio` (salt okunur). Bilinmeyen her servis anahtarı da reddedilir.
- **Testler gerçek docker'a ulaşamaz:** `PATH` yalnız sahte docker'ın klasörüdür, `HOME` geçicidir; betik docker'ı yalnız `PATH`'te arar.
- **Kırmızı kanıt:** korumasız iskelete karşı 239 testin 233'ü, sonradan eklenen üç test de uygulamadan önce düştü. Ayrıca 12 koruma tek tek kapatıldı, 11'inde test düştü. Kalan (docker'ı `PATH` dışında arama) davranış testiyle yakalanmadı; statik testle kapatıldı.

**Plana göre eklenenler**
- İki sabit konteyner adı: `spendgate-seal-run` (`compose run`) ve `spendgate-seal-probe`. Rastgele ad kalmadığı için temizlik yalnız sabit ad siler. Etiketi taşıyan başka bir nesne kalırsa silinmez, FAIL olarak bildirilir.
- `docker run` konteynerlerinin proje etiketi `spendgate-seal-run`'dır. `spendgate-seal` olsaydı G5'in `--remove-orphans`'ı tatbikatın postgres'ini silerdi.
- Altı üretim konteynerinin hiçbiri görünmüyorsa koşu durur: docker başka bir makineye bağlı demektir.
- Üretim okunmadan yazan docker komutu çalışmaz; ilk okuma düşerse temizlik de yapılmaz.
- Docker dışı araçlar (`git`, `npm`, `psql`, …) aynı yerden, sabit listeyle, yalnız kökün içinde başlar. `PGHOST` ve `PGPORT` da tatbikatın sunucusudur.

### C2b'de eklenen korumalar (eleştirmenin C2 bulguları)

- **`scripts/seal/tools.mjs`** `git`, `npm`, `npx`, `bash`, `tar` ve PostgreSQL araçlarının argümanlarını kesin kalıplarla denetler. Yasak listesi değil izin listesidir: `--por=5433` kısaltması, `host=… port=…` bağlantı metni, `\connect` ve `?port=` de reddedilir. `shasum` listeden çıktı; özetleri betik hesaplar.
- `git` yalnız üç klonda ve gerçek bir `.git` klasörü varken koşar; alt komuttan önce hiçbir seçenek kabul edilmez. `clone` kaynağı yalnız bu depo, `tag` yalnız `kurulum/`.
- PostgreSQL araçlarında URL zorunludur ve yalnız 15432 ya da 15433'tür; `psql` `-X` ister.
- Araç ortamı `PATH`, `HOME`, `LANG`, `TMPDIR` ile sabit `PGHOST`, `PGPORT`, `PGUSER`'dan kurulur. Verilebilecek öbür adlar da listelidir; hiçbiri bunları ezemez.
- `v2/` ve `v3/`'te her araçtan önce `.env` aranır; `kurulum/.env` bu koşunun değilse araç başlamaz.
- **Smoke bekçisi:** `gates`, smoke'tan önce `spendgate-smoke` etiketli konteyner, ağ ve hacim arar, varsa başlamaz. Sinyal, hata ve `--keep` dahil her çıkışta yeniden aranır; kalan FAIL'dir, adı yazılır, silinmez.
- **Kırmızı kanıt:** denetim kapalıyken araç testlerinin 122'sinden 81'i, smoke bekçisinin altı testinin altısı düştü.

### C3 ve C4'te yazılanlar

| Dosya | Sorumluluk |
|---|---|
| `scripts/seal/archive.mjs` | Arşivin 7/7 ve imaj özeti, kopyalama, imaj adının değiştirilmesi |
| `scripts/seal/ports.mjs` | Aşamadan önce bütün portların boş olduğu |
| `scripts/seal/steps.mjs` | Aşamaların ortak adımları; her biri koşu başına bir kez |
| `scripts/seal/stages.mjs` | `v2`, `upgrade`, `data`, `gates`, `v2-check` |
| `scripts/seal/judge.mjs` | Çıktının okunması: çıkış kodu doğru olsa da yanlış son FAIL'dir |
| `scripts/seal/v3-data.ts` | v3 kodunun v2 verisi üzerindeki ölçümleri (AC24.1, AC24.2) |
| `scripts/seal/shell.mjs`, `shim.mjs` | C5'in RUNBOOK kabuğu ve ara betiği |

- Her aşama ihtiyacını arşivden kendisi kurar, tek başına koşabilir. Kanıt `~/spendgate-tatbikat/kanit/<aşama>-<koşu>/` altındadır; özet `ozet-<koşu>.txt`'tir.
- `v3/` klonundaki `scripts/seal/` koşan betikle bayt bayt aynı değilse aşama düşer: rapor yanlış commit'i yazamaz.
- Token araması yaşam döngüsünün sonundadır; kanıt dosyalarını ve koşunun kendi satırlarını kapsar.
- `docker compose config` denetimi `BACKUP_S3_ENDPOINT`, `HEARTBEAT_URL` ve `ALERT_SMTP_HOST` değerlerinin tatbikatın içinde kaldığını da ister; mesaj değeri basmaz.
- **Kapıların parolası URL'dedir (C4'te bulundu).** `gates` ve `v2-check`'te `DATABASE_URL` ile `TEST_DATABASE_URL`, CI'daki gibi koşunun parolasını taşır. Testler `PGPASSWORD`'ü URL'den türetir (`tests/backup-script.test.ts:25`), bazıları da alt süreci `PGPASSWORD`'süz başlatır (`src/db/restore-check.ts:108-129`). Parolasız URL ile ilk `gates` koşusunda v3 `check` 9 dosyada düştü (`28P01`). C2'nin "URL'de parola reddedilir" kuralı öbür bütün komutlarda durur. İstisna yalnız `npm run check`, `test:e2e` ve `smoke` içindir, yalnız koşunun kendi parolasını ve yalnız bu iki adda kabul eder; RUNBOOK kabuğu bu üç komutu zaten başlatamaz. Parola kanıta yazılmadan maskelenir.
- **RUNBOOK kabuğu (C5):** `PATH` yalnız betiğin yazdığı `ara/` klasörleridir. `docker`, `git`, `npm`, `npx`, `bash` ve PostgreSQL araçları orada `shim.mjs`'tir ve komutu koşan betiğe sorar. Bir npm betiğinin içinden çağrılan `docker` da aynı denetime girer; docker'ı kendisi çağıran `check`, `test:e2e` ve `smoke` kabuktan koşmaz. Reddedilenler ayrıca listelenir. **Sınır:** mutlak yolla yazılmış bir araç burada yakalanmaz; C5'in kapsama testi böyle bir bloğu reddetmelidir.

### C5a, C5 ve C6'da yazılanlar

| Dosya | Sorumluluk |
|---|---|
| `scripts/seal/file-tools.mjs` | `curl`, `nc`, `openssl`, `age` ve dosya araçlarının izin listesi (C5a) |
| `scripts/seal/runbook-rules.mjs` | RUNBOOK'un bloklarını ve satır içi komutlarını okur; yazım kuralları |
| `scripts/seal/runbook-map.json` | Her komutu kim koşar: koşu (K, A, B), başka betik ya da istisna |
| `scripts/seal/runbook.mjs` | Bir koşunun motoru: bölüm başına bir kabuk, blok başına kanıt ve çıkış kodu |
| `scripts/seal/runbook-install.mjs`, `runbook-upgrade.mjs` | K; A ve B |
| `scripts/seal/stack.mjs`, `layers.mjs`, `api.mjs` | Compose yığını, katman ve `.env`, API çağrıları |

- **C5a kırmızı kanıtı:** 72 denetim tek tek kapatıldı, 72'sinde de en az bir test düştü. İlk koşuda 13 denetimi hiçbir test tutmuyordu; test eklendi. C5'in 14 denetimi için aynısı yapıldı (14/14). Çıktılar `var/reports/24/` altındadır (git'te izlenmez).
- **Kapsama testinin kırmızısı:** eski RUNBOOK'a karşı 77 haritasız komut, 9 hedef ihlali ve 9 blok ihlali verdi.
- **Kuru okumada bulunan hata:** `cert.json`'ın alanı `checkedAt`'tir, betik `at` okuyordu. "Yeniden başlatmada kayıt kaldı" denetimi iki eksik değeri eşit sayıp yanlış yeşil verirdi. Artık eksik değer hiçbir şeye eşit değildir.

**Planla farklar**
- `drill:restore` planda tatbikatındı, istisna oldu: parolasız yerel sunucu ister. Aynı işi Y5, R7 ve E1 koşar.
- M3 yalnız `git log` değildir, bulduğu commit'e geçer. Son migration'ı (0031) getiren commit `cb167d7`'dir; K bu yüzden "Makine yok"u yazıldığı sırayla, o commit'in kodu ve imajıyla koşar.
- G4 önceki bir kopya (veritabanı ya da klasör) dururken başlamaz. RENAME'den sonra kalan iş ayrı bir bloktur (G4C); önceki kopyayı tarihli bir ada taşımak da öyle (G4D).
- `root.crt` cihazlar için `./root.crt`'ye değil `./var/root.crt`'ye kopyalanır: kökteki dosya git'te yok sayılmaz, sonraki yükseltmede "ağaç temiz" denetimini düşürürdü.
- Test PKI ve `nc` komutları satır içi değil bloktur (P1, P2, T1).
- Livecheck nesnesini indiren satır, nesne adı `spendgate/`'e çevrilerek koşar: tatbikatın kovasında livecheck nesnesi yoktur.
- "Yükseltme notu" bölümü kalktı; içeriği Y2 ve Y6'dadır.

### Erken inceleme (C6'dan sonra, ilk gerçek `runbook` koşusundan önce)

`adversarial-reviewer` bir kez koştu. Üretime, `spendgate_dev`'e, gerçek `.env`'e ya da arşive yazan bir yol bulmadı.

| Bulgu | Önem | Yapılan |
|---|---|---|
| A ve B'de `v3.0.0` etiketi eski commit'e konuyordu; Y1 ve Y6 hiçbir şey denemezdi | Critical | Etiket her zaman denenen commit'le konur ve oraya baktığı denetlenir; izin listesi commit'siz `git tag`'i reddeder |
| Önceki geri dönüşün `spendgate_yukseltilmis` adı dururken G4A "adlar değişti" derdi, G4C depoyu yanlış veritabanıyla eşlerdi | Important | G4 önceki kopya varken başlamaz; G4C `spendgate_geri` duruyorsa durur; G4D eklendi. K bu durumu gerçekten koşar |
| RUNBOOK kabuğunun araçları parolayı ve veritabanını betikten alıyordu; O1 yanlış yazılsa da yeşil kalırdı | Important | Araçlar yalnız blokların `export` ettiğini alır |
| "Makine yok" yazıldığı sırayla koşulmuyordu; R9 `ops`'suz bir sürümde düşer, R10 imajı bulamazdı | Important | R9 imajı derler ve yalnız tanımlı servisleri durdurur; R10 `commit.txt`'i yazar; K sırayı izler |
| Z2'nin "bu klasörde üretim için compose komutu koşulmaz" cümlesi günlük işletimle çelişiyordu | Important | Cümle kalktı; Z3 kurulu sürüme döndürür |
| Mutlak yol ve yönlendirme kuralları atama, tırnak, `!` ve ara `..` ile aşılıyordu | Minor | Kurallar genişledi |
| `bash` ya da dilsiz çitteki komut hiç okunmuyordu | Minor | `sh` ve `ini` dışındaki çit `check`'i düşürür |
| İstisna yasağı bölümün doğrudan altını, Kapanış'ı ve arşivi kapsamıyordu | Minor | Yasak iki üst başlığın bütün altını kapsar |
| `psql`, `createdb`, `dropdb`, `pg_restore` için `check`'te hedef kuralı yoktu | Minor | Eklendi |
| `CLAUDE.md`'deki "her şey kökte ve `spendgate-seal` adlarında" eksikti | Minor | İstisnalar yazıldı (`spendgate-ops:probe`, `~/.npm`, `gh`) |
| Kanıtlarda yalnız onay token'ı aranıyordu | Minor | Koşunun parolası, FINANCE ve OPERATOR parolaları ve age kimliği de aranır |
| Mailpit kabı yenilenince "0 e-posta" sayımı sıfırlanıyordu | Şüphe | Üç kapta ayrı ayrı sorulur |
| `umask 077` kabukta kalıyor, G4'ün klasörlerini daraltıyordu | Minor | Yalnız anahtarı yazan alt kabukta geçerlidir |
| `docker compose cp proxy:…` profilsiz çalışmayabilir | Şüphe | Değişmedi; K'nin TLS bölümü olduğu gibi koşar ve gösterir |

**Sınırlar**
- `gates` ve `v2-check`'te `npm run check` ile `npm run smoke` docker'ı kendileri çağırır; bu çağrılar izin listesinden geçmez. Smoke `spendgate-smoke` projesinde, kendi yalıtımıyla koşar.
- SIGKILL yakalanamaz. O durumda `--stage down` temizler ve üretimi o anki hâliyle karşılaştırır, önceki okumayla değil.

### Gerçek `runbook` koşuları (2026-12-23)

**Ön deneme (docker'sız).** RUNBOOK kabuğunun 18 sade aracı bu Mac'te `zsh -f` ile, yalnız bağ klasörü olan bir `PATH`'te çalıştı. `shasum` bir Perl betiğidir ve `$0`'ı okur; bağ üzerinden özet yazdı, `-c` doğru dosyada 0, bozuk dosyada 1 döndü. Düzeltme gerekmedi.

| Koşu | Commit | Çıkış | Süre | Sonuç |
|---|---|---|---|---|
| 1 | `ce25eff` | 1 | 268 sn | K ve A geçti; B ilk e-posta sayımında düştü |
| 2 | `b749c1d` | 0 | 298 sn | K, A ve B geçti |
| 3 | `b749c1d` | 1 | 606 sn | K'nin D1 bloğu düştü (ağ) |
| 4 | `b749c1d` | 0 | 343 sn | K, A ve B geçti; `test:e2e` ve `smoke`'tan sonraki son koşu |

- **Koşu 1'in nedeni tatbikatın aracıydı, RUNBOOK değil.** `scripts/seal/api.mjs` Mailpit'e de API'nin `Origin` başlığını gönderiyordu; Mailpit v1.34.1 kendi adresi olmayan `Origin`'e 403 verir. Düzeltme `b749c1d`; testi önce düştü (`tests/seal-runbook.test.ts`).
- **Koşu 3'ün nedeni ağdı.** D1'in imaj derlemesinde `npm ci`, `EIDLETIMEOUT registry.npmjs.org:443` ile 423 sn sonra düştü. Aynı koşuda imaj bilgisini okumak da yavaştı (35,3 sn). O pencerede uyku kaydı yok. Hiçbir şey değiştirilmeden koşu 4 geçti. **D1'in önbelleği neden kullanmadığı** sonradan loglardan bulundu: `Dockerfile:5`'teki `node:26-slim` sabit değildir. O D1 `d1bc497d…` tabanıyla, aynı koşunun K4'ü ve öbür koşular `a74d6378…` ile derledi; taban değişince `npm ci` katmanları yeniden kuruldu. Kayıt sunucusu yanıt vermeyince makinedeki eski kopyaya düşüldüğü çıkarımdır, logda yazmaz (#171). `--stage all` da kayıt sunucusuna bağlıdır.
- **Dört koşuda da** üretim AYNI, geride kalan 0, arşiv başta ve sonda 7/7 ve imaj özeti OK. Üretimin 10 değeri koşu 1 ile 4'ün başında aynıdır; dört imaj kimliği yukarıdaki referanslarla aynıdır. Reddedilen komut yok.
- **Arama:** koşu 4'te 4 ham token ve 4 gizli değer (koşunun parolası, FINANCE, OPERATOR, age kimliği) arandı, 0 dosyada bulundu.
- **K:** 36 blok ve 26 satır içi komut. `ops` MinIO'ya yükledi, dış yedek iki kez yerine kondu, önceki kopya dururken G4 başlamadı.
- **A:** 15 blok. Aynı veritabanı (oid 16384), eski imaj, sonradan yazılan departman ve belge kaldı; `documents`/`audit_events`/`admin_events` 1/1/4.
- **B:** 18 blok. G4 iki yarım durumdan G4B ve G4C ile toparlandı; son manifest yükseltme öncesi yedekle 0 fark; 0 e-posta.
- **Açık iki soru kapandı:** `docker compose stop api ops`, hiç oluşmamış `ops` konteynerinde 0 döner. `docker compose cp proxy:…` profil verilmeden çalışır, 0 döner.
- **İzin listesi değişmedi.** RUNBOOK, harita ve istisnalar değişmedi.
- `b749c1d` ile: `check` 2471 geçti, 1 atlandı, replay 34/34; `test:e2e` 68 geçti, 1 atlandı; `smoke: OK`.
- **Yüke duyarlı test:** koşu 4'ten hemen sonraki `check`'te `tests/seal-runbook.test.ts` "follows every checkout…" 5 sn sınırını aştı (7,1 sn; bütün kapı da yaklaşık %25 yavaştı, uyku yok). Normalde 1 sn'nin altındadır, tek başına 0,4 sn'de geçti. `/slice-finish` öncesinde yalnız bu testin süre sınırı 30 sn yapıldı; denetimleri aynıdır.
- Kanıt: `~/spendgate-tatbikat/kanit/runbook-4425e6f57452c7d4/` ve `ozet-4425e6f57452c7d4.txt`; çıktılar `var/reports/24/c7-*` (git'te izlenmez).

**Y7 durursa (RUNBOOK'a eklendi, 2026-12-23).** Koda bakılarak denetlendi, gerçek koşuyla denenmedi. Bloklar değişmedi.

| Y7'nin durduğu yer | Durum | Yapılacak |
|---|---|---|
| `npm ci`, derleme | Uygulama kapalı, veri aynı | Y7 baştan; geçmezse G1 |
| `up` | Migration'lar uygulanmış olabilir; `migrate` hepsini tek işlemde uygular | Y7 baştan; geçmezse G1 |
| `/healthz` yanıt vermez | API açılmadı | G1; neden `.env` ise (`src/server/env.ts`) geri dönülmez, `.env` düzeltilir |
| `db:check` ya da `commit.txt` | API aynı kapıdan geçip açılmıştır (`src/server/index.ts:25`); neden kabuk ya da dosyadır | Geri dönülmez, Y7 baştan |

### Canlı kontrol: `--stage all` (2026-12-23)

Ürün sahibi kendi terminalinde koştu ve onayladı. Commit `a5751028b5181ed67ebe67b51017c1a8adcf75a4`, `PASS`, çıkış 0. Çıktı: `var/reports/24/c7-all-canli.txt` (git'te izlenmez).

| AC | Kanıt |
|---|---|
| 24.1 | v2 yedeği açıldı; v3'te 32 migration, kapı geçti; zarf netleri 0, 0, 0, 250000; `ledger_entries` 3, `audit_events` 14, `admin_events` 0; 6 dosyanın özeti aynı |
| 24.2 | Sabit saatle eski link 200, `POSTED`, defter +1 kayıt ve +40000; gerçek saatle 410, `EXPIRED`; `EXPIRED` belge yeniden sunuldu, `RESERVED`; kaynak `LLM` |
| 24.3 | v3 `check` 2471 geçti, 1 atlandı, replay 34; `test:e2e` 68 geçti; smoke geçti, smoke'tan kalan 0 |
| 24.4 | İmaj özeti OK, config `391eaf76df5e`; v2 imajı v3 şemasında çıkış 1, 14 bilinmeyen migration |
| 24.5 | v2 imajı v2 verisinde `/healthz` 200, manifest açılıştan sonra yeşil; v2 `check` 464 geçti, 1 atlandı, replay 34. Yol a: aynı veritabanı (oid 16384), sonradan yazılan kayıt kaldı. Yol b: yedekle 0 fark, sonradan yazılan kayıt yok |
| 24.6 | RUNBOOK'tan K 36 blok ve 26 satır içi komut, A 15 blok, B 18 blok; üçü de aynı commit'te |
| 24.7 | Tatbikat satırı yok: `check` ve aşağıdaki tarama. `v3.0.0` etiketi merge'den sonra ürün sahibince atılır |

- **Üretim: AYNI.** Beş konteynerin kimliği, başlangıcı ve yeniden başlama sayısı (0), `proxy`'nin yokluğu ve dört imaj kimliği koşu 4'ün başındakilerle de aynıdır.
- Arşiv başta ve sonda 7/7, imaj özeti OK. Geride kalan 0. 4 ham token ve 4 gizli değer arandı, 0 dosyada bulundu.
- **Kalan: yok.** Tatbikatın bütün aşamaları mühürlenecek kodla koştu. Bu commit yalnız bu dosyayı değiştirir; yeniden koşma kuralı tetiklenmez.

## Gözlenen tuhaflıklar

PR'ın listesi: #170, #171.
- #170: `tests/log-privacy-paths.test.ts`'in `550` araması saat damgasıyla eşleşiyordu. Bu dalda düzeldi (`ba08dd0`); issue merge ile kapanır.
- #171: `node:26-slim` tabanı sabit değil; koşu 3'te D1 `npm ci`'yi yeniden koştu ve ağ zaman aşımıyla düştü. Açık.
- Yük altında 5 sn'yi aşan `tests/seal-runbook.test.ts` testi bu dalda düzeldi, issue açılmadı.

## AC24.1: hangi aşamada ne karşılaştırılır

Ölçüm AC24.2'den ve bütün testlerden öncedir. Sonraki aşamalar `CREATE DATABASE … TEMPLATE` kopyalarında koşar.

| Aşama | Kod | Karşılaştırılan | Beklenen |
|---|---|---|---|
| 0 Arşiv kopyası | `shasum -c` | 7 dosya | 7/7 |
| 1 v2 şeması | v2 klonunun `restore-drill.sh --from`'u | Manifestin tamamı: her tablonun satır sayısı, zarf başına net, 6 dosyanın sha256'sı | 0 fark; 18 migration; kapı ve `/healthz` yeşil |
| 2 Yükseltme | v3 klonu, `db:migrate`, `db:check` | Migration kayıtları | 32/32, kapı OK |
| 3 v3 şeması | `scripts/seal/v3-data.ts` `compareCarried`; veri `collectManifest` ile | Zarf kimliği başına `net_ledger_minor` | 0, 0, 0, 250000 |
| 3 | aynı | `ledger_entries`, `audit_events` satırı | 3 ve 14 |
| 3 | aynı | `admin_events` (v2 manifestinde yok) | 0 |
| 3 | `checkBlobs` (`src/db/backup-manifest.ts:65`) | Her dosyanın sha256'sı | 6/6 |

Aşama 3'te bilerek karşılaştırılmayan tek sayı `__drizzle_migrations`'tır (18 → 32). Öbür tabloların satır sayısı rapora bilgi olarak yazılır.

## AC başına kanıt ve kırmızı test

| AC | Kanıt | Önce düşen test |
|---|---|---|
| 24.1 | Yukarıdaki tablo | `tests/seal-upgrade.test.ts`: boş `_test` DB 0017'ye kadar göç eder, v2 biçimli satırlar eklenir, kalan migration'lar uygulanır (desen: `tests/schema-evolution-outbox.test.ts:29-37`). Eksik defter satırı, zarf neti ya da dosyayı `compareCarried` adıyla bildirir |
| 24.2 | `approve` kopyasında `now` = 2026-12-10T12:00+03: link 200, POSTED, defter +40000. `expire` kopyasında gerçek saat: aynı link 410, EXPIRED; yedekteki EXPIRED belge OPERATOR oturumuyla sunulur, RESERVED. Bütün belgeler `LLM` ve `NOT_CHECKED`. Kodu kanıtlar, imajı değil | Aynı dosya, sentetik veriyle CI'da: sabit saat, gerçek saat, yeniden sunma. `skip-allowlist` büyümez |
| 24.3 | `spendgate_seal_gate_test` üzerinde önce `check`, sonra `test:e2e`; ardından kendi boş yığınında `smoke` | Kapıların kendisi |
| 24.4 | Özet denetimi → yükleme → AC24.5 ile **aynı ortam**, yalnız DB `spendgate_seal_up`. Çıkış 1, logda `unknown in database` ve 14 `created_at=` | `tests/seal-drill.test.ts` (sahte docker): özet tutmazsa `load` çağrılmaz; satır yoksa ya da sayı 14 değilse çıkış 1 olsa da FAIL |
| 24.5 | v2 konteyneri v2 veritabanında: kapı geçer, `/healthz` 200, manifest açılıştan sonra yeniden doğrulanır; `v2-check` yeşil. İki geri dönüş yolu `runbook` aşamasında. v2 kapısı kırmızıysa durulur ve sorulur | Aynı test: ortam, ağ, etiket ve bağlama denetimi; `db:check` çıktısından yol seçimi (a, b, dur) |
| 24.6 | `runbook` aşaması | `tests/runbook-coverage.test.ts` ve blok davranış testi (aşağıda) |
| 24.7 | Aşağıdaki tarama, `check-product-refs`, `check-skips`, #46–#48 açık | Mevcut kapılar |

Koruma testleri ayrıca şunları kapsar: üretim adı reddi ve tek salt okunur istisna; değişen imaj kimliği ya da `StartedAt`'te FAIL; boş `PGPASSWORD`; işaretsiz `.env`; HEAD'e göre katman seçimi ve bilinmeyen commit'te durma; v2 katmanında `ops`, `proxy` ve `latest` olmaması; maskeleme; işaretsiz kökü silmeme.

## Geri dönüşün iki yolu

Yolu eski kodun açılış kapısı seçer: `DATABASE_URL="$DB" npm run db:check`, eski commit'te ve `npm ci`'den sonra.

| Çıktı | Yol | Ne yapılır | Sonradan yazılan veri |
|---|---|---|---|
| `migration gate: database matches the journal` | **a** | Eski commit + eski imaj. Yedek açılmaz | Kalır |
| `unknown in database` | **b** | Yükseltme öncesi yedek + eski commit + eski imaj | **Kaybolur** |
| Başka bir hata | Dur | Geri dönüş başlamaz, neden incelenir | — |

`git diff` yalnız tahmindir: yükseltme migration'dan önce düştüyse tahmin b olsa da yol a'dır.

**`runbook` aşamasının üç koşusu**

| Koşu | Başlangıç | Katman sırası | Veri | Kanıt |
|---|---|---|---|---|
| K | `node_modules`'suz klon, boş | v3 | Boş; `BACKUP_OFFSITE` açık, hedef MinIO | Kurulum, TLS, `ops`, dış yedekten geri dönüş |
| A | `cb167d7` | `cb167d7` → v3 → `cb167d7` | Boş kurulum + API'den kayıt; `BACKUP_OFFSITE=disabled` | Yol a; üretimin gerçek geçişinin provası |
| B | v2.0.0 | v2 → v3 → v2 | Arşiv yedeği; `BACKUP_OFFSITE=disabled` | Yol b |

- **A'nın başlangıcı.** `cb167d7` kurulumunu betiğin hazırlık adımı yapar, RUNBOOK bloğu değil; bu yüzden `var/compose/commit.txt` yoktur (betik doğrular). Dosyayı Y0 bloğu yazar.
- **A'nın kanıtı.** Yükseltmeden önce departman, OPERATOR ve zarf açılır. Yükseltmeden **sonra** API'den ikinci bir departman ve imzasız bir e-Fatura XML'i yüklenir. Geri dönüşten sonra iki kayıt aynı kimlikle eski koddan okunur ve dosyanın sha256'sı aynıdır; `documents`, `audit_events`, `admin_events` sayıları değişmemiştir; `spendgate` veritabanının `oid`'i aynıdır; `api`'nin imaj kimliği yükseltmeden öncekidir.
- **B'nin kanıtı.** Yükseltmeden sonra açılan departman geri dönüşten sonra yoktur; manifest yükseltme öncesi yedekle 0 farktır.
- **B'de işçinin etkisi.** v2 yığını kalkınca RESERVED belge EXPIRED olur, 4 outbox satırı `TOKEN_INACTIVE` ile kapanır; beklenen e-posta 0'dır ve Mailpit'te ölçülür. Bu yüzden AC24.1, .2, .4 ve AC24.5'in imaj kanıtı B'den alınmaz; B'nin ölçüsü işçi durduktan sonra alınan yükseltme öncesi yedektir.
- **Sınır.** A'nın eski imajı `cb167d7`'den tatbikatta derlenir; üretimin çalışan imajı kullanılmaz.

**Compose katmanları.** Katmanlar v3 klonundan `katman/`'a kopyalanır. `COMPOSE_FILE=docker-compose.yml:<kök>/katman/etkin.yml` değişmez; betik her `git checkout`'tan sonra HEAD'i okur ve `etkin.yml`'i o commit'in katmanıyla değiştirir.

| HEAD | Katman | Servisler | İmajlar |
|---|---|---|---|
| v2.0.0 | `docker-compose.seal-v2.yml` | `postgres`, `migrate`, `api`, `seed`, `mailpit`; `ops`, `proxy`, MinIO tanımlı değil | `spendgate-seal:v2.0.0` (arşivden, derlenmez); `mailpit` v3'ün sabit digest'i |
| `cb167d7` | `docker-compose.seal.yml` | v3'ün servisleri | `spendgate-seal:cb167d7`, `spendgate-seal-ops:cb167d7` |
| v3.0.0 (merge'den önce dalın commit'i) | `docker-compose.seal.yml` | v3'ün servisleri; MinIO ve `mc` yalnız K'da | `spendgate-seal:v3`, `spendgate-seal-ops:v3` |

`scripts/check-ports.mjs` `REPO_SETS`'e yalnız `docker-compose.yml` + `docker-compose.seal.yml` girer; v2 katmanı v3 compose'uyla birleşmez.

## RUNBOOK blokları (C5'te bu metinle yazılır)

**Kurallar**
- Her blok tek `&&` zinciridir ve ilk hatada kendi başına durur. Boru hattı `( set -o pipefail && … )` alt kabuğundadır.
- Blokta `#` açıklaması yoktur: macOS zsh'de argüman sayılır.
- `read -rs`, `git checkout` ve `git switch` bloğun son komutudur.
- Dosyadan okunan değer önce atanır, sonra `export` edilir: `export X="$(cat yok)"` hatayı yutar.
- Tatbikat her bölümü tek `zsh` sürecinde, blokları olduğu gibi koşar; `set -e` eklemez, her bloğun çıkış kodunu kaydeder. Sıfır dışı çıkış yalnız eşleşmesiz `grep … .env`'de ve B'nin yol seçen `db:check`'inde beklenir.

**Düzyazı** (blokların önünde)
- Parola `.env`'deki `POSTGRES_PASSWORD`'dür; blok yapıştırıldıktan sonra yazılır, ekrana yansımaz. URL'ye ve komut satırına yazılmaz.
- `.env`'deki `SPENDGATE_PG_PORT` ya da `SPENDGATE_HTTP_PORT` varsayılandan farklıysa kabukta da `export` edilir.
- `tls` profili kullanan kurulumda bütün `up` komutları `docker compose --profile tls up …` biçimindedir.
- Checkout'tan önce çalışma ağacı temiz olmalıdır; blok sessizce durursa `git status --short` nedeni gösterir. Bir blok durursa sonrakine geçilmez.

**Ortak başlangıç**

```sh
export DB="postgres://spendgate@127.0.0.1:${SPENDGATE_PG_PORT:-5433}/spendgate" &&
export DEPO=var/compose/storage &&
export PGPASSWORD &&
read -rs PGPASSWORD
```

**Kurulum** (`.env`'in elle yazılması düzyazıdır; zorunlu adlar listelenir)

```sh
npm ci &&
docker compose build &&
docker compose up -d &&
docker compose run --rm seed &&
curl -fsS --retry 30 --retry-delay 2 --retry-all-errors "http://localhost:${SPENDGATE_HTTP_PORT:-3200}/healthz" &&
DATABASE_URL="$DB" npm run db:check &&
git rev-parse HEAD > var/compose/commit.txt
```

**Y0, yalnız ilk yükseltmede.** Dosya varsa blok durur ve bir şey yazmaz; Y1'e geçilir.

```sh
test ! -e var/compose/commit.txt &&
echo cb167d725f2248bbd824bd0344a80e90702861b1 > var/compose/commit.txt
```

**Y1. Sürümler ve yeni migration'lar.** Liste boşsa geri dönüşte yol a beklenir.

```sh
ESKI="$(cat var/compose/commit.txt)" &&
export ESKI SURUM=v3.0.0 &&
git diff --name-only --diff-filter=A "$ESKI" "$SURUM" -- 'drizzle/*.sql'
```

**Y2. TLS ayarı.** Eşleşme yoksa 1 döner; hata değildir.

```sh
grep -E '^SPENDGATE_(TLS_HOST|TRUST_PROXY)=' .env
```

**Y3. Eski koda geçiş.**

```sh
test -z "$(git status --porcelain)" &&
git checkout "$ESKI"
```

**Y4. Eski imajlar makinede mi?** Adlar geri dönüş için saklanır. Eksik imajda blok durur, uygulama hâlâ açıktır.

```sh
npm ci &&
(set -o pipefail && docker compose config --images | grep '^spendgate' | sort -u > var/compose/imaj-onceki.txt) &&
xargs docker image inspect --format '{{.Id}} {{.RepoTags}}' < var/compose/imaj-onceki.txt
```

**Y5. Durdur, yedekle, yedeği dene.** `restore-drill.sh` yedeği **üretimin PostgreSQL sunucusunda**, ayrı adla (`spendgate_restore_drill`) ve ayrı klasörde açar; `spendgate`'e dokunmaz. İkisi üretim verisinin kopyasıdır, PASS'tan sonra silinir. Blok burada durursa yükseltme yapılmamıştır: `docker compose up -d --no-build --pull never` eski sürümü açar.

```sh
(set -o pipefail && docker compose config --services | grep -Ex 'api|ops' | xargs docker compose stop) &&
YEDEK="$(set -o pipefail && npm run --silent backup -- "$DB" backups "$DEPO" | tail -n 1)" &&
echo "$YEDEK" &&
PG_BASE_URL="${DB%/*}" bash scripts/restore-drill.sh --from "$YEDEK" &&
dropdb --maintenance-db="${DB%/*}/postgres" spendgate_restore_drill &&
chmod -R u+w var/storage/restore_drill &&
rm -r var/storage/restore_drill &&
echo "$YEDEK" > var/compose/yedek-onceki.txt &&
cp var/compose/commit.txt var/compose/commit-onceki.txt
```

**Y6. Yeni koda geçiş.**

```sh
test -z "$(git status --porcelain)" &&
git checkout "$SURUM"
```

Burada `.env`'e yeni zorunlu adlar eklenir: `COMPANY_TAX_ID`; `ALERT_SMTP_HOST`, `ALERT_SMTP_FROM`, `ALERT_EMAIL_TO` ya da `ALERT_CHANNEL=disabled`; `BACKUP_S3_*` ve `BACKUP_AGE_RECIPIENT` ya da `BACKUP_OFFSITE=disabled`; `SPENDGATE_TLS_HOST` doluysa `SPENDGATE_TRUST_PROXY=true`. B koşusu adları bu listeden okur; eksik ad kalırsa v3 açılmaz ve koşu düşer.

**Y7. Derle ve aç.**

```sh
npm ci &&
docker compose build &&
docker compose up -d &&
curl -fsS --retry 30 --retry-delay 2 --retry-all-errors "http://localhost:${SPENDGATE_HTTP_PORT:-3200}/healthz" &&
DATABASE_URL="$DB" npm run db:check &&
git rev-parse HEAD > var/compose/commit.txt
```

**G1. Eski imajlar duruyor mu, uygulamayı durdur.** Durdurma yeni kodun compose dosyasıyla yapılır: `ops` eski sürümde tanımlı olmayabilir ve açık bağlantısı RENAME'i engellerdi.

```sh
ESKI="$(cat var/compose/commit-onceki.txt)" &&
export ESKI &&
test -s var/compose/imaj-onceki.txt &&
xargs docker image inspect --format '{{.Id}} {{.RepoTags}}' < var/compose/imaj-onceki.txt &&
(set -o pipefail && docker compose config --services | grep -Ex 'api|ops' | xargs docker compose stop)
```

**G2. Eski koda geçiş.**

```sh
test -z "$(git status --porcelain)" &&
git checkout "$ESKI"
```

**G3. Yolu seç.** Yol a'da G4 atlanır.

```sh
npm ci &&
DATABASE_URL="$DB" npm run db:check
```

**G4, yalnız yol b. Yükseltmeden sonra yazılan veri kaybolur.** Yedek ayrı bir veritabanına ve klasöre açılır (PRODUCT X7). `verify` ve `db:check` geçmeden RENAME'e ulaşılamaz; iki RENAME tek işlemdedir. Yükseltilmiş veri silinmez.

```sh
YEDEK="$(cat var/compose/yedek-onceki.txt)" &&
(cd "$YEDEK" && shasum -a 256 -c SHA256SUMS) &&
createdb --maintenance-db="${DB%/*}/postgres" spendgate_geri &&
pg_restore --no-owner --no-acl --exit-on-error --dbname="${DB%/*}/spendgate_geri" "$YEDEK/db.dump" &&
mkdir var/compose/storage_geri &&
tar -xzf "$YEDEK/files.tar.gz" -C var/compose/storage_geri &&
npx tsx src/db/backup-manifest.ts verify "$YEDEK/manifest.json" "${DB%/*}/spendgate_geri" var/compose/storage_geri &&
DATABASE_URL="${DB%/*}/spendgate_geri" npm run db:check &&
psql "${DB%/*}/postgres" -X -v ON_ERROR_STOP=1 --single-transaction -c 'ALTER DATABASE spendgate RENAME TO spendgate_yukseltilmis' -c 'ALTER DATABASE spendgate_geri RENAME TO spendgate' &&
mv var/compose/storage var/compose/storage_yukseltilmis &&
mv var/compose/storage_geri var/compose/storage
```

**G5. İki yolun da sonu.** `--pull never`: eski imaj yoksa compose Docker Hub'da aramaz, durur.

```sh
docker compose up -d --no-build --pull never --remove-orphans &&
curl -fsS --retry 30 --retry-delay 2 --retry-all-errors "http://localhost:${SPENDGATE_HTTP_PORT:-3200}/healthz" &&
cp var/compose/commit-onceki.txt var/compose/commit.txt
```

**Kapanış**

```sh
unset PGPASSWORD
```

**Geliştirmeye dönüş.** Yükseltmeden ve geri dönüşten sonra klasör detached HEAD'dedir. Aşağıdaki komuttan sonra bu klasörde üretim için compose komutu koşulmaz.

```sh
git switch main
```

**Hedef tablosu** (RUNBOOK'a da girer)

| Komut | Veritabanı | Dosya deposu | Parola |
|---|---|---|---|
| `backup` | `$DB` = yığının `spendgate`'i | `$DEPO` | `PGPASSWORD` |
| `db:check` (kurulum, yükseltme, yol seçimi) | `$DB` | — | `PGPASSWORD` |
| `restore-drill.sh --from` | Aynı sunucuda `spendgate_restore_drill` | `var/storage/restore_drill` | `PGPASSWORD` |
| `createdb`, `pg_restore`, `verify`, ikinci `db:check` | `spendgate_geri` | `var/compose/storage_geri` | `PGPASSWORD` |
| `psql … RENAME` | `postgres` bakım veritabanı | — | `PGPASSWORD` |
| Compose içindeki `migrate`, `api`, `ops`, `seed` | `spendgate` | `/app/var/storage` = `$DEPO` | `.env` `POSTGRES_PASSWORD` |

**Öbür RUNBOOK değişiklikleri**
- G24.1 yolu ve iki özet yazılır.
- "Makine yok" 4. adımı sürüm etiketine değil `migration`'a yönlendirir: üretim yedekleri `appVersion` 2.0.0 iken 0027 ve 0029 taşır. Commit'i `git log --diff-filter=A --format=%H -- 'drizzle/<migration>.sql'` verir.
- "Elle yedek" (:71) üç argümanlı biçimi alır; `restore-drill.sh --from` ve `drill:restore` `PG_BASE_URL` ile yazılır.
- `brew install age` ön koşul listesinde düzyazı olur; bölümde `age --version` kalır. `docker volume prune` metinden çıkar.

**`tests/runbook-coverage.test.ts` şunlarda düşer:** haritada olmayan komut; var olmayan `file:line`; gerekçesiz istisna; kanıtı git'te izlenmeyen istisna; istisna taşıyan kurulum, yükseltme, geri dönüş ya da restore bölümü; üç argümanı olmayan `backup`; `DATABASE_URL=` olmayan `db:check` ya da `db:migrate`; `PG_BASE_URL=` olmayan `restore-drill.sh` ya da `drill:restore`; `spendgate_dev` hedefi; parolalı URL; `PGPASSWORD=<değer>`; `${…:-}` dışında düz 5433, 3200 ya da 8125; bloğun sonunda olmayan `git checkout`, `git switch` ya da `read -rs`; `#` açıklaması; `&&` ile bağlanmamış komut satırı; `--single-transaction` olmadan birden çok RENAME; geri dönüşte `--pull never` olmayan `up`.

**Blok davranış testi:** gerçek bloklar, komutları sahte olan bir `PATH` ile koşar; sırayla bir komut düşürülür ve sonrakilerin çağrılmadığı gösterilir. G4'te `verify` ya da `db:check` düşünce `psql` çağrılmaz. CI'da `bash`, tatbikatta `zsh`.

**C5 notları (ürün sahibi, C1 onayı)**
- **Etiket.** Merge'den önce `v3.0.0` etiketi yoktur, Y1 ve Y6 ise onu kullanır. Betik etiketi yalnız `kurulum/` klonunda, koşulan commit'e yerel olarak oluşturur; gerçek depoda etiket açmaz. RUNBOOK'ta yükseltmeden önce `git fetch --tags origin` koşar.
- **G4 yarıda kalırsa** (RENAME'den önce) `spendgate_geri` ve `var/compose/storage_geri` kalır, ikinci deneme `createdb`'de durur. RUNBOOK yalnız bu ikisini silip G4'ü baştan koşma adımını yazar; tatbikat bunu bir kez gerçekten koşar. Silme adımı `spendgate_yukseltilmis` varsa durmalıdır: o durumda RENAME geçmiştir ve `storage_geri` canlı veritabanının deposudur.
- **RENAME geçip `mv` düşerse** yeni veritabanı eski depo klasörüyle kalır. RUNBOOK bu durumu nasıl tanıyacağını (`spendgate_yukseltilmis` ve `var/compose/storage_geri` birlikte vardır) ve iki `mv`'nin hangisinin kaldığına göre nasıl tamamlanacağını yazar. O bitmeden G5 koşulmaz.
- **`docker compose config --images`** eleştirmen tarafından özgün compose dosyalarında denendi (Compose v2.40.3): v2.0.0 `spendgate:2.0.0`; `cb167d7` `spendgate:2.0.0` ve `spendgate-ops:2.0.0` verir. Kalan doğrulama tatbikat katmanlarıyladır.
- **`docker compose stop`'un** hiç oluşmamış konteynerde 0 dönmesi C5'te gerçek koşuyla doğrulanır.

## RUNBOOK komut tablosu

T = tatbikat koşar, İ = istisna. Satırlar `f520ec0`'daki `docs/RUNBOOK.md` içindir.

| Komut | Kim | Kanıt ya da gerekçe |
|---|---|---|
| Kurulum, yükseltme, geri dönüş bölümlerinin tamamı | T | K, A, B |
| `file-retention.mjs mark/clean [--apply]` (:14-17, :39-40) | T | compose yığını |
| `npm run retention:mark`, `retention:clean` (:20) | T | `spendgate_seal_up` kopyası |
| `exec ops cat …/run.json` (:38, :61), `logs ops/api` (:9, :130-131), `ps ops`, `up -d ops`, `up -d api` | T | compose yığını |
| `exec api ls -l …`, `exec ops ls -ld`, `df -h` (:122, :130), `exec ops rm …/cert.json` (:133) | T | bugüne kadar KANIT YOK |
| `docker compose restart ops` (:133) | T | K; `cert.json`'ın yeniden başlatmada kaldığı da gösterilir |
| `npm run backup` (:71) | T | `GH_REPO` verilir, `gh` yalnız okur |
| `npm run drill:restore` (:71) | T | v3 klonu, 15432 |
| `age --version` (:105 yerine), kimlik klasörü, `restore-offsite.sh`, `RESTORE_OFFSITE_BACKUPS=…` (:94-105) | T | K: `ops` MinIO'ya yükler; stok `age`, o koşuda üretilen anahtar |
| `restore-drill.sh --from` (:106) | T | v2 ve v3 kodu |
| Makine yok: `git clone` (:113) | T | `git clone "$DEPO_ADRESI"`; adres yerel depodur, GitHub'dan indirme kanıtlanmaz |
| Makine yok: `npm ci` (:113), `up -d postgres` (:116) | T | K |
| `age-keygen -pq=false` (:78), `secret-scan --no-docker` (:83) | T | geçici anahtar; v3 klonu |
| `docker compose down -v` (:63) | T | yalnız `spendgate-seal` |
| `grep … .env` (:161) | T | A ve B, işaretli yer tutucu |
| `openssl x509 …` kök okuma (:197) | T | repodaki sabit kök |
| `openssl req`, `x509 -req`, `shasum` test PKI (:212-222) | T | `mktemp` klasörü; önceki koşu `slice-23.md:344` |
| `imagetools inspect` MinIO, `mc`, Mailpit (:228-229) | T | Salt okunur; sarmalayıcı yalnız bu üç adı kabul eder |
| `docker build --target ops`, `ldd` (:233-234) | T | `spendgate-ops:probe` |
| `nc -z` (:253), `--profile tls up -d`, `cp proxy:…root.crt` (:253-259) | T | vekil 10080/10443'te; yalnız `nc` gerçek 80/443'ü yoklar |
| `npm run cert:check` (:133, :263) | T | `https://<ad>:10443 --address 127.0.0.1` |
| `npm run check`, `test:e2e` (:182, :199, :224) | T | `gates` |
| Dış yedekten geri dönüş, gerçek B2 ve gerçek anahtar | İ | Anahtar yalnız ürün sahibinde. `slice-22.md:1860-1870`, 2026-12-19. Betik sonra değişti (`850a251`); o hâliyle gerçek anahtarla koşu kaydı git'te yok |
| `secret-scan`, docker'lı (:83) | İ | Üretim konteynerlerini okur. `slice-22.md:1885`, 2026-12-19 |
| `--livecheck up/down --tls` (:171, :270) | İ | Kendi yığını var. `slice-23.md:322-329`, 2026-12-21 |
| `--livecheck … --ops` (:174) | İ | Gerçek `.env` okur. `slice-22.md:1513`, `:1900`, 2026-12-19 |
| `--livecheck logs --tls` (:270) | İ | Aynı yığın. `slice-21.md:112`, 2026-12-16 |
| `npm run load:xml` (:178) | İ | Livecheck'in test kökünü ister. `slice-22.md:1738`, 2026-12-19 |
| iPhone kök güveni (:257) | İ | Fiziksel cihaz. `slice-21.md:84`, 2026-12-16 |
| KamuSM'den kök indirme (:197) | İ | Yeni kök yayımlanınca yapılır. `slice-23.md:344` kopyayı ve özeti kanıtlar; indirme komutu için KANIT YOK |
| `pmset -g log …` (:185) | İ | #151. `slice-23b.md:21` |
| `sudo pmset -c sleep 0` (:67) | İ | Makine ayarı, sudo. KANIT YOK (`slice-22.md:387`, `:2024` yalnız not) |

**C5'ten sonra** bağlayıcı liste `scripts/seal/runbook-map.json`'dır. Tablodan farkı: `drill:restore` istisnadır (`slice-22.md:321`). Gerçek B2 ve gerçek anahtarla koşu, iPhone'da kök güveni, `--livecheck logs --tls` ve KamuSM'den indirme RUNBOOK'ta ayrı bir komut olmadığı için haritada satır değildir; kanıtları yukarıdaki gibidir.

## AC24.7 taraması

AC metinleri PRODUCT kurallarıyla elle karşılaştırıldı. İlk okumada X14–X16'nın ve bazı AC'lerin son kısımları kısaltılmıştı; C6'da X3–X16, AC22.* ve AC23C.* tam metinle yeniden karşılaştırıldı, yeni eksik çıkmadı. Aşağıdaki üç ek C6'da yapıldı.
- Karşılığı bulunmayan ürün davranışı görülmedi.
- **Referansı eksik:** AC16.6 (kapı eşitliği); davranış EF3'te var, `[AC16.6]` eklenir.
- **X2'ye eklenecek:** "Geri dönüş şemayı geri almaz. Yükseltme yeni migration uygulamadıysa eski kod ve imaj aynı veritabanında açılır, veri kalır; uyguladıysa yükseltme öncesi yedeğe dönülür ve sonradan yazılan veri kaybolur. [AC24.5]" X1'e `[AC24.4]`.
- **Davranış olmadığı için girmeyenler:** AC13A.*, AC13B.* (.10 hariç), AC14.3, AC15.12, AC23B.*, AC23C.2, AC23D.5, AC23D.6.

## Dosyalar

1. `scripts/seal-drill.mjs`* 2. `scripts/seal/guard.mjs`* 3. `scripts/seal/stages.mjs`* 4. `scripts/seal/v3-data.ts`* 5. `scripts/seal/runbook.mjs`* 6. `scripts/seal/runbook-map.json`* 7. `docker-compose.seal.yml`* 8. `docker-compose.seal-v2.yml`* 9. `tests/seal-drill.test.ts`* 10. `tests/seal-upgrade.test.ts`* 11. `tests/runbook-coverage.test.ts`*, C2'nin bölünen dosyaları (`names`, `rules`, `compose-config`, `root`, `lifecycle`; `tests/seal-rules`, `-compose-config`, `-root`, `-fake-docker`)* 12. `scripts/check-ports.mjs` 13. `docker-compose.yml` 14. `docs/RUNBOOK.md` 15. `docs/PRODUCT.md` (* yeni)

Mekanik: `package.json` (sürüm ve `seal:drill`), `package-lock.json`, `tests/compose.test.ts:46`, iki compose yorumu, `CLAUDE.md` Commands satırı, bu dosya, ADR-0021, ADR-0017 ve ADR-0020 `Durum:` satırları, `docs/ROADMAP.md` (yama). `docs/MILESTONES.md` değişmez.

**Yeniden kullanılan:** `collectManifest`, `checkBlobs`, `createApp` (`src/server/app.ts`), `restore-drill.sh`, `restore-offsite.sh`, `scripts/minio/*-policy.json`, smoke'un sabit MinIO/`mc` digest'leri.

## Yamalar (ürün sahibi 2026-12-22'de uyguladı)

- **ROADMAP (C1):** AC24.2, AC24.3, AC24.5 ve AC24.6 metinleri; gerekçe ADR-0021 §1–§4.
- **`.claude/settings.json` (C2'den önce):** `Bash(docker compose *)` izin listesinden çıkar; `Bash(docker)` ve `Bash(docker *)` `ask` olur. `/slice-finish` etkisi: yalnız 5. adımdaki elle `docker compose … exec postgres psql` onay ister. Smoke, livecheck ve tatbikat docker'ı `npm run` içinden çağırdığı için sormadan geçer; betiğin içini kendi korumaları tutar.

## Canlı kontrol: `/slice-finish` 5. adımından sapma

5. adım canlı kontrolü yalnız `spendgate-livecheck` yığınında ister. Bu dilimde canlı kontrol `npm run seal:drill`'dir ve `spendgate-seal` adlarında koşar.

**Gerekçe:** AC24.4 ve AC24.5 v2.0.0 imajını ve v2 verisini ister; livecheck her zaman bugünkü kodu boş veriyle açar. Kuralın amacı olan üretimden yalıtım yukarıdaki korumalarla sağlanır. Arayüz değişmediği için tıklanacak adım yoktur.

Sapma canlı kontrol listesinin ilk satırına da yazılır. Skill değişmez; "Canlı kontrol onaylandı mı?" sorusu aynen sorulur. AC24.4 ve AC24.5'in son kanıtını ürün sahibi alır: `--stage v2`, `--stage upgrade` ve `--stage runbook`. Sonunda `spendgate-seal` konteyneri kalmaz ve üretim değerleri aynıdır.

## Doğrulama

1. Her commit'te `npm run check` tek başına; C5 ve C6 sonrası `npm run test:e2e` (5175 kapalı) ve `npm run smoke`.
2. C7: `npm run seal:drill -- --archive ~/spendgate-arsiv --stage all` çıkış 0. Rapor AC başına bir satır, A ve B kanıtlarını, üretim karşılaştırmasını, arşivin 7/7 ve imaj özetini taşır.
