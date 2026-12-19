# Dilim 22 — Keşif ve Ön Koşul Kanıtı

Dal: `slice/22-offsite-backup-alerts`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; sonradan tamamlanacak kanıt `| KALAN: <adım>` ile yazılır.
Keşif 2026-12-17'de `main` (`13bc3fc`) üzerinde, `0 diff` iken yapıldı; `main` CI'ı yeşildir (#113 yeniden koşusu). Plan rev. 2 ürün sahibince onaylandı (rev. 1 incelemesi B1–B17, kararlar K1–K5, onay notundaki ekler E1–E5).

## Ön koşullar

- **G22.1** KARŞILANDI: Backblaze B2, AB bölgesi, S3 uyumlu arayüz. Sunucu anahtarı yalnız `listFiles` + `writeFiles` taşır ve tek kovaya bağlıdır; geri yükleme anahtarı (`listFiles` + `readFiles`) sunucunun dışında durur. Kova açılırken Object Lock açılır ve varsayılan saklama compliance 30 gün olur (K2, B15; plan governance diyordu, kapanış kuralı 2). Yaşam döngüsünde yalnız `daysFromHidingToDeleting=30` tanımlanır. Uç adresi ve bölge yalnız yapılandırmadan okunur. C5b'de kova, iki anahtar ve yetkiler ölçüldü; başlıksız ilk PUT 400 aldı, `x-amz-checksum-sha256` düzeltmesinden sonra `s3Store.put` B2'de kabul edildi ("C5b — durum", "C5b — düzeltme").
- **G22.2** KARŞILANDI: araç `age` (X25519). Anahtar projenin `age-encryption` kütüphanesiyle bellekte üretildi, diske yazılmadı (planda `age-keygen -o /Volumes/<USB>/…` vardı; USB kullanılmadı). Alıcı (`age1…`) `.env`'e `BACKUP_AGE_RECIPIENT` olarak girdi. Özel anahtar Apple Passwords'te ve kâğıtta durur (E1, "■ DUR #3 — sonuç"). C9'da Passwords'ten `700` geçici klasöre alınan kimlikle stok `age` (`brew install age`, v1.4.0) livecheck yedeğini çözdü; `restore-offsite` ve tatbikat PASS ("C9 — durum").
- **G22.3** KARŞILANDI: uyarıyı `savak.spendgate@gmail.com` gönderir (`ALERT_SMTP_*`, `ALERT_SMTP_FROM`). Uyarı ürün sahibinin kişisel adresine gider (`ALERT_EMAIL_TO`); Healthchecks alarmları da aynı adrese gider. Adres yalnız `.env`'dedir, repoya yazılmaz (ürün sahibi kararı, 2026-12-19). C6b'de alıcı da savak'tı. Hesabın kendine gönderdiği posta telefonda bildirim vermediği için alıcı değişti; kişisel adrese giden postanın bildirimi ürün sahibince elle sınandı (geldi, 17:17). Uyarılar ayrı gönderici ayarıyla gider (`ALERT_SMTP_*`); onay e-postaları canlı kontrolde Mailpit'te kalır. C6b'de (2026-12-19) `worker_failing` uyarısı Gmail SMTP'den tek e-posta olarak 13:35'te geldi, konu `SpendGate alert [livecheck]: worker_failing`; aynı arıza için 7 tur boyunca ikinci e-posta gitmedi ("C6b — durum"). | KALAN: merge sonrası (#131: Gmail 24 saat denetimi, üretimin ilk açılışından en az 24 saat sonra; yeni alıcının ilk gerçek uyarıyla doğrulanması)
- **G22.4 (isteğe bağlı)** satırı aşağıdadır; betik bu biçimi yakalamaz (#88, #104), yine de yanıtlanır.
- **G22.4** KARŞILANDI: dış nabız Healthchecks.io; alarm ürün sahibinin kişisel adresine gider (Healthchecks arayüzünde). Süre 5 dk, tolerans 30 dk (B7). C6b'de (2026-12-19) "Savak Live Check" yeşile döndü, iki kez DOWN oldu (son nabız + 35 dk, kişisel adrese e-posta) ve iki kez UP'a döndü; üretim denetimi hiç ping almadı ("C6b — durum"). | KALAN: merge sonrası (#131: ilk üretim yüklemesi, varsayılan yığında `./backups/ops`, ilk gece uykusu DOWN/UP ve 03:00 telafi koşusu)
- **K22.1** KARŞILANDI: yöntem "dump ile manifest aynı anlık görüntüden": kilit → `REPEATABLE READ READ ONLY` → `pg_export_snapshot()` → `pg_dump --snapshot` → aynı işlemde manifest → manifestteki blob listesinden arşiv → COMMIT. ADR-0015 §1. Ölçüm (C3, aşağıda): eski yol yük altında 10/10 düştü, yeni yol 0/10.
- **K22.2** KARŞILANDI: B2 belgeleri (alıntılar aşağıda): gizleme `writeFiles` ile yapılabilir, sürüm silme `deleteFiles` ister, Object Lock silmeyi ve yaşam döngüsü silmesini durdurur. Belgeler kendi içinde çelişkilidir. C5b'de B2 compliance kovasında ölçüldü: ada göre silme silme işareti koyar, sürüm silme ve bütün yapılandırma değişiklikleri sunucu anahtarıyla 403 alır ("C5b — durum").

`docs/ROADMAP.md` Dilim 22 bölümünde (`:280-303`) başka `G…`/`K…` kimliği yoktur.

## Ürün sahibi kararları (2026-12-17)

1. **Saklama:** zamanlanmış koşu yalnız `retention:mark --apply` çalıştırır, `clean` kuru koşar; silme elle kalır (otomatik silme #120'de park). Saklama adımı yalnız yedek **ve** yükleme başarılıysa koşar. Kuru `clean` sayıları yalnız JSON log satırına yazılır (`msg:"ops.retention"`), e-posta gitmez. `mark` hatası yedeği düşürmez ve loga yazılır; AC22.6 anlamında arıza değildir (AC'nin dört koşulu kapalı listedir). ADR-0013 §3 ve PRODUCT R6 ADR-0015'te değişir; RUNBOOK'a elle `clean` önerisi girer (haftada bir, o günün yedeği yüklendikten sonra). Yeni AC gerekmez.
2. **K1 (AC22.4 yorumu):** "yerel SHA256SUMS" = `backups/OFFSITE-SHA256SUMS` (`shasum -c` uyumlu).
3. **K2:** governance, 30 gün. K22.2 deneyleri doğrularsa sınır: "sunucu anahtarı gizleyebilir ve üstüne yazabilir; önceki sürümler Lock süresince korunur".
4. **K3:** nabız yalnız aktif koşul yokken atılır. Bedeli: alarm kırmızıyken makine çökerse ayrı haber gelmez; koşul gecikmeden kapatılır (RUNBOOK, ADR-0015).
5. **K4 (AC22.3 yorumu):** tarama kapsamı depo, `backups/`, `var/`, konteyner dosya sistemleri, ortam değişkenleri ve hacimlerdir. `/Volumes` ve makinenin geri kalanı kapsam dışıdır; USB yalnız tatbikatta takılıdır.
6. **E1 (K4'ün bilinen sınırı):** özel anahtarın ikinci kopyası ve B2 geri yükleme anahtarı Apple Passwords'ta (iCloud Anahtar Zinciri) durur; bu, sunucu olan Mac'in anahtar zincirine de eşitlenir. Tarama anahtar zincirini kapsamaz. Şifreleme depo tarafını korur, makinenin ele geçirilmesini değil.
7. **K5:** 35 satır ve ~45 dosya aşımı, üç kontrol noktasıyla kabul.
8. **E2 (sıra):** C8'den sonra, C9'dan önce `gate-runner` ve `adversarial-reviewer` koşar; bulgular kapanınca C9 canlı kanıtı alınır. `/slice-finish`'in canlı kontrol listesi C9'u tekrar etmez; C9'dan sonra değişen her davranış yeniden kanıtlanır.
9. **E3:** production paketini açan her yer uyarı kanalı ayarını alır: `scripts/restore-drill.sh` `healthz_on` (`:69-88`), `ops` içindeki `restore-check` 6. adımı, smoke, livecheck, varsayılan compose. RUNBOOK'a yükseltme notu girer (Dilim 24 tatbikatı v2.0.0 `.env`'iyle başlar). `ops` yapılandırma hatasında **çıkmaz** (yeniden başlatma döngüsü olmaz): eksik adları bir kez loglar, `ops_state/run.json`'a `config_error` yazar, yedek almadan bekler; `/healthz` ayrıntısı `offsite:"invalid"` gösterir ve bayat yedek koşulu sonunda uyarır. Testi C5'te.
10. **E4:** RUNBOOK dört koşulun her biri için "nasıl kapatılır" adımını yazar; ölü onay e-postası koşulu 72 saate kadar açık kalabilir.
11. **E5:** C5b ve C6b ölçümlerinde B2 anahtarı, Gmail uygulama parolası ve `HEARTBEAT_URL` hiçbir komutun argümanında, çıktısında ya da bu dosyada görünmez; yalnız `.env`'den ortam değişkeni olarak okunur. Ölçümler yalnız ■ DUR noktalarında, `check` ve `test:e2e` koşmazken yapılır.

## Commit sırası ve kontrol noktaları

**Sıra değişikliği (ürün sahibi kararı, 2026-12-17, C5 sonrası):** B2, Gmail ve Healthchecks hesapları sonra hazırlanır. C5b ve C6b canlı ölçümleri, kod commit'leri ve inceleme bittikten sonra birlikte yapılır. Geçerli sıra:

C1 keşif + patch'ler → C2 smoke dosyalarını önce bölme → C3 K22.1 + kilit + ince `backup.sh` + ADR-0015 taslağı → **■ DUR #1** (geçildi) → C4 SMTP TLS + env → C5 `ops` (bitti) → C6 izleme + nabız + `/healthz` (sahte SMTP ve yerel HTTP alıcısıyla) → **■ DUR #2** → C7 smoke/MinIO, CI, livecheck `--ops`, yük, tarama, `restore-offsite` → C8 belgeler → `gate-runner` + `adversarial-reviewer` → **■ DUR #3** (hesaplar) → C5b K22.2 deneyleri (G22.1, K22.2 kapanır) + C6b canlı uyarı/nabız (G22.3, G22.4 kapanır; Gmail 24 saat sayacı başlar) → gerekirse C5b/C6b bulgularına göre düzeltme commit'i (önce kırmızı test) → C9 canlı kanıt (G22.2 ve kalanlar kapanır) → son belge commit'i (ADR-0015 Accepted + ADR-0007/0013/0014 `Durum:` satırları; 2026-12-18 kararı) → `/slice-finish`.

Eski sıra (C5 → C5b → DUR #2 → C6 → C6b → DUR #3 → C7) bu kararla geçersizdir.

## Keşif olguları (`dosya:satır`)

### Yedek
- `scripts/backup.sh:16` varsayılan `postgres://localhost:5432/spendgate_dev`; `:31` git/gh/npx araç denetimi; `:18` `git rev-parse`; `:48-53` `PG_DUMP_CMD` kelime bölünerek çalışır; `:74` manifest `npx tsx` ile; `:94-97` `tar` sonra `find` ile dosya sayısı (canlı depoyla yarışır); `:100-111` git bundle + gh dışa aktarımı; `:114-121` `SHA256SUMS`.
- `src/db/backup-manifest.ts:19` ayrı `postgres(url,{max:1})`; `:21` `REPEATABLE READ READ ONLY`; `pg_export_snapshot`/`--snapshot` yok. Manifest `src/contracts/backup-manifest.ts:9-26`; blob kümesi `file_purged_at IS NULL` (`:45-47`).
- `scripts/pg-env.sh:7-14` şifreli URL'yi reddeder, `:17-30` `PGPASSWORD` ya da `.env` `POSTGRES_PASSWORD`.
- `scripts/restore-drill.sh` (282 satır): `--from <dir>` (`:150-153`), hedef `spendgate_restore_drill` (`:159`), isim korumaları `:38-49`, `INCOMPLETE` reddi `:95-98`, `healthz_on` sabit ortam listesiyle production paketi açar (`:69-88`).
- Testler: `tests/backup-script.test.ts` (145) `backup.sh`'ı `spawnSync` ile koşar; `tests/backup-manifest.test.ts` (107); `tests/restore-drill-fixture.test.ts` (124, `SPENDGATE_DRILL_FIXTURE=1`, allowlist'te).

### Saklama ve kilit
- `src/server/file-lock.ts:10-13` yalnız dosya başına `pg_advisory_xact_lock`. `cleanOrphanFiles` `src/server/file-retention.ts:142-176`; yedekle dışlama yalnız yorum (`src/db/file-retention.ts:11`).
- Blob dosyaları `0o444`, dizinler `0o755` (`src/server/blob-store.ts:41-44`): başka uid salt okur.

### Paketleme ve smoke
- `vite.server.config.ts:13-19` girdileri: `server`, `migrate`, `seed`, `file-retention` (`cert-check` ve manifest yok).
- `Dockerfile:5` `node:26-slim`; çalışma zamanı `USER node`. `postgres:18` (`18.7-1.pgdg13`) ile `node:26-slim` aynı Debian'da (13.8, ölçüldü).
- `docker-compose.yml`: `name: spendgate`; api SMTP sabit Mailpit (`SMTP_HOST: mailpit`, port 1025); depo bind mount `./var/compose/storage` (`:70`); Caddy tek digest'li imaj.
- `docker-compose.smoke.yml`: ağ `internal: true`, adlı `storage` hacmi, `smoke` istemcisi ağ içinde. `scripts/smoke.mjs` (266) `--env-file /dev/null`, yer tutucu ortam, `.env` okunmaz (`:53-72`); `scripts/smoke-livecheck.mjs` (261).
- Zamanlayıcı yok (launchd, cron, döngülü servis aranmadı/bulunmadı); tek zamanlayıcı API içindeki işçi (`src/server/index.ts:57-69`).
- MinIO: `minio/minio`, `minio/mc` (Docker Hub) "pull access denied", `quay.io/minio/*` 401, `ghcr.io/minio/minio` 403 (2026-12-17 ölçüldü). `cgr.dev/chainguard/minio` ve `cgr.dev/chainguard/minio-client` anonim çekilebilir; istemci imajında kabuk yok (giriş noktası `mc`). Bir digest'in `latest` ilerledikten sonra çekilebilir kalıp kalmadığı doğrulanmadı: düşerse smoke açıkça kırmızı olur, digest PR ile güncellenir (RUNBOOK).
- CI (`.github/workflows/ci.yml:81-91`) `smoke` işi: Docker Hub girişi ve imaj önbelleği yok (#113).

### E-posta, izleme, sağlık
- `src/server/email.ts:25-35`: `secure: port === 465`, `requireTLS` yok, loopback denetimi yok. `SMTP_TIMEOUTS` `src/domain/outbox.ts:10-14`.
- `src/server/env.ts` (174): şema `:61-101`, production zorunlu listesi `:149-157`.
- Ölü mektup `isDeadLetter` (`src/domain/outbox.ts:58-69`, ADR-0011 §1). İşçi adım hataları `src/server/worker.ts:35-44`; ardışık tur sayacı yok.
- `/healthz` `{status,db,storage}` (`src/server/ops.ts:30-42`); `tests/healthz.test.ts:33` `toEqual`.
- `src/server/cert-check.ts:34` `--address` doğrudan `tls.connect` `host` alanına gider (`proxy` adı çalışır); çıkış OK 0 / WARN 1 / FAIL 2.
- Uyarı ya da nabız durumu tutan tablo yok; ROADMAP "şema etkisi: yok".

### Bağımlılık adayları (B12)
- `age-encryption` 0.3.1 (npm; age'in TypeScript uygulaması, akış API'si var) ve `@aws-sdk/client-s3` 3.1192.0, tam sürümle sabitlenir.

## K22.2 — B2 belgelerinden alıntılar (2026-12-17)

- https://www.backblaze.com/apidocs/b2-hide-file — "The token must have the `writeFiles` capability."; "Previous versions of the file are still stored."
- https://www.backblaze.com/docs/cloud-storage-application-key-capabilities — `deleteFiles` yalnız `b2_delete_file_version`; `writeFileRetentions`, `bypassGovernance`, `writeBucketRetentions` ayrı yetkilerdir.
- https://www.backblaze.com/apidocs/s3-delete-object — "If no versionId is included in the request, a delete marker will be inserted."; versionId ile "permanently deleted".
- https://www.backblaze.com/docs/cloud-storage-s3-compatible-api-bucket-versions (2023) — ada göre silmede "the most recent version of that file is deleted" (yukarıdakiyle çelişir).
- https://www.backblaze.com/apidocs/b2-delete-file-version — "The delete was not allowed because Object Lock is enabled on the file."
- https://www.backblaze.com/docs/cloud-storage-object-lock — kilit süresi bitmeden silme ya da değişiklik "fails"; compliance kilidi kimse kaldıramaz, governance `bypassGovernance` ister.
- https://www.backblaze.com/docs/cloud-storage-lifecycle-rules — kilitli sürümde "the deletion does not occur".
- https://www.backblaze.com/apidocs/s3-put-object — Object Lock başlıkları listelenir; `x-amz-checksum-sha256` ve `Content-MD5` listede yoktur.
- https://www.backblaze.com/docs/cloud-storage-call-the-s3-compatible-api — uç biçimi `https://s3.<region>.backblazeb2.com`; AB bölgesinin adı belgede yazmaz.

Deneyler (C5b, yalnız sunucu anahtarıyla): (a) ada göre silme, (b) `versionId` ile silme, (c) kilitli ve gizlenmiş sürümün hâlâ indirilebilir olması, (d) yaşam döngüsü, Object Lock yapılandırması, saklama kısaltma ve sürümlemeyi askıya alma isteklerinin reddi; ayrıca PUT'ta `requestChecksumCalculation:"WHEN_REQUIRED"` ve `Content-MD5` gereksinimi.

## C2 — önce bölme (sapma)

İçerik taşıyan bir bölme yapılmadı. Pre-Feature kuralı 300+ satırlık dosyalar içindir: `scripts/smoke.mjs` 266, `scripts/smoke-livecheck.mjs` 261 satır. Dilim 22'nin yeni mantığı zaten yeni dosyalara gider (`scripts/smoke-offsite.mjs`, `scripts/livecheck-env.mjs`, C7). Mevcut ikisine yalnız çağrı satırları eklenir. Ayrıca `smoke.mjs` ağ içindeki istemciye bağlanır (`docker-compose.smoke.yml:35`); yeni bir statik içe aktarma yeni bir bağlama da isterdi.

## C3 — K22.1 ölçümü (2026-12-17)

Ölçüm geçici bir vitest dosyasıyla yapıldı ve commit'lenmedi. Gerçek PostgreSQL 18 (`spendgate_test`) üzerinde, uygulama süreç içinde yazarken `scripts/backup.sh` 10 kez koşuldu. Yazıcı her koşu boyunca durmadan PDF yükledi. Her koşudan sonra `pg_restore` → arşivin açılması → `verifyRestore` yapıldı.

| Yol | Koşu sırasında yükleme | Düşen koşu | Belirti |
|---|---|---|---|
| Eski (`main`): ayrı işlemde manifest, `tar` + `find` sayımı | 820 | **10/10** | `backup: file archive has N files, store has N+1..4` (çıkış 1) |
| Yeni: tek anlık görüntü, manifest listesinden arşiv | 977 | **0/10** | her koşu 0 kodla bitti; geri yükleme 0 farkla doğrulandı |

Kapıdaki kanıt deterministiktir (`tests/backup-snapshot.test.ts`, 6 test): anlık görüntüden sonra commit'lenen belge, defter satırı ve dosya yedekte yoktur ve geri yükleme 0 farkla doğrulanır. Mutasyon denemesinde `--snapshot` kaldırılınca test 9 farkla (`ROW_COUNT` …) düştü. Kilit testlerinin kapsamı:
- yedek kilit doluyken bekleme süresi dolunca `locked` (çıkış 5) döner ve hiçbir şey yazmaz;
- yedeğin kilit bağlantısı `pg_terminate_backend` ile kesilince koşu düşer;
- `clean` (kuru ya da `--apply`) kilit doluyken 4 koduyla çıkar ve hiçbir şey silmez;
- `clean`'in kilit bağlantısı kesilince bir sonraki silmeden önce durur.

`SPENDGATE_DRILL_FIXTURE=1` tatbikatı (`tests/restore-drill-fixture.test.ts`) yeni yolla yeşil.

Bulunan hata (düzeltildi): kilit denetimi (`pg_backend_pid`) tek bağlantılı istemcide, o bağlantıyı tutan işlemin içinden çağrılınca sıraya girip asılı kaldı. İşlem kilidin kendi bağlantısında koştuğu için bu denetim orada gereksizdir; bağlantı düşerse işlem ve COMMIT düşer.

## C4 — sapma (ürün sahibi onayı, 2026-12-17)

- C4'ten sonra production API, `ALERT_SMTP_HOST`, `ALERT_SMTP_FROM` ve `ALERT_EMAIL_TO` ya da `ALERT_CHANNEL=disabled` olmadan açılmaz (E3). Smoke ve livecheck `--env-file /dev/null` ile koşar ve ortamı yalnız `scripts/smoke.mjs` `composeEnv`'den alır (livecheck de aynısını kullanır, `scripts/smoke-livecheck.mjs:221-223`). Bu yüzden plan tablosunda C7'ye ait olan `scripts/smoke.mjs`'e C4'te tek satır girdi: `ALERT_CHANNEL: "disabled"`. C7'de Mailpit uyarı kanalı bu satırın yerini alır. C4'ten sonra `npm run smoke` ve `npm run smoke -- --livecheck up` yeşil kalır. Aynı sapmanın sonucu olarak `tests/smoke.test.ts`'teki K3 ortam allowlist'ine `ALERT_CHANNEL` eklendi.
- `tests/fake-smtp.ts`'e `startPlaintextAuthSmtp` eklendi (yalnız test yardımcısı). Bu sunucu `AUTH` sunar, `STARTTLS` sunmaz ve gelen her satırı kaydeder.
- Varsayılan compose yığını artık `.env`'de `ALERT_*` ya da `ALERT_CHANNEL=disabled` ister. RUNBOOK yükseltme notu C8'de yazılır (E3).

## C5 — sapma (ürün sahibi onayı, 2026-12-17)

- `restore-check` (AC22.5; ADR-0007 §10'un altı adımı) C5'te değil, kırmızı smoke-offsite testiyle birlikte C7'de `src/db/ops-run.ts`'e girer. Gerekçe: C5 test listesinde onun testi yok; C5'te yazılırsa test olmadan kod girerdi. C5'te `offsite.ts` çözme fonksiyonunu ve AC22.3 testini taşır.
- Nabız (`HEARTBEAT_URL`) plan tablosuna göre C6'dadır; C5'teki `ops` koşusu durum dosyalarıyla biter.
- **Parça 4 sapması (ürün sahibi onayı, 2026-12-17):** smoke ve livecheck, `docker-compose.yml`'in üstüne bindirilir; `ops` servisi oraya kendiliğinden girer. Override olmadan `up --build` yereldeki `spendgate-ops:2.0.0` etiketinin üstüne yazar ve `ops` makinedeki `./var/compose/storage` ile `./backups`'ı bağlar (Docker yoksa yaratır). Bu yüzden C7'nin üç dosyasına parça 4'te yalnız şunlar girer: `docker-compose.smoke.yml` ve `docker-compose.livecheck.yml`'de `ops` için `image: spendgate-ops:smoke` ve `volumes: !override` ile yalnız proje içi adlı hacimler (`storage` salt okunur, `ops_state`, `backups`; makineden yol bağlanmaz); `tests/smoke.test.ts`'te iki yığın için bunun denetimi, önce kırmızı. Smoke'ta `BACKUP_*` olmadığı için `ops` E3 gereği `config_error`'da bekler; MinIO ve tam yol C7'dedir.
- **Parça 4 dosya listesi (tam):** `Dockerfile` (`ops` aşaması `runtime`'dan önce, varsayılan hedef değişmez; plandaki iki digest, uid 999, `ENTRYPOINT` sıfırlanır), `docker-compose.yml` (`ops` servisi, port yok, `ops_state` hacmi, depo salt okunur, `BACKUP_*` `${…:-}`), `docker-compose.smoke.yml`, `docker-compose.livecheck.yml`, `vite.server.config.ts` (`ops-run`, `cert-check`, `backup-manifest` girdileri), `tests/compose.test.ts`, `tests/smoke.test.ts`.
- **Not (parça 4): `volumes: !override` Compose sürümü.** `!override` ve `!reset` Compose'un yeni sürümlerini ister. Yerel: `docker compose version` → `v5.5.0` (2026-12-17). İki override dosyası `api` için `!override`'ı zaten kullanıyor ve CI `smoke` işi (`ubuntu-latest`) bununla yeşil; yine de parça 4'te CI runner'ının `docker compose version` çıktısı smoke işinin logundan denetlenir. Desteklenmiyorsa başka yol seçilir ve ürün sahibine sorulur.
- **Açık iş (C7): `restore-offsite` ve çok satırlı `OFFSITE-SHA256SUMS`.** Şifreli kap yüklemeden sonra yerelde durmaz, ama `backups/OFFSITE-SHA256SUMS` her yüklenen yedek için bir satır taşır. İndirilen tek dosya bu listeyle doğrulanırken öbür satırların dosyaları eksik olduğu için doğrulama düşmemelidir: yalnız `<stamp>.tar.age` satırı seçilip denetlenmeli (ör. `grep` ile tek satır → `shasum -a 256 -c -`), satır yoksa açıkça hata verilmelidir. Testi C7'de smoke-offsite ile.

- **Parça 4 sapması: dördüncü paket girdisi `backup-snapshot` (ürün sahibi onayı, 2026-12-17).** `src/db/backup-snapshot.ts:203` `import.meta.url === file://argv[1]` ile CLI'sini koşar. Girdi değilken Vite onu `ops-run.mjs`'nin içine gömdü; denetim `ops-run.mjs`'yi gördü ve `ops` her açılışta `usage: backup-snapshot …` basıp `process.exitCode = 2` yazdı (üç argümanla ikinci bir yedek koşusu başlardı). Düzeltme: `vite.server.config.ts`'e dördüncü girdi; kaynak ve `backup.sh` değişmez, plandaki "üç yeni `.mjs`" dört olur. Kalıcı kapı `tests/server-bundle-entries.test.ts`: girdilerden göreli import'larla ulaşılan ve bu denetimi taşıyan her modül kendi girdisidir. Yalnız `tsx` ile koşan ve hiçbir girdiden ulaşılmayan `seed.ts`, `seed-demo.ts`, `dev-dead-approval.ts` kapsam dışıdır (kendi URL'lerini korurlar). Test girdi yokken `["src/db/backup-snapshot.ts"]` farkıyla kırmızı, girdiyle yeşil koşuldu. Probe imajında (`--network none`, yapılandırmasız) `usage: backup-snapshot` satırı önce 1, sonra 0.
- **Parça 4 notu: `libatomic.so.1`.** `node:26-slim` ikilisi `postgres:18` imajında olmayan `libatomic.so.1`'i ister (`ldd /usr/local/bin/node`, tek eksik; 2026-12-17). `apt` kullanılmadı: aynı sabit node digest'inden `COPY --from=ops-node /usr/lib/*-linux-gnu/libatomic.so.1* /usr/lib/` (her mimaride). İmajda `ldd` eksik sayısı 0, `node --version` v26.15.0.
- **Parça 4 hatası (düzeltildi): paylaşılan depo hacminin sahibi.** `0e80abf` sonrası ilk `npm run smoke` kırmızıydı: `/healthz` 120 sn boyunca 503 (`storage:false`). Compose `ops` ile `api`'yi paralel yaratır; boş adlı `storage` hacmi önce `ops` imajından dolunca `/app/var/storage` `999:999 755` oldu ve api (`node`, uid 1000) yazamadı (livecheck'te `stat` ile görüldü). Varsayılan yığın bind mount kullandığı için etkilenmez. Düzeltme: `ops` aşaması `/app/var/storage`'ı `1000:1000` yapar, 999'a yalnız `ops` ve `backups` gider. Kapı `tests/compose.test.ts` ("gives the store mount point the API's owner"), önce kırmızı koşuldu. Ardından `npm run smoke` yeşil (`smoke: OK`); `--livecheck up` 0, `/healthz` `{"status":"ok","db":true,"storage":true}`, depo `1000:1000`; `--livecheck down` 0, proje kaynağı kalmadı. Her iki yığında `ops`: `spendgate-ops:smoke`, uid 999, `restart=unless-stopped`, yeniden başlatma 0, `run.json` `config_error` (eksik adlar yalnız adıyla), bağlamalar yalnız proje hacimleri (`storage` salt okunur, `ops_state`, `backups`); makineden yol yok. İmajın `VOLUME /var/lib/postgresql` mirası anonim bir hacim ekler (#121).
- **Açık iş (C8): digest güncellemede `ldd` denetimi.** RUNBOOK "imaj digest'i güncelleme" adımına: `postgres` ya da `node` digest'i değişince `docker build --target ops -t spendgate-ops:probe .` ve `docker run --rm --entrypoint "" spendgate-ops:probe sh -c 'ldd /usr/local/bin/node | grep "not found"'` boş olmalı; değilse eksik kütüphane aynı node digest'inden kopyalanır.

## C5 — durum (devir, 2026-12-17)

C4 `344d6a0` ile kapandı (tam kapı yeşil; `drill:restore`, `smoke` ve `--livecheck up/down` elle doğrulandı). C5 bağlam sınırı (%55) yüzünden yarıda kaldı ve WIP commit'iyle (`SPENDGATE_WIP=1`, yalnız `check:fast`) park edildi.

Bitenler:
- `package.json`/`package-lock.json`: `age-encryption` 0.3.1 ve `@aws-sdk/client-s3` 3.1192.0, tam sürümle (B12). Henüz hiçbir kod kullanmıyor; Knip bu yüzden tam kapıda düşer.
- `src/domain/backup-policy.ts`: `isDue` (60 sn tur, günlük slot `dailyAt` + `timeZone`, 24 saatlik telafi, başarısız telafi 1 saatte bir) ve `selectLocalPrune` (AC22.9). Saat dilimi `Intl.DateTimeFormat` ile hesaplanır; `new Date(` yoktur, `check-boundaries` yeşildir.
- `tests/backup-policy.test.ts`: 10 test yeşil (B6 saat sıçraması: 02:59'dan ertesi gün 09:00'a tek telafi koşusu; aynı gün 03:01'de koşu yok; `keep=0` ve daha yeni başarısız ya da `INCOMPLETE` yedekler varken en son başarılı yedek seçilmez).
- **Sıra ihlali:** bu dosyada kod, testin kırmızısı koşulmadan yazıldı. Telafi olarak iki mutasyon kanıtı alındı ve ikisi de geri alındı: `selectLocalPrune` en son başarılıyı korumayınca 2 test düştü; `isDue` slot karşılaştırması 24 saat kaydırılınca 1 test düştü.

Kalanlar: `src/db/offsite.ts` + `tests/offsite.test.ts`; `src/db/ops-run.ts` + `tests/ops-run.test.ts`; `Dockerfile` `ops` aşaması; `docker-compose.yml` `ops` servisi ve `ops_state` hacmi; `vite.server.config.ts` girdileri (`ops-run`, `cert-check`, `backup-manifest`).

**C5 parça 2 (`offsite.ts`, 2026-12-17):** `tests/offsite.test.ts` önce kırmızı koşuldu (modül yok), sonra 14 test yeşil. Ürün sahibinin istediği ek test: sonu kesilmiş kapta çözme düşer ve hedefe hiçbir şey çıkmaz. Mutasyonlar (geri alındı): şifreleme atlanınca AC22.2'nin 2 testi düştü; çözülen akış doğrulanmadan hedefe açılınca yalnız yarım kap testi düştü (yanlış anahtar başlıkta reddedilir, kısmi çıktıyı yalnız bu test yakalar). Knip testteki içe aktarımı kullanım saydığı için parça 2 tek başına geçti; kullanılmayan dört dışa aktarım (`CATCH_UP_AFTER_MS`, `RETRY_AFTER_MS`, `OffsiteVersion`, `PutMeta`) modül içine alındı. S3 PUT'u yerel bir HTTP sunucusunda sınandı: yol biçimi, `x-amz-content-sha256` = kap SHA-256'sı (SigV4 imzalı gövde), `x-amz-meta-sha256`/`stamp`, kilit, checksum ve `Content-MD5` başlığı yok.

**C5 parça 3 (`ops-run.ts`, 2026-12-17):** `tests/ops-run.test.ts` (8 test, gerçek `spendgate_test`, sahte depo portu) önce kırmızı koşuldu (modül yok), sonra yeşil. Adım sırası `msg:"ops.step"` satırlarından okunur. Mutasyonlar (geri alındı): yükleme düştüğünde de budama ve `mark` koşunca "yükleme düşer" testi düştü; `INCOMPLETE` yüklenince "INCOMPLETE yüklenmez" testi düştü. Uygulama ayrıntıları: durum dizini `OPS_STATE_DIR` (varsayılan `var/ops`); saat dilimi sabit `Europe/Istanbul`, `BACKUP_DAILY_AT` varsayılanı `03:00`; yerel "başarılı yedek" = `SHA256SUMS` var, `INCOMPLETE` yok; budama yalnız başarılı koşuda (dış depo düşükken yerel kopyalar silinmez); `cert-check` her koşuda, yedek düşse de koşar; şifreli kap yalnız yükleme süresince `BACKUP_OUT_DIR/.<stamp>.tar.age` olarak durur. E3: `opsMain` eksik adları bir kez loglar (değer asla), `run.json`'a `config_error` yazar, 60 sn uykuyla bekler ve çıkmaz.

**C6 parça 1 (`src/domain/monitor.ts`, 2026-12-17):** `tests/monitor.test.ts` önce kırmızı koşuldu (modül yok), sonra 11 test yeşil. Saf kararlar: dört koşul (`activeConditions`; bayat yedek hiç başarılı yedek yoksa izlemenin açılışından sayılır, 1 saatten yeni `running` kaydı erteler; sertifika sonucu 48 saatten eskiyse değerlendirilmez), bastırma (`planAlerts`; kimlik yalnız gönderim başarılı olunca eklenir, kapanan koşul unutulur), nabız (`shouldBeat`; `ALERT_CHANNEL=disabled` iken SMTP şartı yok) ve yoklama geri çekilmesi (`nextProbeAt`). Zaman `Date` olarak verilir (`.claude/rules/domain.md`). Mutasyonlar (geri alındı): kapanan koşulu unutmayınca "yeniden çıkarsa yeni e-posta" testi, `running` ertelemesi kaldırılınca B6 testi düştü. Kabuk (parça 2): `src/server/monitor.ts`, `worker.ts` sayacı, `index.ts`, `/healthz`.

### Kalan C5 için bölme önerisi (her parça tam kapıdan, Knip dahil, tek başına geçer)

Knip `tests/**` dosyalarını proje sayar: testten içe aktarılan dışa aktarım "kullanılmış"tır. Her parça, yeni dışa aktarımlarını ve bağımlılıklarını kendi testinden kullanır.

1. **C5 parça 2 — `offsite.ts`** (WIP commit'in üstüne; parça 2'nin commit'i WIP'i de taşıyan ilk yeşil commit olur). Önce kırmızı `tests/offsite.test.ts`: AC22.2 (şifreli kabın baytları `age-encryption.org/v1` ile başlar, düz metin işaretleri `PGDMP` ve manifest anahtarları geçmez), AC22.3 (yanlış anahtarla ya da anahtarsız çözme hata verir ve hedef dizine hiçbir dosya çıkmaz; çözme önce geçici dosyaya, başarıdan sonra açılır), sahte depo portuyla yükleme (`x-amz-meta-sha256`/`stamp`, liste yanıtında boyut ve `versionId` denetimi, `OFFSITE-SHA256SUMS` satırı ve `<stamp>.offsite.json`), S3 adaptörünün ağsız yapılandırması (`forcePathStyle`, uç ve bölge yalnız yapılandırmadan, `requestChecksumCalculation:"WHEN_REQUIRED"`). Böylece iki bağımlılık da kullanılmış olur. Ardından `src/db/offsite.ts`: age akışı (X25519, testte `generateX25519Identity`), paketleme (`tar` ile beş dosya), `OffsiteStore` portu ve S3 uygulaması.
2. **C5 parça 3 — `ops-run.ts`** Önce kırmızı `tests/ops-run.test.ts`, gerçek `spendgate_test` ve sahte depo portuyla: tek koşunun adım sırası (yedek → `build-info.json` + `SHA256SUMS` → doğrulama → şifreleme → yükleme → yerel budama → `mark --apply` → kuru `clean` → `cert-check` → durum dosyaları); yükleme düşünce koşu başarısızdır ve `mark` çalışmaz; `INCOMPLETE` (3) ve kilit zaman aşımı (5) yüklenmez; E3: eksik yapılandırmada çıkmaz, adları bir kez basar, `ops_state/run.json`'a `config_error` yazar, yedek almaz; `BACKUP_OFFSITE=disabled` ile yalnız yerel yedek; `running` kaydı yazılır (B6'nın izleme tarafı C6'dadır). Zamanlayıcı döngüsü `isDue` ile 60 sn'de bir. `backup-policy.ts` dışa aktarımları burada üretim kodunca da kullanılır.
3. **C5 parça 4 — paketleme**: `vite.server.config.ts` girdileri, `Dockerfile` `ops` aşaması (planın iki digest'i, uid 999; SHA-256 düğümde hesaplanır, imajda `shasum` gerekmez), `docker-compose.yml` `ops` servisi (port yok, `ops_state` hacmi, depo salt okunur, `BACKUP_*` `.env`'den `${…:-}`). Kırmızı test: `tests/compose.test.ts`'e `ops` servisinin port yayınlamadığı, depoyu salt okunur bağladığı ve `ops_state` hacmini kullandığı denetimi. Doğrulama: `npm run build:server` üç yeni `.mjs` üretir; `npm run smoke` yeşil kalır. Smoke'ta `BACKUP_*` olmadığı için `ops` E3 gereği `config_error`'da bekler; MinIO ile tam yol C7'dedir.

Parça 3 ve 4 bağlam elverirse tek oturumda birleşebilir. Her parçadan sonra temiz durulabilir.

## C6 — sapma (ürün sahibi onayı, 2026-12-17)

- **Compose bağlantıları (rev. 1'de vardı, C6 dosya listesinde eksikti).** C6 parça 2'de `docker-compose.yml`'de api `ops_state:/app/var/ops:ro` (ops'un `run.json` ve `cert.json`'ı) ve yazılabilir `monitor_state:/app/var/monitor` (bastırma durumu, B9) alır; `monitor_state` üst düzey hacimdir. `docker-compose.smoke.yml` ve `docker-compose.livecheck.yml`'de api aynı iki bağlantıyı yalnız proje içi adlı hacimlerle alır (`volumes: !override`, depo dahil); makineden yol bağlanmaz. Önce kırmızı: `tests/compose.test.ts` (varsayılan yığında api'nin iki bağlantısı, salt okunurluk ve hacim tanımı) ve `tests/smoke.test.ts` (iki yığında api bağlantılarının hepsi `type: "volume"`, beklenen üç hedefle).
- **Bayat yedek sayacının başlangıcı kalıcıdır.** Parça 1'deki "izlemenin açılışı" api her yeniden başladığında sıfırlanıyordu: api 26 saatten sık yeniden başlarsa, hiç başarılı yedek yokken (ör. `ops` `config_error`'da) uyarı hiç gelmezdi. Düzeltme: kabuk ilk açılışta başlangıç zamanını `monitor_state`'e bir kez yazar ve yeniden başlatmada okur, üstüne yazmaz; `src/domain/monitor.ts` saf kalır ve bu değeri `startedAt` girdisi olarak alır. Önce kırmızı test (kabuk, gerçek geçici durum dizini): hiç başarılı yedek yokken izleme 25 saat arayla iki kez yeniden başlar; toplam 26 saat geçince `stale_backup` e-postası gelir.
- **C6 parça 2 tam dosya listesi:** `src/server/monitor.ts` (yeni: girdileri okur, uyarı gönderir, bastırma ve başlangıç zamanını `monitor_state`'e yazar, nabız, SMTP yoklaması), `src/server/worker.ts` (ardışık hatalı tur sayacı), `src/server/index.ts` (izleme turu, açılış logu "external heartbeat: none|configured"), `src/server/ops.ts` (`/healthz` `heartbeat`, `alerts`, `offsite`), `src/server/env.ts` (`HEARTBEAT_URL`, `MONITOR_INTERVAL_MS`, `ALERT_SMTP_PROBE_MS`, `BACKUP_MAX_AGE_HOURS`, `MONITOR_WORKER_FAILED_TOURS`, `OPS_STATE_DIR`, `MONITOR_STATE_DIR`), `docker-compose.yml`, `docker-compose.smoke.yml`, `docker-compose.livecheck.yml`, `tests/monitor.test.ts` (350 satırı aşarsa kabuk testleri `tests/monitor-shell.test.ts`'e ayrılır), `tests/healthz.test.ts`, `tests/env.test.ts`, `tests/compose.test.ts`, `tests/smoke.test.ts`, `.env.example` (yeni adlar, değersiz). Başka dosya gerekirse uygulamadan önce sorulur.
- **Parça 2 sapması: `src/server/app.ts` ve `tests/worker.test.ts` (ürün sahibi onayı, 2026-12-17).** `healthRoutes` `createApp` içinde kurulur; `/healthz` alanları için `createApp` isteğe bağlı yedinci parametre `health` alır ve `healthRoutes`'a iletir. Production yolu (`index.ts`) değeri env'den `healthDetail(env)` ile geçirir; varsayılan (`heartbeat:"none"`, `alerts:"disabled"`, `offsite:"unknown"`) yalnız testlerin eski çağrıları içindir. Kanıt testleri `tests/healthz.test.ts`'te: (1) `ALERT_*` ve `HEARTBEAT_URL` dolu production env'iyle `healthDetail` → `/healthz` `configured`/`configured`, yanıtta URL ve adres yok; (2) `offsite` dört değer: başarılı koşu (`offsite:"configured"`) → `configured`, `BACKUP_OFFSITE=disabled` koşusu → `disabled`, `config_error` → `invalid`, dosya yok ya da okunamıyor/bozuk → `unknown`; (3) bu alanlar durum kodunu değiştirmez, 200/503 yalnız db ve depoya bağlıdır (ADR-0007 §5). İşçi sayacının testi `tests/worker.test.ts`'e girdi (sayaç `worker.ts`'te olduğu için).
- **Parça 2 sapması: `Dockerfile` (ürün sahibi onayı, 2026-12-17).** Boş adlı hacim, bağlama noktasının sahibini onu ilk bağlayan imajdan alır; imajda nokta yoksa root olur. `monitor_state` (`/app/var/monitor`) yalnız api'ye bağlanır, runtime aşaması onu `node` sahipliğinde yaratır. `ops_state` (`/app/var/ops`) artık iki konteynere bağlanır (`ops` 999 yazar, api salt okur) ve compose ikisini paralel yaratır: runtime aşaması da `/app/var/ops`'u `999` sahipliğinde yaratır, iki imaj aynı nokta için aynı sahibi verir (depo hacmindeki `f15ee4b` hatasının ters yönü). Kalıcı kapı `tests/compose.test.ts`: üç yığında (varsayılan, smoke, livecheck) paylaşılan her adlı hacim için, o hacmi bağlayan bütün proje imajlarında bağlama noktasının Dockerfile'daki sahibi aynıdır ve nokta imajda vardır; önce kırmızı. Canlıda smoke ve livecheck'te iki hacmin sahibi `stat` ile, `ops`'un `run.json` yazdığı ve api'nin okuduğu (`/healthz` `offsite`) görülür.
- **Ek test (ürün sahibi isteği):** `monitor_state`'teki başlangıç kaydı bozuksa (JSON değil ya da geçersiz tarih) veya yazılamıyorsa izleme çökmez; tur hatası sayılır, nabız atılmaz, log `describeError` biçiminde yalnız sınıf adını (ve varsa kısa `code=`) taşır; bozuk dosya değiştirilmez, sayaç sıfırlanmaz.

## C6 — durum (2026-12-17, ■ DUR #2)

C6 parça 2 `a888f2e` ile kapandı. Tam kapı elle ve pre-commit'te yeşil: 1362 geçti, 1 atlandı (allowlist), `check-skips` OK.

**Test sırası:** önce kırmızı koşulan testler şunlardı: kalıcı başlangıç (modül yok), işçi sayacı (`failedTours is not a function`), env (4 test), `/healthz` (6 test), compose ve smoke (9 test; Dockerfile'dan önce sahiplik testi tek başına `ops_state in api: null` ile düştü). Kabuktaki AC22.6, B9 ve AC22.7 testleri ise kodun ardından yazıldı (davranış ilk testin uygulamasıyla geldi). Telafi olarak alınan mutasyonların hepsi geri alındı:
- bastırma dosyaya yazılmayınca 2 test düştü;
- gönderilemeyen koşul bastırılmış sayılınca B9 testi düştü;
- yoklama geri çekilmesi kaldırılınca nabız testi düştü;
- başlangıç kaydı her açılışta yeniden yazılınca 2 test düştü;
- runtime'daki `chown 999:999 /app/var/ops` kaldırılınca üç yığında sahiplik testi düştü.

**Log biçimi:** bozuk başlangıç kaydında `err` yalnız `SyntaxError` ya da `CorruptStateError`. Yazılamayan dizinde `describeError` (AC20.2) kısa kodu ekler: `Error code=ENOTDIR`. Yol ve içerik loga girmez.

**Canlı (2026-12-17, `check` koşmazken):** `npm run smoke` iki kez `smoke: OK`. İkinci koşu, yığın ayaktayken `stat` almak için yapıldı. `--livecheck up` 0, `--livecheck down` 0; ardından proje konteyneri ve hacmi 0.

- `/healthz` (smoke ve livecheck'te aynı), 200: `{"status":"ok","db":true,"storage":true,"heartbeat":"none","alerts":"disabled","offsite":"invalid"}`.
- Api açılış logu: `{"level":"info","msg":"external heartbeat: none"}`. `monitor tour failed` satırı yok.

| Bağlama noktası | api (uid 1000) | ops (uid 999) |
|---|---|---|
| `/app/var/ops` (`ops_state`) | `999:999 755`, salt okunur | `999:999 755` |
| `/app/var/ops/run.json` | `999:999 644` | — |
| `/app/var/monitor` (`monitor_state`) | `1000:1000 755` | bağlı değil |
| `/app/var/storage` (`storage`) | `1000:1000 755` | `1000:1000 755`, salt okunur |

- `ops` `run.json`'ı yazar: `status:"config_error"`, `lastSuccessAt:null`, `missing` altı `BACKUP_*` adıyla, değer yok. Api okur (`offsite:"invalid"`).
- Api `monitor_state/started.json`'ı yazar: `{"startedAt":"2026-12-17T17:41:42.056Z"}`.
- `api` ve `ops`: `restarts=0`, `status=running`.

**Açık iş (C7, ürün sahibi isteği):** `ALERT_CHANNEL=disabled` iken de bir koşul yalnız ilk çıktığında bir kez loglanmalı (aynı bastırma kuralı: koşul kapanınca unutulur, yeniden çıkınca yine bir kez). Bugün `src/server/monitor.ts` aktif koşulları her turda `monitor conditions` satırıyla yazıyor: dev'de yedek olmadığı için 26 saat sonra 5 dakikada bir uyarı satırı çıkıyor. Önce kırmızı test: kanal kapalı, `stale_backup` aktif, üç tur → tek log satırı; kapanıp yeniden çıkınca ikinci satır; yeniden başlatmadan sonra yine satır yok.

### C7 bölmesi (ürün sahibi onayı, 2026-12-17: dört parça ve parça 2'deki `restore-check.ts` sapması)

Her parça tam kapıdan tek başına geçer ve temiz bir devir durağıdır. Her parçada yeni dışa aktarımlar kendi testinden kullanılır (Knip).

1. **C7 parça 1: izleme logu ve smoke uyarı kanalı.**
   - Önce yalnız taşıma: `tests/monitor.test.ts` 331 satır, kabuk testleri `tests/monitor-shell.test.ts`'e taşınır (sapmadaki "350'yi aşarsa" kuralı; içerik değişmez, yeşil kalır).
   - Ardından yukarıdaki açık işin kırmızı testi ve `src/server/monitor.ts` düzeltmesi.
   - C4 sapmasındaki geçici `ALERT_CHANNEL: "disabled"` satırı smoke'ta Mailpit uyarı kanalıyla değişir (`ALERT_SMTP_HOST=mailpit`, `ALERT_EMAIL_TO=ops@smoke.local`, `ALERT_SMTP_ALLOW_PLAINTEXT=true`, kimlik yok). Livecheck `--ops` olmadan açıkça `ALERT_CHANNEL=disabled` kalır.
   - Testler: `tests/smoke.test.ts` (K3 allowlist'i, iki yığının kanalı).
   - Durak: tam kapı + `npm run smoke` (`/healthz` `alerts:"configured"`).
2. **C7 parça 2: `restore-check` (AC22.5) ve `restore-offsite`.**
   - **`restore-check`'in altı adımı bu parçadadır.** Adımlar: `shasum -c`, `pg_restore`, arşiv, manifest doğrulaması, migration kapısı, production paketi 3300'de `/healthz` 200.
   - **Sapma önerisi:** C5 notu "`src/db/ops-run.ts`'e girer" diyordu. Ama `ops-run.ts` 331 satır ve Pre-Feature kuralı 300+ dosyaya ekleme yapmadan önce bölmeyi ister. Bu yüzden adımlar ayrı bir `src/db/restore-check.ts`'e girer; `ops-run.ts` yalnız onu çağırır. Ek olarak `vite.server.config.ts` girdisi ve `tests/server-bundle-entries.test.ts` yeşil kalır.
   - **`restore-offsite`'ın tek satır özet denetimi (C5 açık işi) de bu parçadadır**, `scripts/restore-offsite.sh`'te: `<stamp>.tar.age` satırı seçilir → `shasum -a 256 -c -`, satır yoksa açık hata.
   - Önce kırmızı testler:
     - `tests/restore-check.test.ts`: gerçek `spendgate_test`, sahte depo portu, adım sırası ve her adımın düşüşü.
     - `tests/restore-offsite.test.ts`: çok satırlı `OFFSITE-SHA256SUMS`, öbür satırların dosyaları eksikken geçer, satır yoksa ve özet uymazsa sıfırdan farklı kod. Ağ yok, age ile üretilmiş fixture.
   - Durak: tam kapı + `npm run drill:restore`.
3. **C7 parça 3: smoke-offsite, MinIO ve CI.**
   - `docker-compose.smoke.yml`: MinIO ve `mc` kurulumu (B14 digest'leri). Kök kimlikle `mc retention set --default GOVERNANCE 1d`; yazıcı politikasında yaşam döngüsü, kilit, saklama ve sürümleme eylemleri yoktur.
   - `scripts/smoke-offsite.mjs`; `scripts/smoke.mjs`'e yalnız çağrı satırları.
   - Smoke-offsite'ın kapsadıkları:
     - AC22.2: MinIO'daki nesne şifreli;
     - AC22.4: silme denemelerinden sonra önceki sürüm indirilebilir, sürüm silme ve yazıcı yönetim eylemleri reddedilir;
     - AC22.5: `backups` bağlanmamış temiz konteynerde `restore-check`, age anahtarı her koşuda yeni;
     - AC22.9: başarısız koşu "current" sürümü değiştirmez.
   - `.github/workflows/ci.yml`: `docker/login-action` commit SHA'sıyla, sır yoksa adım atlanır.
   - Testler: `tests/smoke.test.ts`, `tests/compose.test.ts`, `tests/check-ports.test.ts` (gerekirse).
   - Durak: tam kapı + `npm run smoke`. CI runner'ının `docker compose version` denetimi (C5 parça 4 notu) PR'da smoke işinin logundan yapılır.
4. **C7 parça 4: livecheck `--ops`, tarama ve yük.**
   - `scripts/livecheck-env.mjs`: `.env`'den yalnız allowlist; tek değer eksikse kalkmadan adları basar ve durur.
   - `scripts/smoke-livecheck.mjs` `--ops`; `docker-compose.livecheck*.yml` (`--tls --ops` için `root.crt` bağlantısı, B17).
   - `scripts/secret-scan.mjs` + `tests/secret-scan.test.ts` (AC22.3, K4: özel anahtar deseni ve düz yedek içi, rapor yalnız adla).
   - `scripts/load-xml.mjs`.
   - Önce kırmızı: `tests/smoke.test.ts` (`--ops` eksik allowlist'te durur), `tests/secret-scan.test.ts`.
   - Durak: tam kapı + `--livecheck up/down` (`--ops` olmadan). `--ops` ile canlı kalkış hesaplar hazır olunca, ■ DUR #3'ten sonra C9'dadır.

Parça 1 ile 2 birbirinden bağımsızdır; 3, 2'nin `restore-check`'ini ister; 4, 3'ün MinIO'suna bağlı değildir.

## C7 — sapma

- **Parça 1: Mailpit uyarı kanalı smoke override'ında.** Plan, kanalı `scripts/smoke.mjs` `composeEnv`'e koyuyordu. Ancak varsayılan compose `ALERT_SMTP_ALLOW_PLAINTEXT`'i api'ye geçirmiyor ve Mailpit bu adı ister. Varsayılan yığına yeni bir ayar eklememek için değerler `docker-compose.smoke.yml`'de api ortamına sabit yazıldı. Bu dosya C7 listesinde var ve parça 1'e çekildi. Mailpit'in `SMTP_ALLOW_PLAINTEXT`'i de varsayılan compose'da aynı biçimde sabittir. `composeEnv` yalnız yığının `env` alanını ekler: livecheck `ALERT_CHANNEL=disabled`, smoke hiçbir `ALERT_*` almaz. Testte livecheck ortamı görülebilsin diye `scripts/smoke.mjs --plan [smoke|livecheck]` eklendi.

- **Parça 2'nin bölümü ve `restore-check`'in yeri.** Parça 2 iki commit'tir:
  - 2a: `restore-check`.
  - 2b: `scripts/restore-offsite.sh`.

  `restore-check` özel age anahtarını ister, sunucuda ise yalnız alıcı durur (ADR-0015 §4). Bu yüzden `ops`'un günlük koşusuna girmez ve `src/db/ops-run.ts` değişmez. Onaylı sapmadaki "ops-run yalnız onu çağırır" ifadesi bu nedenle uygulanmadı. `restore-check` ayrı bir CLI olur ve CI'da temiz bir `ops` konteynerinde, her koşuda yeni üretilen anahtarla koşar. CLI'si, `vite.server.config.ts` girdisi ve okuma anahtarının yapılandırması parça 3'e kayar; onları çağıran ve sınayan smoke-offsite oradadır. Parça 2a'da modülün ana-modül denetimi yoktur, bu yüzden girdi de gerekmez (`tests/server-bundle-entries.test.ts` yeşil).
- **Parça 2a'daki ek dosyalar:**
  - `src/db/offsite.ts`: `OffsiteReader` portu ve `s3Reader` (HEAD + GET, aynı `versionId`); `sha256File` dışa aktarıldı.
  - `src/db/backup-snapshot.ts`: `splitPassword` dışa aktarıldı; parola `pg_restore`'a da `PGPASSWORD` ile gider.
  - Testlerin hepsi `tests/restore-check.test.ts`'te.
- **Parça 2b: `restore-offsite`.**
  - **İndirme.** `scripts/restore-offsite.sh` indirmeyi `npm run offsite:fetch` (`package.json`, `tsx src/db/restore-offsite.ts`) ile yapar. Bu betiğin bir gerekçesi de Knip'in, yalnız bash'ten çağrılan dosyayı ancak `package.json` betiği olunca görmesidir (yeni dosya; yalnız kişinin makinesinde koşar, imaja girmez). Bu dosya 2a'nın `s3Reader`'ını ve meta denetimini (`checkMeta`, `restore-check.ts`'ten dışa aktarıldı) kullanır.
  - **Okuma anahtarı.** `RESTORE_S3_*` adlarıyla yalnız kabuktan okunur, `.env`'den okunmaz. Eksik adlar yalnız adıyla basılır.
  - **`restore-drill`.** Betik `restore-drill.sh --from`'u kendisi çalıştırmaz, komutu basar. Tatbikat parolayı `PGPASSWORD`'den ya da `.env`'den okur, hedefi de `spendgate_restore_drill`'dir; ikinci adımı kişi çalıştırır (RUNBOOK, C8). Manifest doğrulaması orada yapılır.
  - **Stok `age`.** Bu makinede ve CI'da kurulu değil (G22.2'de kurulacak). Test, betiği değiştirmeden PATH'in önüne `age-encryption` ile yazılmış, aynı `-d -i -o` arayüzlü bir taklit koyar. Stok `age` ile birlikte çalışma C9'da kanıtlanır.
- **Parça 3: smoke-offsite'ın kuruluşu.**
  - **Dosyalar.** Ağ içindeki denetimler ayrı bir dosyadadır: `scripts/smoke-offsite-client.mjs`. Bu dosya temiz bir `ops` konteynerinde (`offsite-check`, `backups` hacmi yok) `/app`'te koşar, paketin kendi `node_modules`'ını kullanır. Host tarafı `scripts/smoke-offsite.mjs`'tir; `smoke.mjs` onu dinamik olarak içe aktarır, böylece ağ içindeki smoke istemcisi onu hiç yüklemez. MinIO politikaları `scripts/minio/{writer,reader}-policy.json`'dadır. Statik testler, `smoke.test.ts` sınıra yaklaştığı için yeni `tests/smoke-offsite.test.ts`'tedir.
  - **`restore-check` CLI'si.** `src/db/restore-check.ts`'in sonundadır; `vite.server.config.ts`'te girdidir. Okuma anahtarının ortam yapılandırması `offsite.ts` `restoreReaderFromEnv`'dedir ve `restore-offsite.ts` ile paylaşılır.
  - **age anahtarı.** Her koşuda `ops` imajında üretilir (CI'da host'ta `npm ci` yok). Özel anahtar host sürecinin belleğinde kalır ve `compose run -e` ile ad olarak geçer; logda `AGE-SECRET-KEY` ve `age1` sayısı 0'dır.
  - **AC22.9.** Zorlanmış başarısız koşu, paketteki `runOnce`'ın istemciden yanlış yazıcı sırrıyla çağrılmasıdır; `ops`'a yeni bayrak eklenmedi.
  - **MinIO farkı (AC22.4).** MinIO, sürüm silmeyi ve saklama kısaltmasını politikadan önce Object Lock ile reddeder: `400 InvalidRequest: Object is WORM protected`. Plan AC22.4'ü sağlayıcının hata metnine bağlamadığı için bu iki istekte kilit reddi de ret sayılır. Değişmez kontrol, sürümün sonda hâlâ indirilebilmesidir. Yaşam döngüsü, kilit yapılandırması ve sürümleme isteklerinin 403 alması gerekir.
  - **C5b için ölçülen.** MinIO, Object Lock'lı kovaya `Content-MD5` ve checksum başlığı olmadan PUT'u kabul etti. B2'de bu ayrıca ölçülecek.
  - **Knip.** Yalnız konteynere bağlanan istemci dosyası `package.json` `knip.entry`'ye eklendi. Bu ekleme varsayılan girdileri düşürseydi daha çok dosya "kullanılmıyor" görünürdü; `knip` 0 ile çıktı.
  - **CI.** `docker/login-action@8aa5831fb8d48d8f76594c7ddde61ae58019f550 # v4.8.0`; `gh api` ile 2026-12-17'de alındı, etiket doğrudan commit'tir. Adım `DOCKERHUB_TOKEN` yoksa atlanır (#113; kullanıcı adı `DOCKERHUB_USERNAME`). C5 parça 4 notundaki `docker compose version` artık ayrı bir adımda loglanır.
- **Parça 4: `--ops` allowlist'i.**
  - **Test dosyası.** Testler plandaki `tests/smoke.test.ts` yerine yeni `tests/livecheck-ops.test.ts`'tedir: üç test 286 satırlık dosyayı 350'nin üstüne taşırdı. Betik testin geçici dizininde (`cwd`) koşar; orada yalnız sahte değerli bir `.env` ve `PATH`'in önünde sahte bir `docker` vardır. Gerçek `.env` okunmaz, hiçbir şey kalkmaz. Sahte `docker` yalnız aldığı ortamın adlarını ve değerin taşıdığı sahte etiketi (`allow-fake`/`deny-fake`) yazar, değeri yazmaz.
  - **Adlar.** `ALERT_SMTP_*` şu beş addır: `HOST`, `PORT`, `USER`, `PASS`, `FROM`. `ALERT_SMTP_ALLOW_PLAINTEXT` listede yoktur: varsayılan compose onu api'ye geçirmez, `--ops` de Gmail'e TLS ile gider. On üç adın hepsi zorunludur; boş değer eksik sayılır.
  - **Kanal.** `--ops` ile betiğin `ALERT_CHANNEL=disabled`'ı kalkar. `.env`'deki `ALERT_CHANNEL` da allowlist dışında olduğu için geçmez.
  - **`.env` biçimi.** `KEY=value` satırları; boş satır ve `#` yorumu atlanır, dıştaki tek tırnak çifti düşer. `--ops` yalnız `up`'ta okunur; `down` ve `logs` `.env` okumaz.
- **Parça 4: `--tls --ops` ve `root.crt` (B17).**
  - **Bağlama.** `docker-compose.livecheck-tls.yml` `ops`'a `./var/livecheck` dizinini `/app/var/tls`'e salt okunur bağlar; varsayılan yığındaki `./var/compose/tls` biçimiyle aynıdır. Bağlama `--tls`'li her livecheck'te vardır. `CERT_CHECK_URL=https://<host>` ise yalnız `--ops` ile verilir; `--ops` olmadan `ops` sertifika denetimini "yapılandırılmamış" sayar (B17).
  - **Sıra (plandaki ayrıntının eki).** `root.crt` proxy kalktıktan sonra dışa aktarılır. `ops` onunla birlikte kalksaydı ilk koşusu CA'sız FAIL yazar, `--ops` ile de gerçek adrese yanlış bir sertifika uyarısı giderdi. Bu yüzden `--ops` ile ilk `up` `--scale ops=0` ile yapılır, `ops` dışa aktarmadan sonra `up -d --no-deps ops` ile kalkar. Betik `var/livecheck`'i `up`'tan önce yaratır; Docker'ın bağlama kaynağını kendisi yaratması önlenir.
  - **Test (B17).** `tests/livecheck-ops.test.ts`: birleşik config'te bağlama; sahte docker'ın çağrı sırasında `--scale ops=0`, `cp`'den sonra `ops` kalkışı ve iki `up`'ta `CERT_CHECK_URL`; `--ops` olmadan tek `up`, `--scale` ve `CERT_CHECK_URL` yok. Akış testi `selfCheck`'te 127.0.0.1:80'e bağlanamayıp düşer; test yalnız ondan önceki çağrıları okur. 80 ya da 443 makinede doluysa betik daha önce durur ve test düşer.
- **Parça 4: `secret-scan` (AC22.3, K4).**
  - **Komut.** `npm run secret-scan` (`package.json`'a eklendi; Knip, yalnız testten süreç olarak koşan dosyayı ancak böyle görür, 2b'deki `offsite:fetch` emsali). Bayraklar: `--root` (varsayılan `.`), `--env-file` (varsayılan `<root>/.env`), `--no-docker`. Çıkış kodları: 0 temiz, 1 bulgu, 2 taramanın kendisi düştü (docker, `pg_restore` ya da `tar` hatası; kapalı başarısızlık).
  - **Desen.** Yalnız gerçek kimlik biçimi aranır: `AGE-SECRET-KEY-1` ve ardından 58 bech32 karakteri. Belgelerde ve kodda geçen çıplak önek eşleşmez.
  - **Ağaç.** `--root` altındaki her dosya taranır (depo, `backups/`, `var/`); `node_modules` ve `.git` atlanır. Bunlar depo içeriği değildir ve paket test vektörleri yanlış alarm üretebilir.
  - **Düz yedek.** Plandaki `backups/<stamp>`'e ek olarak `var/restore-offsite/<stamp>` de taranır; `restore-offsite` düz kopyayı oraya açar. `db.dump` `pg_restore -f -` ile, `*.tar.gz` `tar -xzO` ile, öbür dosyalar olduğu gibi okunur. `.env` yoksa değer taraması atlanır, bu bir satırla söylenir; desen taraması sürer.
  - **Docker.** Her konteynerin `Config.Env`'i ve `docker export` akışı; her hacim, Dockerfile'daki sabit `postgres:18` digest'iyle `--network none`, `-v <hacim>:/v:ro`, `--entrypoint tar` ile. Bu kısım testte sahte `docker` ile sınanır; gerçek docker'la koşu C9'dadır.
  - **`.env` ayrıştırıcısı** `livecheck-env.mjs`'ten (`parseDotenv`) paylaşılır.
- **Parça 4: `load-xml` (yanıt 9).**
  - **Komut.** `LOAD_PASSWORD=<FINANCE parolası> npm run load:xml -- --origin <APP_ORIGIN> [--email …] [--count 60] [--per-minute 25]`; `--tls` ile `NODE_EXTRA_CA_CERTS=var/livecheck/root.crt`. Knip için `package.json` betiği eklendi, `secret-scan`'deki gerekçeyle. Parola yalnız ortamdan okunur, hiç basılmaz. Ortam değişkeni seçildi, çünkü `--tls` livecheck'in parolası her koşuda rastgeledir ve yalnız terminalde görünür.
  - **Akış.** FINANCE bu koşuya özel bir departman, bir OPERATOR (rastgele, basılmayan parola) ve 2026-11 zarfını kurar. OPERATOR AC16.7 XML'ini her seferinde yeni ETTN ve yeni fatura numarasıyla yükler, sonra SUBMIT eder (RESERVED). Fatura numarası rastgele 3 harf, 2026 ve 9 haneli sıradan oluşur. Tekrar denetimi hem (VKN, fatura no) hem ETTN üzerindedir; ikisi de benzersizdir.
  - **Hız.** `--per-minute` 1–29; 30 ve üstü, istek atılmadan 2 koduyla reddedilir (#110). Gönderimler başlangıca göre sabit aralıkla zamanlanır.
  - **Test.** `tests/load-xml.test.ts`: gerçek API süreci (`startApiProcess`, `spendgate_test`, işçi kapalı).

## C7 — durum

**Parça 1 (2026-12-17).**
- `74bd7f6`: yalnız taşıma. Kabuk testleri bayt bayt aynı biçimde `tests/monitor-shell.test.ts`'e geçti; saf 11, kabuk 6 test.
- `e41e2d3`: izleme logu. Kırmızı `expected … to have a length of 1 but got 3`. Kural e-postayla aynıdır (`planAlerts`); log kümesi `monitor_state/logged.json`'da, `alerts.json`'dan ayrı tutulur, böylece yalnız loglanmış bir koşul kanal açılınca yine e-postalanır. Mutasyonlar (geri alındı): `logged.json` yazılmayınca test düştü (`got 3`); kapanan koşul unutulmayınca test düştü (`expected … length of 2 but got 1`).
- Smoke kanalı:
  - Önce kırmızı (`tests/smoke.test.ts`): K3 allowlist'inden `ALERT_CHANNEL` çıktı; smoke planında `ALERT_*` yok, livecheck planında yalnız `ALERT_CHANNEL=disabled`; smoke'un birleşik config'inde api Mailpit'e düz metin ve kimliksiz gönderir. Livecheck override'ının kanal taşımadığını denetleyen test baştan yeşildi; bu bir koruma testidir.
  - Smoke istemcisi artık `/healthz`'te `alerts:"configured"` ve `heartbeat:"none"` ister. Bu denetim önce gerçek koşuda kırmızı oldu: `smoke: /healthz alerts=disabled heartbeat=none`.
  - Mutasyon (geri alındı): `composeEnv` yığının `env`'ini eklemeyince livecheck testi düştü.
- Durak:
  - Tam kapı yeşil: 1366 geçti, 1 atlandı.
  - `npm run smoke` `smoke: OK`; çıktıda `/healthz alerts configured, heartbeat none`.
  - `--livecheck up` 0, `/healthz` `{"status":"ok","db":true,"storage":true,"heartbeat":"none","alerts":"disabled","offsite":"invalid"}`.
  - `--livecheck down` 0; proje konteyneri ve hacmi kalmadı.

**Parça 2a (2026-12-17).**
- `tests/restore-check.test.ts` önce kırmızı koşuldu (modül yok), sonra 12 test yeşil:
  - mutlu yol: adım sırası `download, meta, decrypt` ve altı adım;
  - verilen sürümün indirilmesi;
  - drill olmayan hedefin indirmeden önce reddi;
  - her adımın kendi düşüşü: `meta`, `decrypt`, `sums`, `pg_restore`, `archive`, `manifest`, `migrations`, `healthz`;
  - S3 okuyucusunun loopback sunucuda HEAD + GET'i.
- Her koşudan sonra drill veritabanı silinir ve düz kopya kaldırılır. Paket `var/test-dist/restore-check`'e ayrı derlenir, böylece `dist-server/` ile yarış olmaz.
- Mutasyonlar (geri alındı): meta özet denetimi kaldırılınca `meta` testi, `SHA256SUMS` adımı atlanınca `sums` testi düştü.
- Tam kapı yeşil: 1378 geçti.

**Parça 2b (2026-12-17).**
- `tests/restore-offsite.test.ts` önce kırmızı koşuldu (betik yok; 5 testin 4'ü düştü), sonra 5 test yeşil:
  - çok satırlı `OFFSITE-SHA256SUMS`'ta yalnız kendi satırı denetlenir, öbür satırların dosyaları yokken geçer;
  - yerel özet dosyası yoksa yalnız meta denetimiyle geçer;
  - satır yoksa ve özet uymazsa sıfırdan farklı kodla çıkar ve düz çıktı bırakmaz;
  - okuma anahtarı eksikse yalnız adını basar.
- Test, loopback S3 ile aynı süreçte koştuğu için betiği asenkron `spawn` ile çalıştırır (`spawnSync` sunucuyu bloke ediyordu).
- "Özet uymaz" testi, betik yokken de sıfırdan farklı kodla geçiyordu. Mutasyonla sınandı (geri alındı): tek satır `shasum` denetimi kapatılınca bu test ve mutlu yol testi düştü.
- Parça 2'nin durağı: `4013410` üzerinde, temiz ağaçta `npm run drill:restore` PASS (`restore verify: OK`, paket `/healthz` 200, port 3300); ağaç temiz kaldı.

**Parça 3 (2026-12-17).**
- Önce kırmızı koşulan testler:
  - `tests/smoke-offsite.test.ts`: MinIO ve `mc` digest'leri ve `tmpfs`; `ops`'un yazıcı anahtarı; `offsite-check`'in bağlamaları (`backups` yok) ve dosyada kimlik bulunmaması; iki politikanın eylem listesi; CI login adımı.
  - `tests/restore-check.test.ts`: CLI eksik adları yalnız adıyla basar ve 2 ile çıkar.
- İlk `npm run smoke` koşuları iki kez kırmızıydı: sürüm silme ve saklama kısaltması `InvalidRequest` (WORM) aldı. Bu durum "C7 — sapma"daki kilit reddi kuralıyla çözüldü.
- Ardından `npm run smoke` `smoke: OK`. Yeni satırlar sırasıyla:
  - AC22.2: nesne age şifreli;
  - AC22.4: indirilen kap `OFFSITE-SHA256SUMS` satırına uyar;
  - AC22.5: `restore-check` altı adımı temiz konteynerde geçti;
  - AC22.9: başarısız koşu "current" sürümü değiştirmedi;
  - AC22.4: ada göre silmeden sonra sürüm indirilebilir; sürüm silme ve saklama kısaltması (Object Lock), yaşam döngüsü, kilit yapılandırması ve sürümleme (AccessDenied) reddedildi.
- Proje konteyneri ve hacmi 0 kaldı.

**Parça 4 (2026-12-17).**
- `--ops` allowlist'i: `tests/livecheck-ops.test.ts`'in üç testi önce kırmızı koşuldu. Sebep, `--ops`'un tanınmayıp düz `up`'a düşmesiydi; docker çağrıldı ve stderr'de ad yoktu. Testler: eksik değerde docker'dan önce durur ve yalnız adları basar; boş değer eksik sayılır; olumlu yolda compose'a yalnız allowlist gider (Anthropic yer tutucu, `ALERT_CHANNEL` yok, sahte değer çıktıda yok). Mutasyonlar (geri alındı): boş değer "var" sayılınca boş değer testi düştü; `.env`'in tamamı geçirilince olumlu yol testi `leak:SMTP_PASS` … ile düştü. Tam kapı yeşil: 1393 geçti, 1 atlandı.
- B11 tablosundaki eksik: `--ops` olmadan livecheck `BACKUP_OFFSITE=disabled` almıyordu (C6 durağında `offsite:"invalid"` bu yüzdendi). `tests/smoke.test.ts` livecheck planında `BACKUP_OFFSITE=disabled`, smoke planında yokluğunu ister; önce kırmızı (`expected undefined to be 'disabled'`). `--ops` testine "`BACKUP_OFFSITE` compose'a gitmez" eklendi. Mutasyon (geri alındı): `--ops` bu adı silmeyince olumlu yol testi düştü. Bundan sonra livecheck'te `ops` yalnız yerel yedek alır, `/healthz` `offsite:"disabled"` (ilk koşudan sonra) beklenir.
- B17: iki test önce kırmızı (bağlama yok; ilk `up`'ta `--scale ops=0` yok), `--ops`'suz koruma testi baştan yeşil. Mutasyon (geri alındı): dışa aktarmadan sonraki `ops` kalkışı kaldırılınca akış testi düştü.
- `secret-scan`: `tests/secret-scan.test.ts`'in beş testi önce kırmızı koşuldu (betik yok). Testler: dosyada ve ortam değişkeninde anahtar; `node_modules`, `.git` ve çıplak önek temiz; konteyner ortamı, dosya sistemi ve hacim (salt okunur, ağsız); docker temiz; düz yedekte `.env` değerleri ve anahtar (gerçek `pg_dump -Fc`, ayrı `spendgate_secretscan_test` veritabanı). Her testte çıktıda sahte anahtar ve `.env` değerlerinden hiçbiri yoktur. Altıncı test, 64 KiB okuma sınırına denk gelen anahtar, uygulamadan sonra eklendi. Bu sıra ihlali mutasyonla telafi edildi: parça arası devir kaldırılınca bu test düştü. Öbür mutasyonlar (hepsi geri alındı): 8 karakter alt sınırı kaldırılınca `SMTP_PASS` raporlandı ve test düştü; `db.dump` `pg_restore`'suz okununca `POSTGRES_PASSWORD` bulunamadı ve test düştü.
- `load-xml`: `tests/load-xml.test.ts`'in üç testi önce kırmızı koşuldu (betik yok). Testler: 30/dk reddi, istek atılmadan (departman ve oturum sayısı değişmez); iki koşuda 4 XML, hepsi RESERVED, 4 ayrı ETTN ve fatura no, 29/dk'da üç gönderim en az iki aralık sürer, parola çıktıda yok; `LOAD_PASSWORD` eksikse adıyla durur. Mutasyonlar (geri alındı): bekleme kaldırılınca süre testi düştü (`267 ≥ 4136`); ETTN değiştirilmeyince ikinci yükleme karantinaya düştü ve koşu düştü.
- Durak (`16e2f98`, `check` koşmazken):
  - Tam kapı yeşil (pre-commit): 1405 geçti, 1 atlandı.
  - `--livecheck up` 0. `/healthz` `{"status":"ok","db":true,"storage":true,"heartbeat":"none","alerts":"disabled","offsite":"disabled"}`.
  - `ops` açılışta telafi koşusunu yaptı: `ops.start offsite:"disabled"` → `backup`, `build-info`, `verify`, `prune`, `mark`, `clean` (`ops.retention` sayıları), `cert` → `ops.run ok`. Şifreleme ve yükleme adımı yok.
  - Aynı yığında `load:xml --count 3 --per-minute 29` (yer tutucu parola) 3/3 RESERVED, çıkış 0.
  - `--livecheck down` 0; proje konteyneri ve hacmi 0.
  - `--ops` ile canlı kalkış ve `secret-scan`'in gerçek docker koşusu C9'dadır.

**Devir durumu (2026-12-17, `a0f8f58` sonrası).** Parça 1–3 bitti, tam kapı yeşil (1390 geçti, 1 atlandı). Kalan iş, yeni oturumda:
- **C7 parça 4** (bölmedeki 4. madde): `scripts/livecheck-env.mjs`, livecheck `--ops`, `docker-compose.livecheck*.yml`, `scripts/secret-scan.mjs` ile `tests/secret-scan.test.ts` (AC22.3) ve `scripts/load-xml.mjs`. Önce kırmızı testler. Durak: tam kapı + `--livecheck up/down` (`--ops` olmadan).
- C7 bitince durulur ve sorulur. Sıra: C8 → `gate-runner` + `adversarial-reviewer` → ■ DUR #3.

Bu oturumun sapmaları "C7 — sapma"dadır. Bir sonraki oturumu bağlayanlar:
- Mailpit kanalı smoke override'ındadır; `composeEnv` yalnız yığının `env` alanını ekler.
- Parça 2, 2a ve 2b'ye bölündü.
- `restore-check` ops koşusuna girmez; `ops-run.ts` değişmedi.
- `restore-offsite.sh` tatbikatı çalıştırmaz, komutunu basar. Okuma anahtarı `RESTORE_S3_*` adıyla yalnız kabuktan okunur. İndirme `npm run offsite:fetch` ile yapılır.
- Testte stok `age` yerine bir taklit kullanılır; stok `age` ile kanıt C9'dadır.
- Smoke'ta istemci ayrı dosyadır ve `knip.entry`'dedir. Statik testler `tests/smoke-offsite.test.ts`'tedir.
- MinIO'nun kilit reddi, sürüm silme ve saklama kısaltmasında ret sayılır.
- CI login adımı SHA ile sabitlendi.

## C8 — yapılacaklar (ürün sahibi kararı, 2026-12-17)

C8 yeni oturumda yapılır. Bu liste dağınık açık işlerin tek yeridir; kaynakları parantez içindedir. C8 yalnız belge commit'idir; kod değişmez.

**`docs/PRODUCT.md`** (B16). Her kural bir ADR-0015 maddesine ya da AC'ye bağlanır (`check-product-refs`).
- Değişenler:
  - X3 (`/healthz` ayrıntısı: `heartbeat`, `alerts`, `offsite`; ADR-0015 §6);
  - X5 (compose sırasına `ops`, `migrate`'ten sonra, kalıcı);
  - X6;
  - X11 (offsite zinciri ve MinIO);
  - X13 (`dist-server/cert-check.mjs`, `ops`'un günlük koşusu, uyarıya bağlantı; ADR-0015 §7);
  - R6 (saklama zamanlaması; ADR-0015 §8);
  - H4 (production açılışı `ALERT_*` ya da `ALERT_CHANNEL=disabled`; ADR-0015 §5, E3).
- Yeniler:
  - S16 (SMTP aktarımı şifreli; ADR-0015 §9);
  - X14 (zamanlanmış yedek ve kilit; §1–§3);
  - X15 (dış depo; §4);
  - X16 (izleme ve nabız; §5).
- X10 değişmez: `ops` ve MinIO port yayınlamaz.

**`docs/RUNBOOK.md`**
- Zamanlama: `ops` servisi ve `BACKUP_DAILY_AT` (Europe/Istanbul, varsayılan 03:00), telafi koşusu (`:7` güncellenir; B6).
- Dört uyarı koşulunun her biri için "nasıl kapatılır" adımı (E4): bayat yedek, işçi turları, outbox ölü mektup (72 saate kadar açık kalabilir), sertifika.
- Uyku notu (B6): adaptördeyken uyku kapalı (`sudo pmset -c sleep 0`; Ayarlar → Pil). Uyku sırasında gelen Healthchecks alarmı gerçektir.
- "Makine yok" yolu (B4): yeni makine → GitHub'dan klon → `build-info`'daki sürümün checkout'u → `restore-offsite --version-id …` → `restore-drill --from`. `.env` yokken `restore-drill` veritabanı parolasını `PGPASSWORD`'den alır (`scripts/pg-env.sh`); parolanın nasıl verildiği yazılır, değer komut satırına ya da dosyaya girmez ("Açık işler").
- İki adımlı akış: `scripts/restore-offsite.sh` (okuma anahtarı `RESTORE_S3_*` yalnız kabuktan, stok `age -d -i /Volumes/<USB>/…`) basılan `restore-drill.sh --from` komutuyla biter; ikinci adımı kişi çalıştırır ("C7 — sapma", parça 2b).
- CI imaj digest güncelleme (B14): `docker buildx imagetools inspect` (MinIO, `mc`) → compose'da digest PR'la → smoke yeşil. `postgres` ya da `node` digest'i değişince `ops` probe imajında `ldd` eksik kütüphane denetimi ("C5 — sapma", `libatomic` notu).
- `caddy_data` kaybı: yeni kök; `root.crt` `docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt …` ile dışa aktarılır, cihazlara ve `var/compose/tls/root.crt`'ye yüklenir (yanıt 11, B17).
- Haftalık elle `clean --apply`, o günün yedeği yüklendikten sonra (ürün sahibi kararı 1); `clean`'in yedek koşarken 4 koduyla reddi.
- Yükseltme notu (E3): Dilim 24 tatbikatı v2.0.0 `.env`'iyle başlar. Yeni sürüme geçişte `ALERT_*` ya da `ALERT_CHANNEL=disabled` eklenir; varsayılan compose yığını bunsuz açılmaz.
- Anahtarlar (E1, G22.2): özel age anahtarının iki kopyası (USB ve Apple Passwords) ve B2 geri yükleme anahtarı (Apple Passwords, `.env`'e girmez); sunucuda yalnız alıcı durur.
- C7 parça 4 komutları: `npm run secret-scan`, `npm run load:xml`, `npm run smoke -- --livecheck up [--tls] --ops` (kalkıştan önce `docker compose -p spendgate ps` boş, #106).

**`docs/DATA.md`** (`:35-36`, yanıt 13)
- Yedek satırı: age, B2 AB, yalnız yazma anahtarı, düz kopya makinede.
- Nabız satırı: Healthchecks.io'ya gövdesiz istek (genel IP, zaman, User-Agent).
- Uyarı satırı: Gmail üzerinden yalnız koşul adı, sayı, zaman.
- Yurt dışı aktarım: "hukukçuya sorulacak".

**`CLAUDE.md` Commands**
- Yeni komutlar: `npm run secret-scan`, `npm run load:xml`, `npm run offsite:fetch` / `scripts/restore-offsite.sh`, `--livecheck … --ops`.
- `npm run smoke` maddesindeki "`.env` is never read" cümlesi düzeltilir: smoke ve `--ops`'suz livecheck `.env` okumaz; `--ops` yalnız allowlist'i okur (`scripts/livecheck-env.mjs`, 13 ad).

**ADR'ler**
- **ADR-0007, ADR-0013, ADR-0014'ün `Durum:` satırları C8'e girmez (ürün sahibi kararı, 2026-12-18).** Satırlar ADR-0015'in Accepted olduğu son belge commit'inde (C9'dan sonra, `/slice-finish`'ten önce) eklenir: 0007 §9 (ADR-0015 §1), 0013 §3 (ADR-0015 §2, §8), 0014 §9 (ADR-0015 §7). "taslak" eki hiç yazılmaz. C8'in 1. commit'i yalnız ADR-0015 §4 ekini taşır.
- **ADR-0015 C8'de kabul edilmez.** C5b ve C6b ölçüm sonuçları (K22.2 deneyleri (a)–(d), PUT başlıkları, B7 sayıları) önce ADR'ye yazılmalıdır; kabul edilmiş ADR yalnız `Durum:` satırı alır. Kabul, C9'dan sonra ve `/slice-finish`'ten önceki son belge commit'indedir.
- C8'de ADR-0015'e (taslak hâlindeyken) eklenecek: `secret-scan`'in `.git` ve `node_modules`'u taramaması AC22.3 yorumunun bilinen sınırıdır (E1'deki anahtar zinciri ve `/Volumes` sınırının yanına).

**#121 kararı (ürün sahibi, 2026-12-18):** kabul ve belge, park. RUNBOOK `ops` bölümü hacmin boş olduğunu, `down -v`'nin sildiğini, düz `down`'un bıraktığını (`docker volume prune`) yazar. Issue'ya "v3 mühründen (Dilim 24) önce karar" notu düşüldü; #121 açık kalır.

## C8 — durum (2026-12-18)

Dört belge commit'i, her biri pre-commit'te tam kapıdan yeşil (1405 geçti, 1 atlandı):
- `05803b6` ADR-0015 §4: `secret-scan`'in bilinen sınırı. Makinedeki ağaçta her derinlikte `node_modules` ve `.git` atlanır, sembolik bağ izlenmez; konteyner dosya sistemleri ve hacimler atlamasız taranır (`scripts/secret-scan.mjs:29`, `:75-81`, `:139-175`).
- `c62c5f3` PRODUCT: yeni S16, X14, X15, X16; değişen X3, X5, X6, X11, X13, R6, H4, ayrıca O5 ve §6'daki itme bildirimi satırı (işletim uyarısı ayrıdır, B16'nın "AC22.6 ↔ O5" çelişkisi). `check-product-refs` taslak ADR-0015'e atıfları kabul etti (yalnız `## Karar` maddesinin varlığına bakar); `check-adr-gate` yerelde OK.
- `edee8d7` RUNBOOK ve DATA. RUNBOOK'taki "yedek manifest ile arşiv arasında dosya sayısını karşılaştırır" cümlesi C3'ten beri yanlıştı; kilit ve 4 koduyla değişti.
- Bu commit: CLAUDE.md Commands ve bu dosya.

Koddan doğrulanan, plandan farklı olgular (belgeler koddakini yazar):
- **Nabzı `ops` atmaz.** Plan ("Koşu sırası") `ops` koşusunu "→ nabız" ile bitiriyordu. `src/db/ops-run.ts` nabız atmaz. Nabzı yalnız API'deki izleme turu atar (`src/server/monitor.ts`, her `MONITOR_INTERVAL_MS`). AC22.7'deki "her başarılı yedekten sonra" ayrı bir istek olarak yoktur: başarılı yedek `stale_backup`'ı kapatır, nabız turla sürer. İnceleme (`adversarial-reviewer`) ve ürün sahibi için açık nokta.
- İzleme yalnız `WORKER_ENABLED=true` iken kurulur (`src/server/index.ts`); restore tatbikatı onu kapatır.
- Yoklama durumu bellektedir: API yeniden başlayınca ilk yoklama başarılı olana kadar (uyarı kanalı açıkken) nabız atılmaz. Açılışta yoklama ilk turdan önce koşar.
- `ops` sertifika denetimini her koşunun sonunda, yedek düşse de yapar; "günde bir" koşu sıklığından gelir.
- #122: `.env.example`'da `ops` adları (`BACKUP_*`, `CERT_CHECK_URL`) yok.

## C8b — yapılacaklar (ürün sahibi kararı, 2026-12-18)

C8'in "koddan doğrulanan" 1. ve 2. noktası incelemeye bırakılmaz. `gate-runner` + `adversarial-reviewer`'dan önce tek bir düzeltme commit'inde (C8b) kapatılır. C8b yeni oturumda yapılır; her madde önce kırmızı testle başlar. Sıra: C8b → `gate-runner` + `adversarial-reviewer` → ■ DUR #3.

1. **AC22.7: yedekten sonra nabız.** Onaylı plan rev. 1'de vardı ("Koşu sırası": "… → durum dosyaları → nabız"), uygulamada düştü: `src/db/ops-run.ts` nabız atmıyor.
   - `ops`, başarılı bir koşudan sonra `HEARTBEAT_URL`'e nabız atar. Koşul: son izleme turu sağlıklı ve yeterince taze olmalı.
   - Sağlık kaydı `monitor_state`'tedir ve izleme turu onu her turda yazar. Önerilen içerik: turun zamanı ve o turun nabız kararı (`shouldBeat`). Böylece `ops`, K3'ü (aktif koşul varken nabız yok) ve uyarı SMTP'si koşulunu atlayamaz. Tazelik eşiği C8b'de sayıyla belirlenir ve testlenir.
   - `ops` `monitor_state`'i salt okunur bağlar.
   - Şu durumlarda nabız atılmaz: koşu başarısız; kayıt yok, bozuk, bayat ya da sağlıksız.
   - `HEARTBEAT_URL` hiçbir yerde loglanmaz.
   - Önce kırmızı test, yerel HTTP alıcısıyla:
     - başarılı koşu ve taze, sağlıklı kayıt → tek istek;
     - başarısız koşu, bayat kayıt, sağlıksız kayıt ve kayıt yokken → istek yok;
     - log ve `run.json`'da URL yok.
   - Compose: `HEARTBEAT_URL` `ops` ortamına girer. `monitor_state` `ops`'a salt okunur bağlanır: varsayılan yığında ve smoke ile livecheck override'larında, makineden yol bağlanmadan.
   - Sahiplik kapısı (`tests/compose.test.ts`, "C6 — sapma"): `/app/var/monitor` `ops` imajında da runtime'daki sahiple (`1000`) bulunmalıdır. Paylaşılan hacmi bağlayan bütün imajlarda bağlama noktasının sahibi aynı olmalıdır.
   - `tests/compose.test.ts`, `tests/smoke.test.ts` ve gerekirse `tests/livecheck-ops.test.ts` buna göre önce kırmızı yazılır.
2. **API açılışında yanlış alarm.**
   - İstenen: açılışta ilk SMTP yoklaması hemen yapılır. Yeniden başlatmadan sonra nabız, Healthchecks toleransını (5 dk süre + 30 dk tolerans = 35 dk) aşacak kadar kesilmez.
   - Kırmızı test: uyarı kanalı açıkken, açılıştaki ilk tur nabız atabilir.
   - **Bilinen olgu (2026-12-18):** `src/server/index.ts:94` yoklamayı açılışta ilk turdan önce zaten çalıştırıyor (`monitor.probe().then(tour)`). Bu yüzden test bugünkü koda karşı yeşil çıkabilir. Öyleyse bu bir koruma testidir ve mutasyonla kanıtlanır: yoklama ilk turdan sonraya alınınca test düşmelidir. Bu durum C8b durumuna açıkça yazılır.
   - Ayrıca sınanacak: açılış yoklaması geçici olarak düşerse, 30 sn arayla 3 deneme yapılır (`nextProbeAt`). Başarılı denemeden sonraki ilk turda nabız döner ve kesinti 35 dakikanın altında kalır.
3. **#122: `.env.example`.**
   - Eklenecek adlar: `BACKUP_OFFSITE`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_AGE_RECIPIENT`, `BACKUP_DAILY_AT`, `BACKUP_LOCAL_KEEP`, `BACKUP_LOCK_WAIT_SEC`, `CERT_CHECK_URL` ve `OPS_STATE_DIR` (`HEARTBEAT_URL` zaten var; `ops`'u da kapsayacak biçimde açıklaması güncellenir). C8b'de `docker-compose.yml`'deki `ops` ortamıyla karşılaştırılarak eksik ad kalmadığı denetlenir.
   - Değerler boş kalır ve her ada bir açıklama yazılır. Gizli adlar ("gizli; loglanmaz") olarak işaretlenir.
   - #122 C8b commit'iyle kapanır.
4. **Belgeler.**
   - PRODUCT X16 ve RUNBOOK "Dış nabız": "Nabzı `ops` değil izleme turu atar" cümlesi yeni davranışla değişir. İki kaynak yazılır: izleme turu ve başarılı `ops` koşusu. Koşulları, tazelik eşiği ve kesinti süresi de eklenir.
   - `WORKER_ENABLED=false` iken izleme kapalıdır: uyarı yok, turdan nabız yok. `ops`'un nabzı da sağlık kaydı bayatladığı için durur. Bu, X16'da ve RUNBOOK'ta açıkça yazılır.
   - `check-product-refs` ve `product-sync` yeşil kalır.

## C8b — sapma (ürün sahibi onayı, 2026-12-18)

- **Tazelik eşiği 15 dk.** `ops`, sağlık kaydının `at` değeri en çok 15 dk eskiyse nabız atar (5 dk'lık turla üç tur; Healthchecks'in 35 dk'sının içinde). 1 dk'dan fazla ileri tarihli kayıt da bayat sayılır (B6, saat geri sıçraması). Kayıt `monitor_state/health.json` = `{at, beat}`; `beat` turun `shouldBeat` kararıdır ve URL'den bağımsızdır. Böylece smoke ve livecheck'te `HEARTBEAT_URL` olmadan da `ops`'un kaydı okuduğu görülür. Hatalı tur `beat:false` yazar; böylece son sağlıklı kayıt 15 dk boyunca taze görünmez.
- **Önce bölme (Pre-Feature).** `src/db/ops-run.ts` 331 satırdı. Yerel yedek yardımcıları (`addBuildInfo`, `verifyBackup`, `pruneLocal`) içerik değişmeden yeni `src/db/ops-local.ts`'e taşındı, `ops-run.ts` 284 satıra indi. Taşıma, `tests/ops-run.test.ts` yeşilken yapıldı.
- **Yeni dosyalar.**
  - `src/db/ops-heartbeat.ts`: kayıt okuma ve karar. `ops-run.ts`'e yalnız çağrı satırı girdi.
  - `tests/ops-heartbeat.test.ts`: `tests/ops-run.test.ts` 270 satırdı, beş test onu 350'nin üstüne taşırdı.
  - `tests/env-example.test.ts`: `compose.test.ts` 285 satırdı.
- **`ops` logu.** Her koşunun sonunda tek satır yazılır: `ops.heartbeat {record, sent}`. `record` şu değerlerden biridir: `healthy`, `unhealthy`, `stale`, `corrupt`, `missing`, `unreadable`. URL hiçbir yerde yoktur. `HEARTBEAT_URL`, API ile aynı kuralla doğrulanır (`http(s)` URL); geçersizse E3 `config_error`'dur ve yalnız adı basılır.
- **Ürün sahibinin ek 1–3'ü.**
  - `ops` aşaması `/app/var/monitor`'u `1000:1000` yaratır; sahiplik kapısı üç yığında da önce kırmızıydı: `monitor_state in ops: expected null not to be null`.
  - İzleme kaydı geçici dosyaya yazar, sonra `rename` eder; mod `0644`.
  - 999'un okuyabildiği canlıda gösterilir (C8b durumu).
- **Madde 2'nin sınanabilir hali.** Açılış sırası (`index.ts`'te satır içindeydi) `src/server/monitor.ts` `startMonitor`'a taşındı. Zamanlayıcı parametredir (`every`); `index.ts` onu `setInterval(...).unref()` ile çağırır. Davranış değişmedi: önce yoklama, sonra tur; 30 sn'lik yoklama zamanlayıcısı; turlar üst üste binmez.

## C8b — durum (2026-12-18)

`c3cc37f`, tam kapı pre-commit'te yeşil: 1436 geçti, 1 atlandı. Her maddenin testi önce kırmızı koşuldu; mutasyonların hepsi geri alındı.

- **Madde 1, `ops` tarafı** (`tests/ops-heartbeat.test.ts`, 10 test).
  - Kırmızı: ilk test `expected +0 to be 1`, öbürlerinde `ops.heartbeat` satırı yoktu.
  - Mutasyon: tazelik denetimi kaldırılınca bayat kayıt testi düştü (`expected 1 to be +0`).
  - Mutasyon: koşu sonucu yok sayılınca başarısız koşu testi düştü.
- **Madde 1, izleme tarafı** (`tests/monitor-shell.test.ts`).
  - Kırmızı: `ENOENT health.json`.
  - Mutasyon: `rename` yerine yerinde yazılınca inode testi düştü.
  - Mutasyon: hatalı turda `beat:false` yazılmayınca test düştü.
- **Compose.**
  - `compose.test.ts` ve `smoke.test.ts`: 4 test önce kırmızıydı.
  - Sahiplik kapısı compose değişikliğinden sonra, Dockerfile'dan önce üç yığında kırmızıydı (ek 1).
  - Mutasyon: `ops` aşaması `/app/var/monitor`'u 999'a verince `monitor_state: expected 2 to be 1`.
- **Madde 2** (`startMonitor`).
  - Kırmızı yalnız `startMonitor is not a function` idi, çünkü davranış koddaydı (bilinen olgu). İki test koruma testidir ve mutasyonla kanıtlandı.
  - Yoklama ilk turdan sonraya alınınca ilk nabız 0 yerine 5. dakikada geldi.
  - 30 sn'lik yoklama zamanlayıcısı kaldırılınca nabız 35 dk içinde hiç dönmedi (`expected null to be 10`).
  - Ölçülen: açılışta üç yoklama da düşerse nabız 10. dakikada döner.
- **Madde 3** (`tests/env-example.test.ts`).
  - Kırmızı: 15 test.
  - Mutasyon: `BACKUP_S3_ACCESS_KEY_ID`'den "secret, never logged" silindi. İlk sürümdeki 3 satırlık pencere bunu yakalamadı, çünkü sonraki adın yorumunu da içine alıyordu. Test, yorumdan kendi `NAME=` satırına kadar okuyacak biçimde daraltıldı ve mutasyonu yakaladı.
  - #122 bu commit'le kapandı.
- **Canlı (2026-12-18, `check` koşmazken).**
  - `npm run smoke`: `smoke: OK`. Smoke-offsite'ın temiz `offsite-check` konteynerinde `ops.heartbeat record:"missing"` yazıldı; beklenen sonuç, çünkü orada `monitor_state` yok.
  - `--livecheck up` 0. `/healthz`: `{"status":"ok","db":true,"storage":true,"heartbeat":"none","alerts":"disabled","offsite":"disabled"}`.
  - `ops` logu: `ops.run status:"ok"` → `ops.heartbeat record:"healthy" sent:false` (URL yok).
  - `/app/var/monitor`: api'de ve ops'ta `1000:1000 755`; `health.json` `1000:1000 644`, `{"beat":true}`. Ops (uid 999) dosyayı okudu.
  - Ops'ta bağlama `rw=false`; `touch` → `Read-only file system`.
  - api ve ops: `restarts=0`.
  - `--livecheck down` 0; proje konteyneri ve hacmi 0.
- **Kapı ve inceleme (`3ffa0fb` üzerinde, 2026-12-18).**
  - `gate-runner`: `npm run check` 0 ile çıktı (1436 test geçti, 1 atlandı; atlanan 7 test çağrısının 7'si allowlist'te); `check-skips --changed main` 0 (değişen 22 test dosyası koşuldu ve geçti).
  - `adversarial-reviewer` iki büyük bulgu verdi. Kanıt satırları elle doğrulandı. İkisi de açıktır ve ürün sahibinin kararını bekler; düzeltme yeni oturumda, önce kırmızı testle yapılır. ■ DUR #3 bunlar kapanmadan yapılmaz.
    1. **`ops` yerel budaması elle alınmış yedekleri siler (AC22.9).**
       - Elle yedek (`scripts/backup.sh:20`, `OUT_ROOT` varsayılanı `backups`) ile `ops` (`docker-compose.yml:145`, `./backups:/app/backups`) aynı dizine yazar.
       - `pruneLocal` (`src/db/ops-local.ts`) damga biçimine uyan her dizini aday sayar. "Başarılı" saymak için yalnız `SHA256SUMS` var mı, `INCOMPLETE` yok mu diye bakar. Oysa `src/domain/backup-policy.ts:54` başarılıyı "tam, doğrulanmış ve (dış yedek kapalı değilse) yüklenmiş" diye tanımlar.
       - Sonuç: `repo.bundle` ve gh dışa aktarımını taşıyan elle yedekler silinebilir. Yüklemesi düşmüş bir `ops` yedeği ya da ileri damgalı bir elle yedek "en son başarılı" sayılabilir.
       - Seçenekler: (a) `ops` ayrı bir dizine yazar; (b) başarı ölçütü koşunun kendi kaydı olur (`<stamp>.offsite.json` ya da `run.json`).
    2. **`--livecheck up --ops` gerçek kovadaki "current" sürümü değiştirir.**
       - `scripts/livecheck-env.mjs` gerçek `BACKUP_S3_*` ve `BACKUP_AGE_RECIPIENT` değerlerini geçirir. Nesne anahtarı tek ve sabittir (`src/db/offsite.ts:33`). `restore-offsite` varsayılan olarak current'ı indirir (`src/db/restore-offsite.ts:28`).
       - Sonuç: C9'dan sonra, üretimdeki bir sonraki koşuya kadar current sürüm livecheck verisidir ve Object Lock yüzünden 30 gün silinemez. Aynı yığın üretimin `HEARTBEAT_URL`'üne nabız atar.
       - Seçenekler: (a) C9 için ayrı kova ya da önek; (b) livecheck `--ops` için ayrı adlar; (c) en azından RUNBOOK'a "livecheck'ten sonra üretimde hemen elle koşu" adımı ve `--version-id` uyarısı. Davranış, kapsam ve güvenlik değişikliği olduğu için ürün sahibine sorulur.
  - Küçük not (inceleyici): aynı koşu sertifikayı FAIL yazarsa `ops` en çok 15 dk eski sağlıklı bir kayıtla yine bir kez nabız atabilir; alarm en çok bir tur gecikir.
  - Temiz bulunan alanlar:
    - Gizli değer sızıntısı (`HEARTBEAT_URL`, S3/SMTP hataları, age anahtarı, compose config, `secret-scan`).
    - Paylaşılan hacimlerin sahipliği ve atomik yazma.
    - Kilit ve anlık görüntü.
    - K3/E3, yükleme ve saklama sırası.
    - Sahte güvence.
    - Para kuralı, `src/domain` saflığı, 350 satır sınırı, yeni `.skip`/`.only`.
  - **Sonraki oturum:** bulgu 1 ve 2 için ürün sahibi kararı → önce kırmızı testle düzeltme commit'i → tam kapı + `smoke` + `--livecheck up/down` → gerekirse yeniden inceleme → ■ DUR #3.
- **İnceleme için not.** Yığın açılırken `ops`'un ilk koşusu izlemenin ilk turundan önce bitebilir; o zaman kayıt `missing` olur ve o koşu nabız atmaz. Bu durumda nabzı tur atar. Livecheck'te kayıt koşu bitmeden 40 ms önce yazıldı.

## İnceleme — kararlar (ürün sahibi, 2026-12-18)

İnceleme `8d02793` üzerinde yapıldı.
- `gate-runner`: `npm run check` 0 ile çıktı (1436 geçti, 1 atlandı). `check-skips --changed main` 0 ile çıktı (22 dosya).
- Biome iki uyarı verdi: `tests/smoke-offsite.test.ts:70:30`, `:93:45` (`noTemplateCurlyInString`).
- `adversarial-reviewer` on bulgu verdi: kritik yok, 1–3 önemli, 4–10 düşük. 1, 2 ve 5'in kanıt satırları elle doğrulandı.

**■ DUR #3, aşağıdaki düzeltmeler ve yeniden inceleme bitmeden yapılmaz.** Düzeltilecek her madde önce kırmızı testle başlar; yeşilden sonra mutasyonla kanıtlanır, mutasyon geri alınır.

### Düzeltilecekler

1. **Veritabanı düşükken `worker_failing` gitmiyor.**
   - Bulgu: `src/server/monitor.ts:204-210` girdileri tek `Promise.all` ile okur. `deadLetters` (`src/server/index.ts:84-85`, veritabanı) reddedilince akış `catch`'e düşer ve hiçbir koşul değerlendirilmez.
   - Karar:
     - Tur girdileri ayrı ayrı okur. Okunamayan girdi yalnız kendi koşulunu değerlendirilemez kılar; öbür koşullar değerlendirilir ve e-postaları gider.
     - Tur yine hatalı sayılır: `health.json` `beat:false` olur, nabız atılmaz.
   - Kırmızı test: `deadLetters` reddedilirken işçi sayacı 3 → tek `worker_failing` e-postası.
   - Belgeler: RUNBOOK ve PRODUCT X16'nın sınır metni.
2. **(A) `ops` yerel budaması elle alınmış yedeklere dokunuyor.**
   - Bulgu: `src/db/ops-local.ts:38-52` ile `src/domain/backup-policy.ts:54`'ün "başarılı" tanımı farklı; `./backups` paylaşılıyor.
   - Karar (a): `ops` kendi alt klasörüne yazar ve elle alınmış yedeklere hiç dokunmaz.
   - Karar (b): `ops`'un "başarılı" ölçütü koşunun kendi kaydıdır (`backup-policy.ts:54` tanımı: tam, doğrulanmış ve dış yedek kapalı değilse yüklenmiş).
   - Budama yüklenmemiş kopyaları da sınırlar. En son başarılı yedek hiçbir koşulda silinmez (AC22.9).
   - Belgeler: DATA, RUNBOOK ve PRODUCT X14 iki yedek türünü ayırır.
3. **(B) `--livecheck up --ops` üretimin nesnesine ve nabzına yazıyor.**
   - Karar:
     - Livecheck `--ops` aynı kovada ayrı bir nesne adına yazar (ör. `livecheck/` öneki). Nesne adı yapılandırmadan okunur; üretimin varsayılanı değişmez.
     - Nabız için ayrı adres kullanılır: `.env`'deki `LIVECHECK_HEARTBEAT_URL`, livecheck yığınına `HEARTBEAT_URL` adıyla geçer.
     - Varsayılan proje (`spendgate`) çalışıyorsa livecheck kalkmaz. Bu kural koda girer (#106 artık yalnız metin değildir).
     - `restore-offsite` önek ya da nesne adı seçimini destekler.
5. **Sertifika koşulu gecikmeden kapanmıyor.**
   - Karar: sertifika denetimi yedekten bağımsız olarak saatte bir koşar. Düzeltilen sertifikada koşul en geç bir saatte kapanır.
6. **Kilit kaybı penceresi.**
   - Karar: kilit bağlantısının ömrü sınırsızdır. Anlık görüntü işleminden önce kilit yoklanır.
7. **Yarım şifreli kap ve eski kayıtlar birikiyor.**
   - Karar:
     - `ops` açılışta yarım kalmış `.<stamp>.tar.age` dosyalarını siler.
     - Budama ilgili `<stamp>.offsite.json`'u da siler.
     - PRODUCT X15 cümlesi buna göre düzeltilir.
9. **SMTP yoklamaları üst üste binebiliyor.** Karar: aynı anda tek SMTP yoklaması koşar.
10. **DATA.md nabız satırı.** Karar: `ops`'un koşu sonrası nabzı eklenir.
- **Biome:** iki `noTemplateCurlyInString` uyarısı giderilir.

### Belgelenecekler (kod yok)

ADR-0015'e bilinen sınır olarak:
- **4.** Sertifikası FAIL yazan koşu, ≤ 15 dk eski sağlıklı kayıtla bir kez nabız atabilir; alarm en çok bir tur gecikir.
- **8.** Yüklemeden sonraki doğrulama (sürüm listesi, boyut) düşse de PUT edilen nesne "current" kalır ve koşu `upload_failed` olur. Bu nesne yerelde doğrulanmış tam bir yedektir.

### Düzeltme önerisi: üç commit (onay bekliyor)

Kod bu öneri onaylanınca yazılır.

**Boyut durumu (Pre-Feature kuralı):**
- `tests/monitor-shell.test.ts` 306 satır: yeni testlerden önce yalnız taşıma ile bölünür.
- `src/server/monitor.ts` 290, `src/db/ops-run.ts` 290, `src/db/offsite.ts` 297 satır. Ekleme bir dosyayı 300'ün üstüne taşırsa ilgili sorumluluk önce yeşilken ayrı dosyaya alınır. Aday ayırmalar: `ops-run.ts`'ten sertifika zamanlaması (`src/db/ops-cert.ts`); `offsite.ts`'ten nesne adı yapılandırması.

**D1: izleme (madde 1, 9, 10, Biome).**
- Önce taşıma: `tests/monitor-shell.test.ts` → yeni bir kabuk test dosyası. İçerik değişmez, yeşil kalır.
- Madde 1:
  - Kod: `src/server/monitor.ts` (girdi başına `catch`; okunamayan girdi `activeConditions`'a "değerlendirilemez" olarak gider).
  - Saf kural: `src/domain/monitor.ts` (bilinmeyen girdi o koşulu açmaz da kapatmaz da: bastırma kaydı korunur, tur hatalıdır).
  - Kırmızı testler: yukarıdaki test; ayrıca `deadLetters` reddedilirken açık bir `dead_letters` bastırmasının unutulmadığını sınayan test.
- Madde 9: `probe` uçuştayken ikinci çağrı yeni yoklama açmaz. Kırmızı test: 30 sn'den uzun süren `verify` sırasında zamanlayıcı yine tetiklenir → tek `verify` çağrısı ve `failures` bir artar.
- Biome: `tests/smoke-offsite.test.ts:70`, `:93`.
- Belgeler: PRODUCT X16 ve RUNBOOK (madde 1 sınırı); DATA.md `:36` (madde 10).

**D2: `ops` yerel tarafı (madde 2, 5, 6, 7; ADR-0015 §7 ve bilinen sınır 4).**
- Madde 2(a), alt klasör:
  - Varsayılan compose'da `ops` bağlaması `./backups/ops:/app/backups` olur. `ops` makinedeki `./backups`'ın geri kalanını hiç görmez.
  - Smoke ve livecheck adlı `backups` hacmini kullandığı için değişmez.
  - Kırmızı test: `tests/compose.test.ts`.
- Madde 2(b), başarı ölçütü:
  - Her koşu sonucunu yedeğin yanına atomik olarak `<stamp>.run.json` (`{status, offsite}`) diye yazar.
  - `pruneLocal` "başarılı"yı yalnız `status:"ok"` kaydından okur. Kaydı olmayan dizin başarısız sayılır, ama sayıya girer ve budanabilir.
  - Budama her biten koşuda (yükleme düştüğünde de) koşar. Böylece yüklenmemiş kopyalar `BACKUP_LOCAL_KEEP` ile sınırlanır.
  - En son başarılı yedek `selectLocalPrune` ile her zaman korunur.
  - Kırmızı testler:
    - `tests/ops-run.test.ts` ve `tests/backup-policy.test.ts`: yüklemesi düşmüş daha yeni koşular en son başarılıyı silmez.
    - Kayıtsız dizin "başarılı" sayılmaz.
    - Yükleme düşerken de budama sınırı uygulanır.
  - Dikkat: bu, C5 parça 3'teki "dış depo düşükken yerel kopyalar silinmez" ayrıntısını değiştirir; yerine en son başarılı yedeğin korunması geçer.
- Madde 7:
  - Açılışta `BACKUP_OUT_DIR`'deki `.<stamp>.tar.age` dosyaları silinir (koşu üst üste binmez; açılışta uçuşta yükleme yoktur).
  - Budama `<stamp>.offsite.json` ile `<stamp>.run.json`'u da siler.
  - Kırmızı testler `tests/ops-run.test.ts`'te.
- Madde 5:
  - `ops` turu, yedekten bağımsız olarak son sertifika denetiminden 1 saat geçince denetler (saf karar `src/domain/backup-policy.ts`'te ya da yeni saf fonksiyonda; zaman parametredir).
  - `runOnce`'taki sertifika adımı kalkar.
  - Kırmızı test: FAIL'den sonra `root.crt` düzeltilir → 60 dk içinde `cert.json` `OK` olur, koşu başlamaz.
- Madde 6:
  - `src/db/ops-lock.ts`'te `max_lifetime: null`.
  - `takeBackup`'ta `begin`'den önce `lock.check()`.
  - Kırmızı test `tests/backup-snapshot.test.ts`'te: kilit alındıktan sonra, işlemden önce bağlantı kesilirse koşu anlık görüntü almadan düşer.
- Bağlantılı değişiklikler:
  - `scripts/restore-offsite.sh`: yerel özet `backups/ops/OFFSITE-SHA256SUMS`.
  - `scripts/secret-scan.mjs`: düz yedek taraması `backups/ops/<stamp>`'i de kapsar.
  - Testleri: `tests/restore-offsite.test.ts`, `tests/secret-scan.test.ts`.
- Belgeler:
  - DATA, RUNBOOK ve PRODUCT X14/X15 iki yedek türünü ayırır.
  - ADR-0015 §7'de sertifika saatte bir; §4'te K1 yolu `backups/ops/OFFSITE-SHA256SUMS`.
  - Bilinen sınır 4.

**D3: livecheck ve nesne adı (madde 3; bilinen sınır 8).**
- **Nesne adı:**
  - Yeni ad `BACKUP_S3_OBJECT_KEY`, varsayılanı `spendgate/backup.tar.age` (üretim değişmez).
  - Bu ad yükleme, `restore-check` ve `restore-offsite`'a gider.
  - Livecheck `--ops` değeri `.env`'den değil betikten sabit verir: `livecheck/backup.tar.age`.
  - Kırmızı testler:
    - `tests/offsite.test.ts`: verilen adla PUT.
    - `tests/livecheck-ops.test.ts`: compose'a giden ad `livecheck/…`; üretim adı ve `.env`'deki `BACKUP_S3_OBJECT_KEY` geçmez.
- **Nabız:**
  - Allowlist'te `HEARTBEAT_URL`'in yerini `LIVECHECK_HEARTBEAT_URL` alır. Ad sayısı 13 kalır; değer yığına `HEARTBEAT_URL` adıyla geçer.
  - `.env`'deki `HEARTBEAT_URL` livecheck'e hiç gitmez.
  - Kırmızı test `tests/livecheck-ops.test.ts`'te.
- **Varsayılan proje koruması:**
  - Her `--livecheck up`'ta (`--ops`'suz da) betik önce `docker compose -p spendgate ps -q` koşar. Çıktı boş değilse hiçbir şey kaldırmadan sıfırdan farklı kodla durur.
  - Kırmızı test: sahte `docker` dolu çıktı verir → `up` çağrısı yok.
- **`restore-offsite`:**
  - `--key <nesne adı>` bayrağı alır; varsayılan üretim adıdır.
  - Kırmızı test: `tests/restore-offsite.test.ts`'te iki ad, yalnız istenen iner.
- **Belgeler:**
  - CLAUDE.md Commands: `--ops` allowlist'i, #106'nın koda girmesi, `restore-offsite --key`.
  - RUNBOOK, PRODUCT X11/X15.
  - ADR-0015 §4: nesne adı yapılandırılabilir, livecheck öneki.
  - Bilinen sınır 8.
- **Not:** livecheck nesnesi de kovanın 30 günlük governance kilidine girer; kova alanı kullanır, üretim nesnesini etkilemez.
- **■ DUR #3'e ek istek:** ikinci bir Healthchecks denetimi (`LIVECHECK_HEARTBEAT_URL`, `.env`'e).

**Her commit'ten sonra:** tam kapı yeşil olur ve bu dosyaya durum yazılır.

**D3'ten sonra:**
- `npm run smoke`, `--livecheck up/down` (`--ops` olmadan) ve `npm run drill:restore`.
- Ardından `gate-runner` + `adversarial-reviewer` ile yeniden inceleme → ■ DUR #3.

**Onayda yanıt beklenen ayrıntılar:**
- (i) Alt klasör adı `backups/ops/` ve buna bağlı K1 yolu (`backups/ops/OFFSITE-SHA256SUMS`).
- (ii) Kayıt dosyasının adı ve biçimi: `<stamp>.run.json`.
- (iii) Budamanın yükleme düştüğünde de koşması.
- (iv) Nesne adının ortam adı `BACKUP_S3_OBJECT_KEY` ve livecheck değeri `livecheck/backup.tar.age`.
- (v) Proje korumasının `--ops`'suz livecheck'e de uygulanması.

### Onay (ürün sahibi, 2026-12-18)

D1, D2 ve D3 onaylandı. Beş ayrıntının yanıtı:
1. **(i) Evet.** `ops` `backups/ops/`'a yazar; K1'in yolu `backups/ops/OFFSITE-SHA256SUMS` olur.
2. **(ii) Evet, ama adı `<stamp>.result.json`.** `ops_state/run.json` ile karışmasın diye. İçerik `{status, offsite}`.
3. **(iii) Evet, budama yükleme düşünce de koşar.**
   - C5'teki "dış depo düşükken yerel kopyalar silinmez" kuralının yerini şu alır: "son `BACKUP_LOCAL_KEEP` kopya ve en son başarılı yedek her zaman kalır".
   - ADR-0015 ve RUNBOOK bunu açıkça yazar.
4. **(iv) Evet.** Ad `BACKUP_S3_OBJECT_KEY`; livecheck değeri betikten sabit verilir: `livecheck/backup.tar.age`.
5. **(v) Hayır, her livecheck'e değil.**
   - Gerekçe: merge'den sonra varsayılan yığın sürekli açık olacak. Koruma her livecheck'i engellerse sonraki dilimlerde canlı kontrol için üretimi kapatmak gerekir.
   - D3'te önce #106'daki çakışmanın gerçek kaynağı (portlar, imaj etiketi, hacim adları) koddan ve compose config'ten doğrulanır.
   - Koruma yalnız çakışan kaynağa uygulanır; bu büyük ihtimalle `--tls`'in 80/443'üdür.
   - Bulunan neden ve seçilen koşul "D3 — sapma"ya yazılır. Çakışma bulunamazsa koruma yalnız `--tls`'e uygulanır ve bu bildirilir.

## D1 — sapma

- **Taşıma.** `tests/monitor-shell.test.ts`'e test eklenmedi. Yeni testler yeni `tests/monitor-inputs.test.ts`'tedir.
  - Ortak `startBeatReceiver` yalnız taşıma ile `tests/beat-receiver.ts`'e alındı. Kabuk testi 306 satırdan 290'a indi ve yeşil kaldı.
- **Girdi ile durum ayrımı.**
  - Tek tek okunan girdiler, her biri kendi koşuluyla:
    - `started`, `run` → `stale_backup`;
    - `dead_letters` → `dead_letters`;
    - `cert` → `certificate`.
  - Bastırma kayıtları (`alerts.json`, `logged.json`) girdi değil durumdur. Onlar okunamazsa hangi e-postanın gittiği bilinemez. Bu durumda tur eskisi gibi bütünüyle hatalıdır, e-posta gitmez, nabız atılmaz. Bu sınır PRODUCT X16'ya ve RUNBOOK'a yazıldı.
- **Saf tarafta tasarım.**
  - `MonitorInput`'un dört alanı `"unknown"` değerini alabilir.
  - `unknownConditions` değerlendirilemeyen koşulları döndürür.
  - `planAlerts`'in üçüncü parametresi bu koşulların bastırma kaydını korur: koşul kapanmış sayılmaz, okunduğunda yeniden e-posta gitmez.
- **Log.** Okunamayan her girdi için `monitor tour failed` satırına `input` alanı eklenir ve `err` alanı `describeError` biçiminde yazılır. Bastırma kaydı hatasında `input` alanı yoktur.
- **Boyut.** `src/server/monitor.ts` 315 satır oldu. Bu dosyaya bir sonraki eklemeden önce bölme gerekir (Pre-Feature).
- **Biçim.** `tests/monitor-inputs.test.ts`'teki bir satır sarmasını `biome format --write` yaptı (biçimlendirici; içerik değişmedi).

## D1 — durum (2026-12-18)

- **Kırmızı** (`tests/monitor-inputs.test.ts`, 4 test):
  - Veritabanı düşükken `worker_failing`: `expected { failed: true, active: [] … }`.
  - Bozuk `cert.json` ile öbür koşullar: aynı hata.
  - Tek yoklama: `expected [ …(2) ] to have a length of 1 but got 2`.
  - Bastırmanın korunması testi bugünkü koda karşı yeşildi (tur bütünüyle düşüp hiçbir şey yazmıyordu). Bu bir koruma testidir.
- **Mutasyonlar** (hepsi geri alındı):
  - `planAlerts` okunamayan koşulu yok sayınca koruma testi düştü: `failed: false … sent` ile ikinci e-posta.
  - Tur okunamayan girdide "hatasız" sayılınca üç test düştü.
  - Yoklama koruması kaldırılınca tek yoklama testi düştü (`got 2`).
- **Biome:** `tests/smoke-offsite.test.ts`'teki iki dizgi, kaçışlı `\${…}` ile şablon dizgiye çevrildi.
  - `c4f4bad`'in kapısı aynı türden iki uyarı daha gösterdi: `tests/smoke.test.ts:274`, `:279`. İlk kapı raporu bunları göstermemişti.
  - Bu ikisi ayrı bir commit'te aynı biçimde düzeltildi. `biome check .`: 406 dosya, uyarı yok.
- **Kapı (`c4f4bad`, pre-commit):** 1440 geçti, 1 atlandı.
- **Belgeler:**
  - PRODUCT X16: girdi başına okuma, bastırma kaydı sınırı, tek yoklama.
  - RUNBOOK: `input` alanı, `worker_failing` satırı, tek yoklama, sınır.
  - DATA.md `:36`: `ops`'un koşu sonrası nabzı (madde 10).

## Devam noktası (2026-12-18, D1 sonrası)

- **D1:** `c4f4bad` (izleme) + `93ae71d` (Biome). Pre-commit tam kapı yeşil: 1440 geçti, 1 atlandı. `biome check .` uyarı vermiyor. Çalışma ağacı temiz.
- **D2'nin ilk adımı:** önce yalnız taşıma. `src/db/ops-run.ts` (290 satır) içindeki `certCheck` (`:140-152`, ADR-0015 §7) yeni `src/db/ops-cert.ts`'e taşınır.
  - Taşıma `tests/ops-run.test.ts` yeşilken yapılır, içerik değişmez.
  - Ardından madde 5'in kırmızı testi (saatlik sertifika denetimi) gelir. Sonra sırayla 2(a), 2(b), 7 ve 6, her biri önce kırmızı testle.
  - `tests/ops-run.test.ts` 270 satır; yeni testler 350'yi aşacaksa yeni bir test dosyasına girer.
- **Onaylı beş ayrıntı** ("İnceleme — kararlar", "Onay"):
  1. `ops` `backups/ops/`'a yazar; K1'in yolu `backups/ops/OFFSITE-SHA256SUMS`.
  2. Koşu kaydı `<stamp>.result.json`, içerik `{status, offsite}`.
  3. Budama yükleme düşünce de koşar. Son `BACKUP_LOCAL_KEEP` kopya ve en son başarılı yedek her zaman kalır; ADR-0015 ve RUNBOOK bunu açıkça yazar.
  4. Nesne adı `BACKUP_S3_OBJECT_KEY` (varsayılan `spendgate/backup.tar.age`); livecheck değeri betikten sabit `livecheck/backup.tar.age`.
  5. Varsayılan proje koruması yalnız çakışan kaynağa uygulanır. Kaynak D3'te koddan ve compose config'ten doğrulanır; büyük ihtimalle `--tls`'in 80/443'üdür. Çakışma bulunmazsa koruma yalnız `--tls`'e uygulanır.

## D2 — sapma

- **Taşıma.**
  - `certCheck`'le birlikte `writeJson` de `ops-run.ts`'ten çıktı. `ops-cert.ts` ve `<stamp>.result.json` ona ihtiyaç duyduğu için `ops-local.ts`'e taşındı (döngüsel içe aktarma olmasın diye).
  - `tests/cert-check.test.ts`'teki `openssl`/`makeCa` yalnız taşıma ile `tests/fixtures/tls.ts`'e alındı. Yeni sertifika testi gerçek bir TLS sunucusu kullanır. Taşımadan sonra `cert-check.test.ts` yeşil kaldı (3 test).
- **Yeni test dosyaları.** `tests/ops-cert.test.ts` (madde 5) ve `tests/ops-prune.test.ts` (2(b), 7). Bu testler `tests/ops-run.test.ts`'e eklenseydi dosya 350'yi aşardı.
- **Boyut.**
  - `ops-run.ts`, 2(b)'nin ilk halinde 304 satıra çıktı. `finishLocal` (kayıt + budama) yerel tarafa ait olduğu için `ops-local.ts`'e taşındı.
  - Son boyutlar: `ops-run.ts` 283, `ops-local.ts` 115, `ops-cert.ts` 55.
  - `src/server/monitor.ts`'e dokunulmadı (315).
- **Madde 5'in tasarımı.**
  - Saf karar `isCertCheckDue` (`src/domain/backup-policy.ts`): kayıt yoksa ya da ileri tarihliyse hemen, aksi halde 1 saatte bir denetlenir.
  - Tur tarafı `certTour` (`src/db/ops-cert.ts`); `tick`, yedek kararından önce onu çağırır.
  - Yeni log satırları: `ops.cert` (yalnız `status`) ve hata halinde `ops.cert_failed`.
- **Madde 2(b)'nin ayrıntısı.**
  - `<stamp>.result.json` yalnız koşunun dizini yazıldıysa yazılır. Kilit zaman aşımında dizin yoktur, kayıt da yazılmaz.
  - Kayıt yazılamazsa `ops.result_failed` loglanır ve koşu durumu değişmez. O kopya başarısız sayılır; en son başarılı yedek korunmaya devam eder.
  - Budama adımı (`step:"prune"`) artık başarısız koşuda da görünür.
- **Madde 7'nin ayrıntısı.** Kayıtlar dizinden önce silinir. Silme yarıda kalırsa geriye kayıtsız bir dizin kalır; o zaten budanacak bir kopyaydı ve sonraki budamada gider. Açılış temizliği `ops.partial_removed` loglar (yalnız sayı).
- **Davranışla değişen eski beklentiler (`tests/ops-run.test.ts`).**
  - `STEPS`'te artık `cert` yok.
  - Başarılı koşu `cert.json` yazmaz.
  - Yüklemesi düşen koşu `prune` adımını içerir.
  - Dizin listelerinde `<stamp>.result.json` görünür.
- **Test B'nin yeniden yazılması** ("kaydı olmayan dizin başarılı değildir").
  - İlk hali M1 mutasyonunu (eski ölçüt) yakalamadı: yükleme düşen koşunun kendi dizininde de `SHA256SUMS` vardı, eski ölçüte göre o da en yeni "başarılı"ydı.
  - Yeni kurgu: T1 başarılı; elle konmuş, kaydı olmayan daha yeni bir T2; T3 kilit zaman aşımı. Eski ölçüt T1'i siler.
  - Bu bir koruma testidir. D2 öncesi kod budamayı başarısız koşuda yapmadığı için onu da geçerdi; ayırt ediciliği M1 ile kanıtlandı.
  - M1'in ilk kurgusu da hatalıydı (`readFile` önce düştüğü için eski ölçüte hiç ulaşılmıyordu) ve düzeltildi.
- **Madde 6'nın kırmızısı.**
  - Kilidin alındığı an ile `BEGIN` arası için `BackupHooks`'a yeni bir test dikişi eklendi: `afterLock`.
  - İlk kırmızı yanlış nedenle düştü: `CONNECTION_CLOSED` hatası geldi, çünkü sessiz yeniden bağlanma henüz olmamıştı. Bu yüzden kancaya bağlantı kesildikten sonra 300 ms bekleme eklendi.
  - Bunun üzerine gerçek kırmızı görüldü: bugünkü kodla yedek kilitsiz yeni bağlantıda `complete` bitiyordu.
- **`restore-offsite.sh` testi metin üzerinedir.** Betik `cd "$REPO_ROOT"` yapar. Varsayılan yolu çalıştırarak sınamak, makinedeki gerçek `backups/ops/OFFSITE-SHA256SUMS`'a bağlı olurdu; merge'den sonra `ops` bu dosyayı yazınca test makineye bağımlı hale gelirdi.
- **`secret-scan`.** `backups/ops` listeye eklendi. `backups` taranırken `ops` klasörü bir yedek dizini sayılmaz (çift sayım yok).
- **Belgeler, plana ek.**
  - ADR-0015 §2'ye madde 6 eklendi (kilit ömrü ve `BEGIN` öncesi yoklama).
  - Bilinen sınır 8'e bir sonuç eklendi: o koşu yerel `OFFSITE-SHA256SUMS` satırı yazmaz, bu yüzden makine yerindeyken "current" geri yüklemesi 2. adımda "no line" ile durur. Çıkış yolu ADR'de ve RUNBOOK'tadır; kod değişmedi.
- **Değişmeyen, not.** `backups/ops/OFFSITE-SHA256SUMS` budanan kopyaların satırlarını tutmaya devam eder: günde bir satır büyür, geri dönüşte yalnız istenen satır okunur. Plan bunu kapsamıyordu.

## D2 — durum (2026-12-18)

- **Commit:** `8aa738e`. Önce yalnız taşıma yapıldı: `certCheck` → `src/db/ops-cert.ts`. `ops-run`, `ops-heartbeat` ve `restore-check` testleri taşımadan önce ve sonra yeşildi (31 test).
- **Kırmızılar** (yalnız değişen beklentiler yazıldı):
  - **Madde 5:**
    - `isCertCheckDue is not a function` (3 saf test).
    - Tur testi: `ENOENT … state/cert.json`. Yedek zamanı gelmemişken denetim hiç koşmuyordu.
    - "Koşu sertifikayı denetlemez": `expected true to be false`.
  - **2(a):** `tests/compose.test.ts`'te `"source": "./backups/ops"` beklendi, `"./backups"` geldi.
  - **2(b) ve 7** (`tests/ops-prune.test.ts`):
    - Budama testi: dizin listesinde 5 girdi beklendi, 4 geldi. Başarısız koşuda budama yoktu, `result.json` yazılmıyordu.
    - Açılış temizliği: `expected true to be false` (yarım kap duruyordu).
    - Test B'nin ilk hali kırmızıydı ama ayırt edici değildi; yeniden yazıldı ("D2 — sapma").
  - **Madde 6:**
    - Kilit `BEGIN`'den önce kaybolunca: `promise resolved "{ status: 'complete', …}" instead of rejecting`. Yedek kilitsiz yeni bağlantıda alındı.
    - Ömür testi: `expected [Function max_lifetime] to be null`.
  - **`secret-scan`:** `backups/ops/<stamp>` taranmadı (`POSTGRES_PASSWORD in backup 20261217T040000Z` yok).
  - **`restore-offsite`:** varsayılan yol `backups` idi.
- **Mutasyonlar** (hepsi geri alındı; `diff` ile karşılaştırıldı):
  - `tick`'te `certTour` çağrılmayınca tur testi düştü (`ENOENT`).
  - `isCertCheckDue`'dan `age < 0` kaldırılınca ileri tarih testi düştü.
  - 2(a): mutasyon kırmızının kendisidir (eski bağlama).
  - M1: `succeeded` eski ölçüte (`SHA256SUMS` var, `INCOMPLETE` yok) dönünce iki budama testi düştü.
  - M2: budama yalnız başarılı koşuda yapılınca budama testi düştü.
  - M3: kayıtlar silinmeyince budama testi düştü. M3b: yalnız `.offsite.json` silinmeyince yine düştü; bu mutasyon için budama testine dördüncü bir koşu (T4 başarılı → T1 kayıtlarıyla gider) eklendi.
  - M4: açılış temizliği kaldırılınca açılış testi düştü.
  - M5: `lock.check()` kaldırılınca kilit kaybı testi düştü (`complete` döndü).
  - M6: `max_lifetime: null` kaldırılınca ömür testi düştü.
  - M7: `secret-scan`'den `backups/ops` kaldırılınca yeni tarama testi düştü.
- **Kapı (`8aa738e`, pre-commit `npm run check`):**
  - 1452 test geçti, 1 atlandı; D1'e göre +12, tam olarak yeni testler kadar.
  - `check-skips`: 7/7.
  - `check-product-refs`: 178 kural.
  - `check-boundaries`: 359 dosya + 11 stil dosyası.
  - `biome check .`: 410 dosya, uyarı yok.
  - `knip` temiz; `test:replay` 34 test; `eval:ci` ve `vite build` geçti.
- **Belgeler:** PRODUCT X13/X14/X15, RUNBOOK (iki yedek türü, budama kuralı, kayıt dosyası, yarım kap, saatlik sertifika, kilit, geri dönüş yolu), DATA.md yedek satırı, ADR-0015 §2/§4/§7, bilinen sınır 4 ve 8.
- **Sıradaki adım:** D3, inceleme sonrasında.

## D2 — inceleme kararları (ürün sahibi, 2026-12-18)

D2 onaylandı.
- **Bulgu 1 (sınır 8, "no line"):** ADR-0015 §4 ve RUNBOOK'taki belge yeterli; kod değişmez.
- **Bulgu 2:** #123 (`idea`) açıldı. `OFFSITE-SHA256SUMS` budanan kopyaların satırlarını tutuyor ve günde bir satır büyüyor. Bu dilimde düzeltilmez.

## C9 — canlı kanıt listesi

Bu dosyada ayrı bir C9 listesi yoktu. Maddeler dosyanın içine dağılmıştı; burada kaynak satırlarıyla toplandı. Yeni madde sonuncusudur.
- G22.2: anahtar (`BACKUP_AGE_RECIPIENT`) ■ DUR #3'te istenir ve C9'da kapanır (`:10`).
- `--livecheck up [--tls] --ops` ile canlı kalkış (`:234`, `:348`).
- Stok `age` ile `restore-offsite.sh` (testte taklit kullanılır; `:255`, `:359`).
- `secret-scan`'in gerçek docker ile koşusu (testte sahte `docker` kullanılır; `:279`, `:348`).
- Deney (c): indirme kanıtı geri yükleme anahtarıyla alınır (`:904`).
- Gmail 24 saat denetimi (B7), C6b'den en az 24 saat sonra (`:1038`).
- **Varsayılan yığında `./backups/ops` (inceleme 2(a), D2):**
  - Gerçek (varsayılan) yığında `./backups/ops`'un ilk açılışta oluştuğu gösterilir.
  - `ops`'un oraya yazabildiği gösterilir: sahiplik ve izinler, makinede ve konteynerde `ls -ln` çıktısıyla, ilk koşudan sonra `<stamp>/`, `<stamp>.result.json` ve `OFFSITE-SHA256SUMS` ile.
  - Livecheck adlı `backups` hacmini kullandığı için bu yolu sınamaz. Kanıt yalnız varsayılan yığından alınır.

## Devam noktası (2026-12-18, D2 sonrası)

- **HEAD:** `97a9fdf` (D2 durumu). D2'nin kodu `8aa738e`'dedir. Bu bölüm ondan sonraki keşif commit'indedir.
- **Kapı (`8aa738e` ve `97a9fdf`, pre-commit):** 1452 test geçti, 1 atlandı. `biome check .` uyarı vermiyor. Çalışma ağacı temiz.
- **D2 kapandı:** ürün sahibi onayladı. Bulgu 1 yalnız belgede kalır; bulgu 2 #123'tür.
- **D3'ün ilk adımı:** kod yazmadan önce #106'daki çakışmanın gerçek kaynağı doğrulanır.
  - Kaynaklar: `scripts/smoke*.mjs`, `docker-compose.livecheck*.yml`, `docker-compose.yml`, ayrıca `docker compose config` ile `docker compose -p spendgate-livecheck … config` çıktıları.
  - Karşılaştırılacaklar: yayınlanan portlar, imaj etiketleri, adlı hacimler, ağlar ve konteyner adları.
  - Bulunan neden ve seçilen koşul "D3 — sapma"ya yazılır.
- **D3'ün onaylı ayrıntıları** ("İnceleme — kararlar", "Onay"):
  1. **Nesne adı:** `BACKUP_S3_OBJECT_KEY`, varsayılanı `spendgate/backup.tar.age` (üretim değişmez). Ad yükleme, `restore-check` ve `restore-offsite`'a gider.
  2. **Livecheck nesnesi:** `--ops` değeri `.env`'den değil betikten sabit verilir: `livecheck/backup.tar.age`. `.env`'deki `BACKUP_S3_OBJECT_KEY` livecheck'e geçmez.
  3. **Nabız:**
     - Allowlist'te `HEARTBEAT_URL`'in yerini `LIVECHECK_HEARTBEAT_URL` alır; ad sayısı 13 kalır.
     - Değer yığına `HEARTBEAT_URL` adıyla geçer; `.env`'deki `HEARTBEAT_URL` livecheck'e hiç gitmez.
  4. **Varsayılan proje koruması** yalnız çakışan kaynağa uygulanır. Kaynak büyük ihtimalle `--tls`'in 80/443'üdür. Çakışma bulunmazsa koruma yalnız `--tls`'e uygulanır ve bu bildirilir. Her livecheck'e uygulanmaz.
  5. **`restore-offsite --key <nesne adı>`:** varsayılanı üretim adıdır. Kırmızı test iki ad kullanır; yalnız istenen iner.
  - Bilinen sınır 8 ADR-0015 §4'e D2'de girdi. D3'te nesne adının yapılandırılabilirliği ve livecheck öneki aynı bölüme eklenir.
  - Belgeler: CLAUDE.md Commands, RUNBOOK, PRODUCT X11/X15 ve ADR-0015 §4.
- **D3'ten sonra:**
  - `npm run smoke`, `--livecheck up/down` (`--ops` olmadan) ve `npm run drill:restore`.
  - Ardından `gate-runner` + `adversarial-reviewer` ile yeniden inceleme, sonra ■ DUR #3.
  - Ayrıca ikinci Healthchecks denetimi gerekir: `LIVECHECK_HEARTBEAT_URL`, `.env`'e.

## D3 — sapma

- **#106'nın kaynağı (koddan ve `docker compose config`'ten, 2026-12-18).** Üç birleşim `config --format json` ile karşılaştırıldı: varsayılan (`-p spendgate`, `--profile tls` dahil), livecheck ve livecheck + TLS.
  - **İmaj etiketleri ayrı:** varsayılan `spendgate:2.0.0` / `spendgate-ops:2.0.0`; livecheck `spendgate:smoke` / `spendgate-ops:smoke`. `postgres:18`, `axllent/mailpit:latest` ve Caddy imajı ortak ama yalnız okunur imajlardır.
  - **Hacimler ve ağ ayrı:** hepsi proje adıyla önekli (`spendgate_pgdata` ↔ `spendgate-livecheck_pgdata`, `spendgate_default` ↔ `spendgate-livecheck_default`). `container_name` yok.
  - **Makine yolları:** varsayılan `./var/compose/storage`, `./backups/ops`, `./var/compose/tls`; livecheck hiçbirini bağlamaz (adlı hacimler, TLS'te `./var/livecheck`). Ortak olan yalnız `./Caddyfile:ro`.
  - **Çakışan tek kaynak makine portlarıdır:** API `127.0.0.1:3200` her livecheck'te (`--port` verilmezse) varsayılanla aynıdır. `--tls`'te ayrıca Mailpit `127.0.0.1:8125` ve vekilin `*:80`/`*:443`'ü; 80/443 yalnız varsayılan yığın da `tls` profiliyle açıksa çakışır.
  - **Sonuç:** tahmin ("büyük ihtimalle `--tls`'in 80/443'ü") eksikti. `--tls`'siz livecheck de 3200'de çakışır. "Çakışma bulunmazsa yalnız `--tls`" dalı uygulanmadı.
- **Seçilen koşul: proje değil, port koruması.**
  - Her `--livecheck up` (düz ve `--tls`, `--ops`'lu ya da değil), `up`'tan önce birleşik yapılandırmayı (`compose config --format json`) okur. Yayınlanacak portlardan biri `127.0.0.1`'de doluysa hiçbir şey kaldırmadan durur ve portu servis adıyla basar.
  - Üretim açıkken canlı kontrol `--port N` / `--mail-port N` ile yanında kalkar. Bu, onay 5'in gerekçesini karşılar (üretimi kapatmak gerekmez).
  - `upTls`'teki eski sabit 80/443 denetimi bu genel denetime katıldı (aynı `portTaken`).
  - `docker compose -p spendgate ps -q` koruması yazılmadı. CLAUDE.md'deki "`docker compose -p spendgate ps` must be empty first (#106)" metni ile RUNBOOK satırı kalktı. `--ops`'un veri çakışmaları (nesne ve nabız) ayrı adlarla giderildi.
  - Port denetimi ile `up` arasında yarış penceresi vardır; o arada port dolarsa compose eskisi gibi bağlama hatasıyla düşer.
- **Restore tarafında ad.** Planda yalnız "ad `restore-check` ve `restore-offsite`'a gider" yazıyordu. İkisi de adı `restoreReaderFromEnv`'den alır: `RESTORE_S3_OBJECT_KEY` (isteğe bağlı, boşsa üretimin adı, geçersizse adıyla reddedilir). `restore-offsite.sh --key` bu değişkeni ayarlar; varsayılanı üretimin adıdır ve kabuktan miras alınmaz (betik her zaman açıkça dışa aktarır).
- **Ad doğrulaması.** `isObjectKey` (`src/db/offsite.ts`): eğik çizgiyle ayrılmış parçalar, her parça `[A-Za-z0-9_-][A-Za-z0-9._-]*`, en çok 200 karakter. `ops`'ta geçersiz `BACKUP_S3_OBJECT_KEY` `config_error`'dır (adıyla).
- **Livecheck nesne adı.** Sabit ad `scripts/livecheck-env.mjs`'te durur (`.env` okuyan tek yer; ad oradan değil sabitten gelir). Allowlist 13 ad kaldı; `LIVECHECK_HEARTBEAT_URL` dönüşte `HEARTBEAT_URL` olur.
- **Boyut (Pre-Feature) — sıra hatası.** `src/db/offsite.ts` 297 satırdı. Ekleme önce yapıldı ve dosyayı 308'e çıkardı; plan bölmeyi eklemeden önce istiyordu. Testler yeşilken yalnız taşıma ile okuma tarafı (`OffsiteReader`, `restoreReaderFromEnv`, `s3Reader`) yeni `src/db/offsite-reader.ts`'e alındı. Son boyutlar: `offsite.ts` 236, `offsite-reader.ts` 76. İçe aktarmalar `restore-check.ts`, `restore-offsite.ts`, `tests/offsite.test.ts` ve `tests/restore-check.test.ts`'te güncellendi; taşımadan sonra altı dosya yeşil kaldı (81 test).
- **Compose ve `.env.example`.** `ops` bloğuna `BACKUP_S3_OBJECT_KEY: ${BACKUP_S3_OBJECT_KEY:-}` eklendi. Compose satırı testinden önce yazıldı; kırmızısı mutasyonla (satır silinince) gösterildi. `tests/env-example.test.ts` ops bloğunu okuduğu için yeni adı `.env.example`'da da ister; `LIVECHECK_HEARTBEAT_URL` de oraya ve gizli adlar listesine girdi.
- **Fake `docker`.** `tests/livecheck-ops.test.ts`'teki sahte `docker`, `config` çağrısında testin verdiği birleşik yapılandırmayı basar. Varsayılanda port yoktur, böylece eski testler makinedeki 3200/80/443'e bağlı değildir. Eskiden TLS testleri makinedeki 80/443'ün boş olmasına bağlıydı.
- **Kapsanmayan.** `restoreCheck`'in `key` seçeneğine ayrı test yazılmadı. `tests/restore-check.test.ts` 318 satır; ekleme Pre-Feature bölmesi gerektirirdi. CLI adı `restoreReaderFromEnv`'den alır, o da test edildi. Smoke üretimin adıyla koşar.
- **Belge sonucu, plana ek.** Livecheck'in `OFFSITE-SHA256SUMS`'ı kendi adlı hacmindedir. `--key livecheck/…` geri dönüşü makinedeki `backups/ops/OFFSITE-SHA256SUMS`'ı okursa 2. adımda "no line" ile durur. RUNBOOK'a `RESTORE_OFFSITE_BACKUPS=$(mktemp -d)` yolu yazıldı; kod değişmedi.
- **Tuhaflık:** #124. Livecheck `--ops` uyarıları üretimle aynı alıcıya aynı konu biçimiyle gider; ayırt edilemez.

## D3 — durum (2026-12-18)

- **Commit:** `f886de6`.
- **Kırmızılar** (21 test, dört dosya; uygulamadan önce koşuldu):
  - `tests/offsite.test.ts`:
    - Verilen adla PUT: `expected [ 'spendgate/backup.tar.age' ] to deeply equal [ 'livecheck/backup.tar.age' ]`.
    - `isObjectKey is not a function` (9 test).
    - `RESTORE_S3_OBJECT_KEY` okunması ve geçersiz adın reddi: dönüşte `key` yoktu, geçersiz ad kabul ediliyordu.
  - `tests/ops-prune.test.ts`:
    - Livecheck adıyla koşu yine `spendgate/backup.tar.age`'e yükledi.
    - Geçersiz ad: `promise resolved … instead of rejecting`.
  - `tests/restore-offsite.test.ts`:
    - `--key` ile indirme: `FAIL: unknown argument: --key`.
    - Geçersiz `--key`: aynı hata. Bu kırmızı bayrağın yokluğundan geldi; ayırt ediciliği M3 ve M4 ile gösterildi.
  - `tests/livecheck-ops.test.ts`:
    - Allowlist'te `LIVECHECK_HEARTBEAT_URL` yoktu (eksik ad mesajı, boş değer, `allow:HEARTBEAT_URL`).
    - Düz livecheck dolu portta kalktı (`expected +0 not to be +0`).
    - TLS livecheck port denetimi olmadan `up`'a geçti (`connect ECONNREFUSED`, beklenen `port <N>` yok).
  - Compose satırı ile `.env.example` adları kırmızısız yazıldı; kanıtları M10 ve `env-example` testidir ("D3 — sapma").
- **Mutasyonlar** (iki partide, hepsi geri alındı; `git diff` ile mutasyon kalıntısı arandı, yok):
  - M1: `uploadBackup` adı yok sayıp `OBJECT_KEY`'e PUT edince iki test düştü (offsite, ops-prune).
  - M2: `ops` adı geçirmeyince ops-prune'daki livecheck adı testi düştü.
  - M3: `isObjectKey` gevşeyince (boş ve `.` ile başlayan parça kabul) beş doğrulama testi, geçersiz `RESTORE_S3_OBJECT_KEY` testi ve `ops`'taki geçersiz `BACKUP_S3_OBJECT_KEY` testi düştü.
  - M4 (parti B, tek başına): okuma tarafı `RESTORE_S3_OBJECT_KEY`'i yok sayınca iki birim testi ve iki `--key` testi düştü.
  - M5: `restore-offsite.sh` adı dışa aktarmayınca "`--key` downloads the named object" düştü. Aynı partideki "refuses an invalid `--key`" M3'le de düşebilirdi; bu testin ayırt ediciliği M4'le (parti B) tek başına gösterildi.
  - M6: nabız yeniden adlandırılmayınca "hands compose the allowlist" düştü.
  - M7: livecheck nesne adı konmayınca aynı test düştü (`lckey`).
  - M8: düz livecheck'te port denetimi kaldırılınca düz koruma testi düştü.
  - M9: TLS'te port denetimi kaldırılınca TLS koruma testi düştü.
  - M10: compose'dan `BACKUP_S3_OBJECT_KEY` satırı silinince compose testi düştü.
- **Kapı (`f886de6`, pre-commit `npm run check`):**
  - 1477 test geçti, 1 atlandı; D2'ye göre +25, tam olarak yeni testler kadar (offsite 12, ops-prune 4, restore-offsite 3, livecheck 3, compose 1, env-example 2).
  - `check-skips`: 7/7. `check-product-refs`: 178 kural. `check-boundaries`: 360 dosya + 11 stil dosyası.
  - `biome check .`: 411 dosya, uyarı yok. `knip` temiz; `test:replay` 34 test; `eval:ci` ve `vite build` geçti.
- **Belgeler:**
  - CLAUDE.md Commands: allowlist'te `LIVECHECK_HEARTBEAT_URL`, livecheck nesnesi, port koruması (#106 metni kalktı), `restore-offsite --key`.
  - RUNBOOK: varsayılan yığınla birlikte çalışma, livecheck nabzı ve nesnesi, `--key`, livecheck geri dönüşünde boş `RESTORE_OFFSITE_BACKUPS`, yükseltme notundaki isteğe bağlı adlar.
  - PRODUCT X11 (canlı kontrol yığınının sınırı) ve X15 (yapılandırılabilir ad, `--key`).
  - ADR-0015 §4: nesne adı, livecheck öneki ve nabzı, #106'nın kaynağı ve koruması.
  - `.env.example`: `BACKUP_S3_OBJECT_KEY`, `LIVECHECK_HEARTBEAT_URL`.
- **Sıradaki adım (ürün sahibi söyleyince):**
  - `npm run smoke`, `--livecheck up/down` (`--ops` olmadan) ve `npm run drill:restore`.
  - Ardından `gate-runner` + `adversarial-reviewer` ile yeniden inceleme → ■ DUR #3.
  - `.env`'e ikinci Healthchecks denetimi (`LIVECHECK_HEARTBEAT_URL`) gerekir. Bu ad yokken `--livecheck up --ops` hiçbir şey kaldırmadan durur.

## D3 — inceleme kararları (ürün sahibi, 2026-12-18)

D3 onaylandı. Port düzeyindeki koruma doğru karar. D3b yeni bir oturumda yapılır; maddeleri aşağıdadır.
1. **`restoreCheck`'in nesne adı seçeneğine kendi testi.**
   - Önce `tests/restore-check.test.ts` (318 satır) yalnız taşıma ile bölünür ve yeşil kalır.
   - Sonra sıra: kırmızı test → yeşil → mutasyon. Mutasyonda `restoreCheck` adı yok sayıp `OBJECT_KEY`'i kullanınca test düşmelidir.
2. **#124 bu dilimde düzeltilir.**
   - Livecheck `--ops`'un uyarı e-postasının konusu, betikten sabit verilen bir etiket taşır (örn. `SpendGate alert [livecheck]: <koşul>`).
   - Üretimin konusu (`SpendGate alert: <koşul>`, `src/server/monitor.ts:181`) değişmez; etiket `.env`'den gelmez.
   - Önce kırmızı test, sonra mutasyon.
   - Belgeler: PRODUCT X16, RUNBOOK, CLAUDE.md. #124 PR ile kapanır.

## Devam noktası (2026-12-18, D3 sonrası)

- **HEAD:** `2a90503` (D3 durumu). D3'ün kodu `f886de6`'dadır. Bu bölüm ondan sonraki keşif commit'indedir.
- **Kapı (`f886de6` ve `2a90503`, pre-commit):** 1477 test geçti, 1 atlandı. `biome check .` uyarı vermiyor. Çalışma ağacı temiz.
- **D3 kapandı:** ürün sahibi onayladı.
- **D3b (yeni oturum):** "D3 — inceleme kararları"ndaki 1 ve 2. Her madde önce kırmızı testle başlar; yeşilden sonra mutasyonla kanıtlanır ve mutasyon geri alınır.
  - Madde 1'in ilk adımı yalnız taşımadır: `tests/restore-check.test.ts` bölünür.
  - Madde 2'de etiketin yığına nasıl geçtiği (ad ve yol) ve sabit metin keşifte koddan belirlenir. Seçim "D3b — sapma"ya yazılır. Üretimin konusu ve `.env` dokunulmaz kalır.
- **D3b'den sonra, aynı oturumda:**
  - `npm run smoke`, `--livecheck up/down` (`--ops` olmadan) ve `npm run drill:restore` koşulur. Sonuçlar "D3b — durum"a yazılır.
  - Ardından `gate-runner` + `adversarial-reviewer` ile yeniden inceleme, sonra ■ DUR #3.
  - `.env`'e ikinci Healthchecks denetimi (`LIVECHECK_HEARTBEAT_URL`) gerekir.

## D3b — sapma

- **Madde 1, kırmızı yok.** `restoreCheck`'in `key` seçeneği D3'te yazılmıştı. Bu yüzden yeni test bugünkü koda karşı yeşildir ve bir koruma testidir; ayırt ediciliği mutasyonla gösterildi ("D3b — durum").
  - Test tek bir `it`'tir: ad verilmeyince `head` ve `download` üretimin adını, `livecheck/backup.tar.age` verilince o adı alır. Sahte okuyucu çağrılan adları kaydeder (`keys()`).
- **Madde 1, taşıma.** `tests/restore-check.test.ts` 318 satırdı. CLI bloğu ile S3 okuyucu bloğu, yalnız taşıma ile yeni `tests/restore-check-reader.test.ts`'e alındı. `STAMP` ve `sha256` iki satırlık sabitler olarak oraya kopyalandı. Taşımadan sonra iki dosya yeşil kaldı (13 test, taşımadan önceki sayı). Taşımadan sonra 245 ve 86 satır; yeni testle `restore-check.test.ts` 258.
- **Madde 2, etiketin yolu (koddan).**
  - İzleme API sürecindedir (`src/server/index.ts`, `createMonitor({...env.monitor})`), `ops`'ta değildir. Etiket bu yüzden API'nin ortamından gelir.
  - Yeni ad `ALERT_SUBJECT_TAG`'dir ve `src/server/env.ts`'te `z.enum(["livecheck"])` olarak tanımlıdır. Kabul edilen tek değer `livecheck`'tir; başka değer API'yi açılışta adıyla durdurur, boş değer yok sayılır. Değer `monitor.subjectTag`'e girer.
  - Değer `docker-compose.livecheck.yml`'deki `api.environment`'ta sabit bir değişmezdir (`ALERT_SUBJECT_TAG: livecheck`); `${…}` yoktur, yani yorumlanmaz. `--tls` yığını bu dosyanın üstüne kurulduğu için etiketi taşır.
  - "Betikten sabit" kararı böyle uygulandı: değer betiğin seçtiği livecheck override dosyasındadır, `scripts/livecheck-env.mjs`'te değildir. Gerekçe: compose'un geçirmesi için varsayılan `docker-compose.yml`'e `${ALERT_SUBJECT_TAG:-}` satırı eklemek gerekirdi; bu satır üretimin `.env`'inden değer almayı mümkün kılardı.
  - Varsayılan compose ve smoke bu adı geçirmez; üretimin konusu `SpendGate alert: <koşul>` olarak kalır.
  - `--ops`'suz livecheck'te de etiket vardır, ama orada `ALERT_CHANNEL=disabled` olduğu için e-posta gitmez.
  - Konu biçimi: `SpendGate alert [livecheck]: <koşul>`.
- **Madde 2, boyut (Pre-Feature).** `src/server/monitor.ts` 315 satırdı. Durum dosyası yardımcıları (`readJson`, `startedAt`, `readIds`/`writeIds`, `writeHealth`, `readBackup`, `readCert`) testler yeşilken yalnız taşıma ile yeni `src/server/monitor-state.ts`'e alındı. İzleme testleri taşımadan önce ve sonra yeşildi (3 dosya, 25 test). Son boyutlar: `monitor.ts` 220, `monitor-state.ts` 114.
- **Madde 2, yeni test dosyası.** `tests/env.test.ts` 321 satır olduğu için env testleri yeni `tests/env-alert-tag.test.ts`'e girdi.
- **Compose testinde biçim.** `docker compose config --no-interpolate` override'lı birleşimde `environment`'ı `KEY=value` dizisi olarak verir, tek dosyada nesne olarak. Yeni compose testi iki biçimi de okur. İlk koşusu bu yüzden etiket eklendikten sonra da düştü; bu bir test hatasıydı ve kod değişmedi.

## D3b — durum (2026-12-18)

- **Madde 1:**
  - Taşımadan önce ve sonra yeşil (13 test).
  - Yeni test bugünkü koda karşı yeşil ("D3b — sapma").
  - M1: `restoreCheck` `o.key`'i yok sayıp `OBJECT_KEY`'i kullanınca test düştü: `expected [ 'spendgate/backup.tar.age', …(1) ] to deeply equal [ 'livecheck/backup.tar.age', …(1) ]`. Geri alındı; `git diff src/` boş.
- **Madde 2, kırmızılar** (uygulamadan önce, üç test):
  - `tests/monitor-inputs.test.ts`: etiketli konu beklendi, `Subject: SpendGate alert: dead_letters` geldi (`expected [ Array(1) ] to deeply equal [ Array(1) ]`).
  - `tests/env-alert-tag.test.ts`: `expected undefined to be 'livecheck'`.
  - `tests/compose.test.ts`: `expected undefined to be 'livecheck'`.
- **Madde 2, mutasyonlar** (iki partide, hepsi geri alındı; `git diff` ile kalıntı arandı, yok):
  - Parti A:
    - M2: konu etiketi yok sayınca izleme testi düştü.
    - M3: `ALERT_SUBJECT_TAG` `z.string()`'e gevşeyince env testi düştü (`expected [Function] to throw an error`).
  - Parti B:
    - M4: env değeri `monitor`'a geçirilmeyince env testi düştü.
    - M5: compose satırı silinince compose testi düştü.
- **Belgeler:**
  - PRODUCT X16: livecheck konusu, sabit etiket, tek değer.
  - RUNBOOK: livecheck "Uyarı konusu (#124)".
  - CLAUDE.md Commands: livecheck uyarı konusu.
  - #124 PR ile kapanır.
- **Commit:** `ea3c272`. Kapı (pre-commit `npm run check`): 1482 test geçti, 1 atlandı. D3'e göre +5, tam olarak yeni testler kadar (restore-check 1, monitor-inputs 1, env-alert-tag 2, compose 1). `test:replay` 34 test geçti, `eval:ci` ve `vite build` geçti.
- **Canlı koşular** (sırayla, aynı oturumda, 2026-12-18):
  1. **`npm run smoke` → çıkış 0.**
     - Onay zinciri: `POST /documents 201 EXTRACTED source=EINVOICE_XML`, `SUBMIT 200 RESERVED`, `approval e-mail in Mailpit after 56165 ms`, `APPROVE 200 POSTED`, `second APPROVE 410`, `32 JSON log lines, no LLM extraction attempt`.
     - Dış yedek: `ops uploaded 20261218T132304Z as version b81e14fb-…`. AC22.2 (age şifreli), AC22.4 (`OFFSITE-SHA256SUMS` satırı), AC22.5 (`restore-check` altı adım, `restore.ok`), AC22.9 (başarısız koşu "current"ı değiştirmedi) ve AC22.4 (ada göre silmeden sonra `versionId` ile indirme) satırları geçti.
     - Beş reddedilen istek: sürüm silme (Object Lock), yaşam döngüsü (AccessDenied), Object Lock değişikliği (AccessDenied), saklama kısaltma (Object Lock), sürümleme askıya alma (AccessDenied).
     - Bitiş satırları: `smoke-offsite: OK`, `smoke: OK`, ardından `down -v` (hacimler ve ağ silindi).
  2. **`npm run smoke -- --livecheck up` (`--ops` yok) → çıkış 0.**
     - Port koruması durdurmadı (3200 boştu): `livecheck: http://localhost:3200`.
     - `curl http://127.0.0.1:3200/healthz` → HTTP 200, `{"status":"ok","db":true,"storage":true,"heartbeat":"none","alerts":"disabled","offsite":"disabled"}`.
     - API konteynerinde `printenv`: `ALERT_SUBJECT_TAG=livecheck`, `ALERT_CHANNEL=disabled`. API `NODE_ENV=production`'da etiketle açıldı (#124'ün canlı kanıtı; e-posta kanalı kapalı olduğu için konu canlıda görülmedi, o `--ops` koşusunda C9'da görülür).
  3. **`npm run smoke -- --livecheck down` → çıkış 0.** 11 `Removed` satırı. Sonra `spendgate-livecheck` adlı konteyner 0, hacim 0.
  4. **`npm run drill:restore` → çıkış 0.**
     - `backup: snapshot dump, manifest and 6 archived file(s)`. Geri yüklemede `manifest.json: OK` ve `files.tar.gz: OK`. Şema `identical (880 lines, restrict tokens filtered)`.
     - Faz A: yedi koruma reddetti: `ledger_entries`, `audit_events` ve `admin_events`'te UPDATE ve DELETE, ayrıca USD belgenin EXTRACTED'a yükseltilmesi.
     - Faz B: `npm run check: PASS` (1482 geçti, 1 atlandı); `npm run test:e2e: PASS` (52 geçti).
     - Son satır: `restore-drill: PASS -> backups/20261218T132437Z`. Bu elle alınmış tatbikat yedeğidir; `backups/ops/`'a dokunulmadı.
- **Sıradaki adım (ürün sahibi söyleyince):** `gate-runner` + `adversarial-reviewer` ile yeniden inceleme → ■ DUR #3. `.env`'e ikinci Healthchecks denetimi (`LIVECHECK_HEARTBEAT_URL`) hâlâ gerekir.

## Yeniden inceleme (2026-12-18)

Kapsam `8d02793..a739a93`: D1, D2, D3 ve D3b. Bu bölümde düzeltme yapılmadı. Bulguların kanıt satırları elle doğrulandı: Ö1, D-a, D-b, D-c (yalnız `127.0.0.1` ve hata mesajı), D-d, D-e.

### Kapı (`gate-runner`, `a739a93`)

- **İlk koşu → çıkış 1.**
  - vitest yeşildi: 1482 geçti, 1 atlandı.
  - `test:replay`'de `tests/documents.test.ts`'ten 16 test düştü. Hepsi `tests/harness.ts:159` `uploadOk`'ta: `expected 401 to be 201`; ilki `expected 422 to be 201`, AC1.11 `expected 401 to be 403`.
  - `eval:ci` ve `vite build` bu yüzden koşmadı.
- **Neden: eşzamanlı koşu.** `adversarial-reviewer` aynı anda aynı `spendgate_test` veritabanında sekiz test dosyası koştu. Bunlar oturum tablolarını sıfırlayan suite'ler; 401'ler buradan gelir. Bu kod hatası değil, orkestrasyon hatasıdır: reviewer'a vitest koşma izni verildi.
- **Tek başına ikinci koşu → çıkış 0.**
  - vitest: 1482 geçti, 1 atlandı.
  - `check-skips`: 7/7. `check-product-refs`: 178 kural. `check-boundaries`: 363 dosya + 11 stil dosyası.
  - `biome check .`: 414 dosya, uyarı yok. `knip` temiz.
  - `test:replay`: 34/34. `eval:ci` (7 vaka) ve `vite build` geçti.
- `node scripts/check-skips.mjs --changed main` → çıkış 0 (28 değişen test dosyası).

### Kritik

Yok.

### Önemli

**Ö1. Üretimde geçerli ama yanlış bir nesne adı (`livecheck/…` ya da başka bir önek) sessizce kabul edilir.**
- Kanıt:
  - `src/db/ops-run.ts:64-67`: `z.string().refine(isObjectKey).default(OBJECT_KEY)`.
  - `src/db/offsite.ts:34-35`: `isObjectKey` yalnız biçime bakar.
  - `docker-compose.yml:135`: `BACKUP_S3_OBJECT_KEY: ${BACKUP_S3_OBJECT_KEY:-}`, yani değer `.env`'den gelir.
  - `src/db/ops-run.ts:282`: `ops.start` adı loglamaz.
  - `scripts/restore-offsite.sh:39`: `KEY="spendgate/backup.tar.age"`.
- Bozuk biçimli ad güvenlidir: `config_error` olur, `lastSuccessAt` korunur, izleme eşikte `stale_backup` verir.
- `.env`'de `BACKUP_S3_OBJECT_KEY=livecheck/backup.tar.age` olursa:
  1. Üretim livecheck nesnesine yazar.
  2. Sonraki `--livecheck up --ops`, boş kurulumun yedeğini aynı ada "current" olarak yükler.
  3. Varsayılan `restore-offsite.sh`, uyarı vermeden eski `spendgate/…` sürümünü indirir. `checkMeta` nesneyi yalnız kendi meta verisiyle karşılaştırdığı için geçer.
  4. İzleme koşul açmaz, nabız sürer.
- Varsayılandan farklı başka geçerli adlarda da 3. adım geçerlidir: varsayılan geri dönüş yanlış nesneyi indirir.
- Ters yön kapalı: livecheck üretimin nesnesine yazamaz (`scripts/livecheck-env.mjs:8`, sabit ad; `scripts/smoke.mjs:55-60` kabuktan yalnız `PATH`, `HOME` ve `DOCKER_*` geçirir).
- Olasılık düşük (operatör hatası), etkisi sessiz. Test yok.

### Düşük

**D-a. `lock.check()` ile `BEGIN` arasında pencere.**
- Kanıt: `src/db/backup-snapshot.ts:126-127`: `await lock.check();` ve hemen ardından `lock.sql.begin(...)`.
- `check` döndükten sonra ve `BEGIN` gönderilmeden bağlantı kopar da postgres.js sessizce yeniden bağlanırsa, işlem kilitsiz yeni bir backend'de başlar.
- Pencere mikrosaniyelerle ölçülür. Test (`tests/backup-snapshot.test.ts:171`, `afterLock` dikişi) yalnız `check`'ten önceki kopuşu sınar.
- Reviewer önerisi: pid denetimi işlemin ilk sorgusu olsun (`tx` içinde `pg_backend_pid()` ile `lock.pid` karşılaştırılır).
- `max_lifetime: null` doğru çalışıyor: `node_modules/postgres/src/pool.js:578-579` değer null iken yenileme zamanlayıcısı kurmaz.

**D-b. İleri tarihli damga (saat geri alınınca) budamayı ve zamanlamayı bozar.**
- Kanıt: `src/domain/backup-policy.ts:72-73`: sıralama metin olarak (`b.stamp.localeCompare(a.stamp)`), en son başarılı da buna göre seçiliyor (`newestFirst.find((x) => x.ok)`).
- Saat ileri tarihliyken `ok` damgalı bir kopya alındıysa, saat düzelince o kopya kalıcı olarak "en son başarılı" sayılır.
  - `BACKUP_LOCAL_KEEP` 0 ya da 1 ise her gerçek başarılı koşu, kendi bitişinde budanır.
  - Varsayılan 7 ile aynı şey, en az 7 ileri tarihli kopya varken olur.
- Aynı kökten:
  - `isDue` (`:45-52`) ileri tarihli `lastAttemptAt` ile saat yetişene kadar koşu başlatmaz.
  - İzlemede yaş negatif çıktığı için `stale_backup` açılmaz.
- `isCertCheckDue` bu durumu ele alıyor (`age < 0`); `isDue` ve `selectLocalPrune` almıyor. Test yok.
- B6 (uyku ve saat sıçraması) kapsamıyla ilgilidir. Kısmen D2'den önce de vardı.

**D-c. Port koruması: kapsam tam, sınırları belgeyle tam örtüşmüyor.**
- Denetlenen portlar:
  - Düz livecheck: yalnız API (postgres ve mailpit `!reset []`).
  - `--tls`: API, Mailpit ve vekilin 80/443'ü.
  - `--ops` port eklemez.
  - `--tls` olmadan `--mail-port` yok sayılır; Mailpit zaten yayınlanmıyor.
- Atlanan port yok. Yapılandırma, `up` ile aynı `-f`, `--profile` ve ortamla okunuyor (`scripts/smoke.mjs:76-81`).
- Sınırlar:
  1. `portTaken` yalnız `127.0.0.1`'e bağlanır (`scripts/smoke-livecheck.mjs:96`). 80/443 her arabirimde yayınlanır, bu yüzden yalnız LAN IP'sine ya da IPv6'ya bağlı bir dinleyici kaçar. O durumda compose eskisi gibi bağlama hatasıyla düşer; sonuç güvenli.
  2. Koruma kendi projesini ayırmıyor. Açık bir livecheck'i yeniden `up` etmek, kendi 3200'ü yüzünden reddedilir; çıkış yolu `down -v`'dir.
  3. Hata mesajı (`:118-119`) 80/443 için de `--port/--mail-port` öneriyor, ama 80/443 ayarlanamaz.
  4. PRODUCT X11, "başka portla kapatılmadan yanında kalkar" derken TLS istisnasını (80/443) yazmıyor. RUNBOOK ve ADR-0015 §4 bu istisnayı yazıyor.

**D-d. `LIVECHECK_HEARTBEAT_URL`, `secret-scan`'in `SECRET_NAMES` listesinde yok.** `scripts/secret-scan.mjs:19-28` `HEARTBEAT_URL`'i içeriyor ama bu adı içermiyor; oysa `.env.example` adı gizli olarak işaretliyor. Gerçek bir sızıntı yolu görülmedi; tutarsızlık.

**D-e. Gönderimden sonra `alerts.json` yazılamazsa aynı e-posta yeniden gider.** `src/server/monitor.ts:151-153`: hata dış `catch`'e düşer, sonraki tur aynı koşulu yeniden gönderir. Eskiden kalan bir sorun, gerileme değil.

**D-f. `ALERT_SUBJECT_TAG`'in TLS birleşiminde geçtiği test edilmiyor.**
- Yeni compose testi yalnız `docker-compose.livecheck.yml`'i okur.
- Koddan doğru: `docker-compose.livecheck-tls.yml` `api.environment`'a dokunmuyor, değer devralınıyor.
- Üretime geçemez: hiçbir compose dosyasında `env_file` yok, varsayılan compose adı geçirmez, `src/server/env.ts:115` yalnız `livecheck`'i kabul eder.

### Sorulan noktalar

- **Port koruması:** D-c.
- **Budama:**
  - **`result.json` yazılamazsa:** kopya başarısız sayılır, daha eski başarılı korunur (`src/db/ops-local.ts:69-71`, `:79-85`). `keep=0` ile yeni ve aslında sağlam kopya hemen budanır.
  - **Yarım silme:** kayıtlar dizinden önce silinir (`:101-103`). Geride kalan kayıtsız dizin başarısız sayılır ve sonraki budamada gider.
  - **`keep=0`:** izinli (`src/db/ops-run.ts:60`, `int(0, 365, 7)`). En son başarılı, silinecekler listesine hiç girmez (`src/domain/backup-policy.ts:77`; `tests/backup-policy.test.ts:84`). Başarısız bir koşunun budaması da onu silemez.
  - **İstisna:** ileri tarihli damga (D-b).
- **Kilit:** D-a.
- **İzleme:**
  - Okunamayan girdi bastırma kaydını korur (`src/domain/monitor.ts:85-88`): ikinci e-posta gitmez, okunamayan koşul yeni e-posta da açmaz. `logged` ve `notified` aynı kuralla güncellenir.
  - `probing` takılı kalamaz: `probeOnce` hatayı yakalar, `finally` değişkeni sıfırlar, `verify` SMTP zaman aşımlarıyla sınırlıdır.
  - Tur ile yoklama `probeState` üzerinde yarışabilir ama zararsızdır: en kötü `lastOkAt` `verify` süresi kadar geri gider.
- **Nesne adı:** Ö1.
- **D3b taşımaları:** gerçekten yalnız taşıma.
  - `src/server/monitor-state.ts`'teki dokuz fonksiyon, `06049f4:src/server/monitor.ts` ile birebir aynı.
  - `tests/restore-check-reader.test.ts`'e silinen satırların tamamı geçti.

### Önceki 10 bulgu

| # | Sonuç | Kanıt |
|---|---|---|
| 1 | Kapandı | `src/server/monitor.ts:113-139`, `src/domain/monitor.ts:42-48, 80-89`; `tests/monitor-inputs.test.ts:73, 92, 104` |
| 2 | Kapandı (kalan risk: D-b) | `docker-compose.yml:147-148`, `src/db/ops-local.ts:58-106`, `src/domain/backup-policy.ts:71-78`; `tests/ops-prune.test.ts:88, 115`, `tests/backup-policy.test.ts:74, 84` |
| 3 | Kapandı (ters yön açık: Ö1) | `scripts/livecheck-env.mjs:8, 61-64`, port koruması; `tests/livecheck-ops.test.ts` |
| 4 | Yalnız belgede (onaylı) | ADR-0015 §7, bilinen sınır |
| 5 | Kapandı | `src/db/ops-cert.ts:43-55`, `src/db/ops-run.ts:253`, `src/domain/backup-policy.ts:58-62`; `tests/ops-cert.test.ts:76, 94` |
| 6 | Kapandı (küçük pencere: D-a) | `src/db/ops-lock.ts:34`, `src/db/backup-snapshot.ts:126`; `tests/backup-snapshot.test.ts:171, 193` |
| 7 | Kapandı | `src/db/ops-local.ts:52, 101-103, 108-115`; `tests/ops-prune.test.ts:88, 133` |
| 8 | Yalnız belgede (onaylı) | ADR-0015 §4, bilinen sınır ve "no line" sonucu |
| 9 | Kapandı | `src/server/monitor.ts:186-193`; `tests/monitor-inputs.test.ts:123` |
| 10 | Kapandı | `docs/DATA.md`, nabız satırı |
| Biome | Kapandı | `biome check .` uyarı vermiyor |

### Doğrulanamayanlar

- Mutasyon sonuçları bu dosyadaki kayıtlardan alındı; yeniden koşulmadı.
- `tests/backup-snapshot.test.ts` reviewer tarafından koşulmadı (tek başına kapıda yeşil).
- Port koruması gerçek Docker ile yalnız boş 3200 durumunda denendi ("D3b — durum"); dolu port ve TLS birleşimleri yalnız sahte `docker` ile sınandı.

### Sıradaki adım

■ DUR #3: ürün sahibi Ö1 ve D-a…D-f için karar verir (düzelt, belgele ya da `idea` olarak park et).

## Yeniden inceleme — kararlar (ürün sahibi, 2026-12-18)

Kod yeni oturumda (D4) yazılır. Düzeltilecek her madde önce kırmızı testle başlar; yeşilden sonra mutasyonla kanıtlanır, mutasyon geri alınır.

### Düzeltilecekler

1. **Ö1, nesne adı.**
   - Varsayılan compose `BACKUP_S3_OBJECT_KEY`'i hiç geçirmez. Üretimde ad her zaman varsayılandır (`spendgate/backup.tar.age`).
   - Ad yalnız `docker-compose.livecheck*.yml`'de sabit olarak durur: `livecheck/backup.tar.age`. Bu, `ALERT_SUBJECT_TAG` ile aynı desendir.
   - `restore-offsite --key` aynen kalır.
2. **D-a, kilit.** Pid denetimi anlık görüntü işleminin ilk sorgusu olur.
3. **D-b, ileri tarihli son başarı.**
   - Son başarı 1 dakikadan fazla ileri tarihliyse yok sayılır. Kural `health.json`'dakiyle aynıdır.
   - Bu kural `isDue`'da ve izlemenin bayat yedek koşulunda uygulanır.
   - Budama tarafı (`selectLocalPrune`) ADR-0015'te bilinen sınır olarak belgelenir.
4. **D-c, port koruması.**
   - 80/443 doluyken mesaj port değiştirmeyi önermez; o portu kullanan şeyin kapatılmasını söyler.
   - Belgelenir:
     - Yoklama yalnız `127.0.0.1`'dedir.
     - Açık bir livecheck'i yeniden `up` etmek reddedilir.
     - PRODUCT X11'e TLS istisnası (80/443) yazılır.
5. **D-d.** `LIVECHECK_HEARTBEAT_URL`, `secret-scan`'in gizli adlar listesine girer.
6. **D-f.** `ALERT_SUBJECT_TAG`'in TLS yığınında da geçtiği test edilir.

### Belgelenecek (kod yok)

- **D-e.** `alerts.json` yazılamazsa aynı uyarı yeniden gidebilir; ilke "en az bir kez"dir. RUNBOOK ve ADR-0015'e yazılır.

### D4'ten sonra

1. Tam kapı.
2. `npm run smoke`.
3. `adversarial-reviewer` yalnız D4 farkını inceler. Reviewer, kapı koşarken test koşmaz ("Yeniden inceleme", Kapı).
4. ■ DUR #3.

## Devam noktası (D4 öncesi)

- **HEAD:** `a4ebe79` (yeniden inceleme). D3b'nin kodu `ea3c272`'de, durumu `a739a93`'tedir. Bu bölüm ondan sonraki keşif commit'indedir.
- **Kapı (`a739a93`, tek başına koşu):** 1482 test geçti, 1 atlandı. `test:replay` 34/34. `biome check .` uyarı vermiyor. Çalışma ağacı temiz.
- **D4'ün kapsamı:** "Yeniden inceleme — kararlar"daki altı düzeltme (Ö1, D-a, D-b, D-c, D-d, D-f) ve D-e'nin belgesi.
- **İlk adımlar ve dikkat edilecekler:**
  - **Ö1:**
    - `docker-compose.yml` ops bloğundaki `BACKUP_S3_OBJECT_KEY` satırı kalkar. `tests/compose.test.ts` ve `tests/env-example.test.ts` bu adı bugün istediği için beklentileri değişir; `.env.example` ve RUNBOOK'taki isteğe bağlı ad da kalkar.
    - Livecheck adı `scripts/livecheck-env.mjs`'ten compose override dosyasına taşınır. `tests/livecheck-ops.test.ts`'teki `lckey` beklentisi de buna göre değişir.
    - `ops`'un `BACKUP_S3_OBJECT_KEY` okuması ve `isObjectKey` doğrulaması kalır.
    - Belgeler: CLAUDE.md Commands, PRODUCT X15, ADR-0015 §4.
  - **D-a:** `src/db/backup-snapshot.ts`'te `lock.check()` yerine işlem içinde `pg_backend_pid()` ile `lock.pid` karşılaştırılır. Kırmızı test, kopuşu `check` ile `BEGIN` arasında yaratacak bir dikiş ister. Mevcut `afterLock` kopuşu `check`'ten önce yaratıyor.
  - **D-b:** Saf kural `src/domain/backup-policy.ts`'tedir (`isDue`). Bayat yedek koşulu `src/domain/monitor.ts`'te. 1 dakika eşiği `src/db/ops-heartbeat.ts`'teki kayıt kuralıyla aynıdır; ortak sabit kullanılması değerlendirilir.
  - **D-c:** `scripts/smoke-livecheck.mjs:116-120`'deki mesaj.
  - **D-d:** `scripts/secret-scan.mjs:19-28`.
  - **D-f:** `tests/compose.test.ts`. Dosya bugün 306 satır; ekleme 350'yi aşacaksa önce yalnız taşıma ile bölünür.
  - **Boyut:** `src/server/monitor.ts` 220 satır, `src/db/ops-run.ts` 283 satır. `tests/env.test.ts` (321) ve `tests/compose.test.ts` (306) 300'ün üstünde; bunlara ekleme yapılmadan önce Pre-Feature bölmesi gerekir, ya da testler yeni dosyaya girer.
- **Açık:** "Yeniden inceleme" bölümünde orkestrasyon hatası olarak geçen eşzamanlı test koşusu için issue açılıp açılmayacağı ürün sahibine soruldu, yanıt bekleniyor.
- **Sonra:** "Yeniden inceleme — kararlar"daki "D4'ten sonra" sırası. Ayrıca `.env`'e ikinci Healthchecks denetimi (`LIVECHECK_HEARTBEAT_URL`) gerekir.

## D4 — durum (2026-12-18)

Kapsam: "Yeniden inceleme — kararlar"daki altı düzeltme ve D-e'nin belgesi. Commit'ler:
- `2a4897c`: yalnız taşıma.
- `512f8e7`: düzeltmeler ve belgeler.

### Bölme (yalnız taşıma)

- `tests/compose.test.ts` 306 satırdı. `config`, `tpl` ve `Service` `tests/compose-config.ts`'e, #124 bloğu `tests/compose-livecheck.test.ts`'e taşındı. Dosya 261 satıra indi.
- Taşımadan önce de sonra da 16 `it` vardı. Pre-commit kapısı yeşildi: 1482 geçti, 1 atlandı.
- `config` çok dosya alacak şekilde (`config(...overrides)`) ancak sonraki commit'te değişti.

### Sapma

- **D-b:** Karar yalnız son başarıyı yok saymayı söylüyordu. `isDue`'da bu tek başına etkisizdir: ileri tarihli başarının denemesi de ileri tarihlidir. `attempt < slot` hiç doğru olmaz, `now - attempt` de negatiftir; koşu yine saat yetişene kadar başlamaz.
- Bu yüzden aynı 1 dakika kuralı `isDue`'da son denemeye de uygulandı. İzlemede yalnız son başarıya uygulandı.
- Döngü yaratmaz: koşu `lastAttemptAt`'i her seferinde `now` ile yazar. Reviewer da bunu doğruladı.
- Sabit tektir: `FUTURE_TOLERANCE_MS` (`src/domain/backup-policy.ts`). `src/db/ops-heartbeat.ts` artık bu sabiti kullanır; davranışı değişmedi.
- **Boyut:** `scripts/smoke-livecheck.mjs` ilk yazımda 301 satıra çıktı. Bölmek yerine yorum kısaltıldı, dosya 298 satır. Sınırların ayrıntısı RUNBOOK ve ADR-0015 §4'tedir.

### Kırmızılar (beklenen nedenle)

- **Ö1:**
  - `tests/compose-livecheck.test.ts`, varsayılan ve smoke compose ad geçirmez: `expected { …(21) } to not have property "BACKUP_S3_OBJECT_KEY"`.
  - Düz ve TLS livecheck: `expected '${BACKUP_S3_OBJECT_KEY:-}' to be 'livecheck/backup.tar.age'`.
  - `tests/env-example.test.ts`: `expected [ 'BACKUP_S3_OBJECT_KEY=' ] to deeply equal []`.
  - `tests/livecheck-ops.test.ts`: `to not include 'name:BACKUP_S3_OBJECT_KEY'`.
- **D-a:** `tests/backup-snapshot.test.ts`, kopuş `beforeBegin` dikişinde (`check()`'ten sonra, `BEGIN`'den önce): `promise resolved "{ status: 'complete', …(3) }" instead of rejecting`. Yedek kilitsiz bağlantıda tamamlanıyordu. Dikiş kırmızıdan önce, davranışı değiştirmeden eklendi.
- **D-b:**
  - `tests/backup-policy.test.ts`: `expected false to be true`, 3 gün ileri tarihli başarı ve deneme.
  - `tests/monitor.test.ts`: `expected [] to deeply equal [ 'stale_backup' ]`.
- **D-c:** `tests/livecheck-ops.test.ts`, vekil portu dolu: `expected 'smoke: port … (proxy) is in use o…' to match /stop what uses it/`.
- **D-d:** `tests/secret-scan.test.ts`: `to contain 'LIVECHECK_HEARTBEAT_URL in backup 202…'`.
- **D-f:** test ilk koşuda yeşildi. Bu beklenen bir sonuçtu, çünkü kod zaten doğruydu ("Yeniden inceleme", D-f). Kanıtı aşağıdaki M3 mutasyonudur.

### Mutasyonlar (hepsi geri alındı; `git diff` boş)

- **M1 (Ö1):** varsayılan compose'a `BACKUP_S3_OBJECT_KEY: ${BACKUP_S3_OBJECT_KEY:-}` geri eklendi. İki test düştü: compose (`to not have property`) ve `.env.example` (`expected [] to deeply equal [ 'BACKUP_S3_OBJECT_KEY=' ]`).
- **M2 (Ö1):** livecheck compose'da ad `spendgate/backup.tar.age` yapıldı. Düz ve TLS testleri düştü.
- **M3 (D-f):** TLS dosyasına `api.environment.ALERT_SUBJECT_TAG: ""` eklendi: `expected '' to be 'livecheck'`.
- **M4 (D-a):** pid denetimi eski yerine, `BEGIN`'den önceki `lock.check()`'e taşındı. Yeni test aynı nedenle düştü (`promise resolved … instead of rejecting`).
- **M5, M6 (D-b):** `isDue` ham `lastAttemptAt`'i, izleme ham `lastSuccessAt`'i kullandı. İki test düştü.
- **M7 (D-b):** tolerans 0 yapıldı. 1 dakika içindeki durumlar düştü (`expected true to be false`, `expected [ 'stale_backup' ] to deeply equal []`).
- **M8 (D-c):** vekil dalı hiç seçilmedi. Test düştü.
- **M9 (D-d):** ad `LIVECHECK_HEARTBEAT` diye yanlış yazıldı. Test düştü.

### Belgeler

- **Ö1:** CLAUDE.md Commands, PRODUCT X15, ADR-0015 §4, RUNBOOK (geri dönüş, livecheck nesnesi, isteğe bağlı adlar), `.env.example` (satır kalktı, yerine açıklama).
- **D-a:** ADR-0015 §2, PRODUCT X14, RUNBOOK.
- **D-b:**
  - ADR-0015 §3, ileri tarihli kayıt ve sapma.
  - ADR-0015 §4, `selectLocalPrune` bilinen sınır olarak.
  - ADR-0015 §5, bayat yedek.
  - PRODUCT X14 ve X16.
  - RUNBOOK: telafi, `stale_backup` satırı, budama sınırı ve elle silme.
- **D-c:** PRODUCT X11 (80/443 istisnası), ADR-0015 §4, RUNBOOK, CLAUDE.md Commands.
- **D-e:** RUNBOOK (Uyarılar), ADR-0015 §5, PRODUCT X16 ("en az bir kez").

### Kapı (`512f8e7`, tek başına; başka iş koşmadı)

- **Pre-commit ve ayrı `npm run check` → çıkış 0.**
  - vitest: 1489 geçti, 1 atlandı.
  - `check-skips` 7/7, `check-product-refs` 178 kural, `check-boundaries` 365 dosya + 11 stil dosyası, `check-ports` 12 port.
  - `biome check .`: 416 dosya, uyarı yok. `knip` temiz.
  - `test:replay` 34/34, `eval:ci` 7 vaka, `vite build` geçti.
- `node scripts/check-skips.mjs --changed main` → çıkış 0 (29 değişen test dosyası).

### Smoke (`512f8e7`)

- `npm run smoke` → çıkış 0: `smoke: OK`, `smoke-offsite: OK`.
- `ops` adı almadan varsayılan nesneye yükledi. AC22.2, AC22.4, AC22.5 (`restore-check` altı adım) ve AC22.9 geçti; Object Lock ve yetki retleri tamam. Her şey `down -v` ile kaldırıldı.

### İnceleme (`adversarial-reviewer`, yalnız `94c11c0..512f8e7`, test koşmadı)

- **Sonuç: CLEAN.** Kritik ya da önemli bulgu yok.
- Doğrulananlar:
  - Altı karar karşılanmış.
  - `2a4897c` yalnız taşımadır.
  - `beforeBegin` testi yanlış nedenle geçemez: kanca çağrılmasa yedek başarılı olur; "ops lock lost" mesajı başka yerden gelemez; `snapshots === 0` ayrıca denetleniyor.
  - D-b sapması yerindedir ve döngü yaratmaz.
  - Belgeler kodla tutarlı, 300 satırı aşan dosya yok, mutasyon kalıntısı yok.
- **Düşük notlar (D4 kapsamı dışında, karar bekliyor):**
  - **L1.** `src/domain/monitor.ts`: ileri tarihli `runningSince` hâlâ güvenilir sayılır, çünkü yaş negatif ve 1 saatten kısa görünür. Saat ileriyken `ops` bir koşunun ortasında ölür ve hiç kalkmazsa, `stale_backup` saat yetişene kadar bastırılır. `ops` ayaktaysa sonraki tur `run.json`'ı yeniden yazar ve durum kendiliğinden düzelir.
  - **L2.** "Ad `.env`'den değiştirilemez" doğrudur. Ama operatörün kendi `docker-compose.override.yml`'si ya da `run -e` adı yine ayarlayabilir; `ops` değişkeni hâlâ okur. Bu kazara değil, bilerek yapılacak bir değişikliktir.
- **Doğrulanamayanlar:** compose birleşimi ve postgres.js'in `begin()` sırasındaki yeniden bağlanma davranışı koddan akıl yürütülerek değerlendirildi. Kanıt olarak kapı ve smoke sonucu kullanıldı.

### Tuhaflık: `restore-offsite` zaman aşımı

- Bu durum commit'inin ilk pre-commit kapısı çıkış 1 ile bitti: 1488 geçti, 1 düştü.
- Düşen test: `tests/restore-offsite.test.ts`, "checks only its own line of a multi-line OFFSITE-SHA256SUMS, decrypts and names the drill". Hata `TestTimeoutError: Test timed out in 5000ms`.
- Aynı test önceki iki tam kapıda yaklaşık 1,1 sn sürdü. Dosya tek başına üç kez koşuldu; her seferinde 9/9 geçti, test 960 ms sürdü.
- D4 farkı `restore-offsite`'a dokunmuyor. Olası neden: dosyanın ilk testi, tam kapının yükü altında soğuk başlangıç bedelini ödüyor (`npm run offsite:fetch` ve `age`). Doğrulanmadı.
- Commit bir kez yeniden denendi; sonuç aşağıdaki commit'in kapısındadır. Issue açılıp açılmayacağı ürün sahibine bırakıldı.

### Sıradaki adım

■ DUR #3:
- Ürün sahibi L1 ve L2 için karar verir: düzelt, belgele ya da `idea` olarak park et.
- `restore-offsite` zaman aşımı için issue açılıp açılmayacağına karar verir.
- "Devam noktası (D4 öncesi)"nde açık kalan soru hâlâ yanıt bekliyor: eşzamanlı test koşusu için issue açılacak mı?

## Kapanış kuralları (ürün sahibi, 2026-12-18)

D4 kabul edildi; bu dilimin son kod turuydu. "D4 — durum"daki düşük notlar ve iki soru issue oldu:
- #125: L1, ileri tarihli `runningSince` bayat yedek uyarısını bastırabilir (`idea`).
- #126: L2, override dosyası ya da `run -e` ile nesne adı yine ayarlanabilir (`idea`). RUNBOOK'ta bir cümleyle belgelendi.
- #127: `restore-offsite` testinin tam kapıda tek seferlik 5 sn zaman aşımı (`bug`).
- #128: eşzamanlı test koşusu (`idea`). Reviewer'a test izni verilmez.

Kurallar:
1. **Yeni kod turu açılmaz.** Canlı kanıtta bir AC düşerse bu kritik sayılır ve yalnız o düzeltilir (önce kırmızı test).
2. **B2 kovası Object Lock COMPLIANCE, 30 gün.** Web arayüzü yalnız bunu sundu; ürün sahibinin kararıyla korundu.
   - Gerekçe: sunucu anahtarı için governance ile aynıdır (anahtarda `bypassGovernance` yok). Ana anahtar ya da hesap ele geçirilirse compliance daha güçlüdür, çünkü kimse kilidi kısaltamaz.
   - Bedeli: yanlış bir yükleme ve deney nesneleri 30 gün silinemez.
   - ADR-0015 (§4 "Kilit" ve "Sınır (K2)") ve RUNBOOK son belge commit'inde buna göre düzeltilir.
   - CI'daki MinIO governance'ta kalır (PRODUCT X11).
   - C5b deneyleri (K22.2 (a)–(d)) compliance kovasında okunur.
3. **Kalan sıra:** hesap adımları → `.env` → C5b → C6b → C9 → son belge commit'i (ADR-0015 Accepted) → `/slice-finish` → PR → merge.

## Devam noktası (■ DUR #3 sırasında)

- **HEAD:** `9c20cba` ("D4 — durum"). D4'ün kodu `512f8e7`'de, taşıma `2a4897c`'dedir. Bu bölüm ondan sonraki keşif commit'indedir.
- **Kapı (`512f8e7`, tek başına):** `npm run check` çıkış 0; 1489 geçti, 1 atlandı; `test:replay` 34/34. `npm run smoke` çıkış 0. `9c20cba`'nın pre-commit kapısı ikinci denemede 1489/1 ile geçti; ilk denemedeki zaman aşımı #127'dir.
- **Açılan issue'lar:** #125, #126, #127, #128.
- **Commit'lenmemiş:** RUNBOOK'taki #126 cümlesi ("Canlı kontrol ve yük", Nesne). Bu oturumda yalnız keşif dosyası commit'lendi; cümle son belge commit'ine girer.
- **Sıradaki:** "Kapanış kuralları"ndaki sıra. Önce hesap adımları ve `.env` gelir. Ürün sahibi bunları "Onaylı plan ayrıntıları (rev. 2)" altındaki "■ DUR noktaları ve ürün sahibinden istenenler"de yazıldığı gibi hazırlar: B2 (compliance 30 gün, kural 2), Gmail, Healthchecks (`HEARTBEAT_URL`, `LIVECHECK_HEARTBEAT_URL`) ve age.
- **C5b'nin ilk adımı:** `.env` hazır olunca, `check` ve `test:e2e` koşmazken (E5) yalnız sunucu anahtarıyla compliance kovasına ilk PUT yapılır.
  - Ölçülecekler: `requestChecksumCalculation:"WHEN_REQUIRED"` ile `Content-MD5` ve checksum başlığı olmadan kabul edilip edilmediği; `listBuckets`'ın gerekip gerekmediği ("Açık işler").
  - Sonra K22.2 deneyleri (a)–(d) gelir.
  - Sonuçlar bu dosyaya ve ADR-0015'e yazılır. Gizli değerler hiçbir komutta ya da çıktıda görünmez.

## ■ DUR #3 — sonuç (ürün sahibi, 2026-12-18)

Hesap adımları ve `.env` ürün sahibince tamamlandı. Değerler bu dosyaya yazılmaz.

- **B2:**
  - Kova `savak-yedek`, EU Central (uç `s3.eu-central-003.backblazeb2.com`), Private.
  - Object Lock COMPLIANCE, 30 gün (kapanış kuralı 2). Yaşam döngüsünde yalnız `daysFromHidingToDeleting=30`.
  - Anahtarlar b2 CLI ile kovaya bağlı üretildi:
    - `spendgate-server`: `listFiles`, `writeFiles`. `.env`'de (`BACKUP_S3_*`).
    - `spendgate-restore`: `listFiles`, `readFiles`. Yalnız Apple Passwords'te; gerektiğinde kabuktan `RESTORE_S3_*` ile verilir, `.env`'e girmez.
  - Ana anahtarın b2 CLI oturumu kapatıldı.
- **age:**
  - Homebrew'daki `age-keygen` varsayılan olarak post-quantum kimlik üretiyor (`age1pq…`, yaklaşık 2000 karakter). X25519 kararı (ADR-0015 §4) korundu.
  - Anahtar projenin `age-encryption` kütüphanesiyle bellekte üretildi, diske hiç yazılmadı.
  - USB yok. Özel anahtar Apple Passwords'te ve kâğıtta durur; iki kopya da alıcıyla (`BACKUP_AGE_RECIPIENT`) eşleşerek sınandı.
  - Geri yüklemede anahtar Passwords'ten yetkisi `700` olan geçici bir klasöre alınır, iş bitince silinir.
  - PQ alıcıya ileride geçiş: #129 (`idea`).
- **Healthchecks:** iki ayrı denetim. Üretim `HEARTBEAT_URL` (5 dk), canlı kontrol `LIVECHECK_HEARTBEAT_URL` (30 dk).
- **Gmail:** `smtp.gmail.com:465` (planda 587 yazıyordu; 465'te `secure`, ADR-0015 §9), gönderen hesap `savak.spendgate@gmail.com`, uygulama şifresi.
- **`.env`:** 14 ad dolu ve her biri bir kez: livecheck allowlist'inin 13 adı ve `HEARTBEAT_URL`. `ALERT_CHANNEL` yok.
- **Issue:** yalnız #129 açıldı (ikinci öneri yok).
- **#113 (yalnız bakıldı, değişmedi):** `ci.yml:86-99`'da `smoke` işinde `docker/login-action` adımı var (`if: env.DOCKERHUB_TOKEN != ''`, `DOCKERHUB_USERNAME` ve `DOCKERHUB_TOKEN` sırları). `gh secret list` boş döndü: depoda sır yok, adım şu an atlanıyor.

### Son belge commit'inde düzeltilecekler (eklenen)

- **USB → Apple Passwords + kâğıt, geçici kimlik dosyası yöntemi:**
  - ADR-0015 §4 "Özel anahtar" (`:48`).
  - RUNBOOK `:76`, `:79` (`/Volumes`), `:93` (`--identity` örneği).
  - `.env.example` `:82`.
  - CLAUDE.md Commands `:38` (`--identity /Volumes/<USB>/<identity>`).
  - Bu dosyada B4 ve "Rev. 1'den hâlâ geçerli olanlar"daki USB cümleleri tarihsel plandır; değişmez.
- **C9:** "Stok `age` ile `restore-offsite.sh`" maddesi "Passwords'ten alınan kimlikle restore" olur.
- **Governance → compliance (B2 kovası):** ADR-0015 §4 "Kilit" (`:35`), "Sınır (K2)", "Canlı kontrol öneki" (`:39`); RUNBOOK `:78`, `:162`; `.env.example` `:76`. PRODUCT X11 (CI'daki MinIO) governance'ta kalır.
- **PRODUCT X15 (ürün sahibi kararı, C5b düzeltmesi):** "kilit ve checksum başlığı göndermez" yerine "`x-amz-checksum-sha256` gönderir (B2 varsayılan saklamalı kovada zorunlu), kilit başlığı göndermez". Davranış değiştiği için PR'da "PRODUCT: değişmedi" satırı yazılmaz; `product-sync` bu değişiklikle karşılanır.
- **Bu dosyanın ön koşul satırları:**
  - G22.1 (`:9`): "varsayılan saklama governance 30 gün" → compliance 30 gün (kapanış kuralı 2).
  - G22.2 (`:10`): `age-keygen -o /Volumes/<USB>/…` → anahtar projenin `age-encryption` kütüphanesiyle bellekte üretildi, diske yazılmadı; özel anahtar Apple Passwords'te ve kâğıtta ("■ DUR #3 — sonuç").
- **Kod (not):** `scripts/restore-offsite.sh:6`, `:12` yorumları ve `:51` hata mesajı ("is the USB mounted?") USB der. Kapanış kuralı 1 gereği kod turu açılmaz; ürün sahibi karar verir.

## C5b — durum (2026-12-18)

### Koşu

- Yalnız sunucu anahtarıyla (`BACKUP_S3_*`), `check` ve `test:e2e` koşmazken (E5). `.env` süreç ortamına `tsx --env-file=.env` ile yüklendi; ortamda `RESTORE_S3_*` varsa betik durur.
- Betikler depo dışındadır (scratchpad, `c5b.mts` ve `c5b-b.mts`). Projenin kendi `s3Client`/`s3Store`'u kullanıldı (`src/db/offsite.ts:188-236`).
- Hiçbir değer basılmadı: yalnız uç, bölge, kova adı ve `versionId`'nin son 8 karakteri. Hata mesajları gizli değerlere karşı süzüldü.
- Kova `savak-yedek`, uç `https://s3.eu-central-003.backblazeb2.com`, bölge `eu-central-003`. Deney nesnesi `c5b/probe.bin` (üretim ya da livecheck adı değil).
- İlk koşuda v1 oluşmadığı için (b) ve saklama kısaltma gerçek sürüme karşı koşmadı. İkinci koşu (`c5b-b.mts`) bunları mevcut kilitli sürümde (`…22951029`) yineledi.

### Sonuçlar

| Deney | İstek (sunucu anahtarı) | Sonuç |
|---|---|---|
| `listBuckets` | `ListBuckets` | 403 `AccessDenied` ("not entitled"). Gerekmiyor: PUT ve sürüm listesi onsuz çalıştı. Kod onu çağırmaz. |
| **İlk PUT (projenin yolu)** | `s3Store.put`: `requestChecksumCalculation:"WHEN_REQUIRED"`, `Content-MD5` ve checksum başlığı yok | **400 `InvalidRequest`: "Content-MD5 OR x-amz-checksum- HTTP header is required for Put Object requests with Object Lock parameters".** Nesne oluşmadı. |
| PUT (SDK varsayılanı) | `PutObject`, varsayılan `WHEN_SUPPORTED` (CRC32 başlığı), `Buffer` gövde, `Content-MD5` yok | 200, `versionId=…22951029`, 98 bayt. |
| Sürüm listesi | `s3Store.listVersions`, `ListObjectVersions` | Çalışır (`listFiles` yeter). |
| (a) ada göre silme | `DeleteObject` (versionId yok) | 200, silme işareti (`…22951283`, latest). Önceki sürüm (`…22951029`, 98 bayt) listede kalır. K22.2'deki 2023 belgesi ("most recent version … is deleted") yanlış; `s3-delete-object` belgesi doğru. |
| (b) sürüm silme | `DeleteObject` + `VersionId` | 403 `AccessDenied`. `BypassGovernanceRetention` ile de 403. `DeleteObjects` toplu: `deleted=0`, `errors=[AccessDenied]`. |
| (c) kilitli ve gizli sürüm | `ListObjectVersions` | Sürüm `…22951029` her adımdan sonra listede, 98 bayt. Sunucu anahtarıyla `GetObject` 403, `HeadObject` 403, `GetObjectRetention` 403 (`readFiles` yok, beklenen). İndirme kanıtı plan gereği C9'da geri yükleme anahtarıyladır. |
| (d) kilit yapılandırması | `GetObjectLockConfiguration`, `PutObjectLockConfiguration` (aynı COMPLIANCE 30 gün) | ikisi de 403 |
| (d) yaşam döngüsü | `GetBucketLifecycleConfiguration`, `PutBucketLifecycleConfiguration` | ikisi de 403 |
| (d) saklama kısaltma | `PutObjectRetention` COMPLIANCE +1 gün; GOVERNANCE +1 gün + bypass | ikisi de 403 |
| (d) yasal tutma | `PutObjectLegalHold` OFF | 403 |
| (d) sürümleme | `GetBucketVersioning`, `PutBucketVersioning` Suspended | ikisi de 403 |

- Son durum: `c5b/probe.bin` altında bir sürüm (`…22951029`, 98 bayt) ve onu gizleyen silme işareti. Kova compliance olduğu için sürüm 30 gün silinemez; sonra `daysFromHidingToDeleting=30` ile gider. Kova alanında 98 bayt tutar.
- Kilidin bitiş tarihi sunucu anahtarıyla okunamadı (`GetObjectRetention` 403). C9'da geri yükleme anahtarıyla `HeadObject` okunabilir.

### Değerlendirme

- **K22.2 kapandı.** Sunucu anahtarı yalnız gizleyebilir ve üstüne yazabilir. Sürüm silemez; kilidi, saklamayı, yaşam döngüsünü ve sürümlemeyi değiştiremez, okuyamaz da. ADR-0015 §4 "Sınır (K2)" ölçümle doğrulandı.
- **AC düştü (kapanış kuralı 1, kritik): üretimin yüklemesi B2'de çalışmıyor.**
  - `s3Store.put` (`src/db/offsite.ts:203-219`) checksum başlığı göndermiyor. B2, varsayılan saklaması olan kovaya PUT için `Content-MD5` ya da bir `x-amz-checksum-*` başlığı istiyor.
  - Etkisi: her `ops` koşusu `upload_failed` olur. AC22.2 (makine dışı şifreli kopya), AC22.4 ve AC22.9 canlıda karşılanmaz.
  - CI bunu yakalamadı: MinIO aynı başlıksız PUT'u kabul ediyor ("C7 — durum", "C5b için ölçülen"). Rev. 2 bunu ölçülecek soru olarak bırakmıştı.
  - **Düzeltme önerisi (onay bekliyor, önce kırmızı test):** `PutObjectCommand`'a eldeki SHA-256'yı `ChecksumSHA256` olarak vermek (onaltılıktan base64'e). İstemci `WHEN_REQUIRED` kalır. Değer verildiğinde SDK'nın başlığı olduğu gibi göndermesi ve akış gövdesine iz başlığı eklememesi beklenir; doğrulanmadı, kırmızı test ve B2 PUT'u gösterir. Yerel SHA-256 hesabı zaten var, ek okuma yok.
    - Kırmızı test: `tests/offsite.test.ts:311` bugün tersini sabitliyor ("no lock or checksum header": `x-amz-checksum*` ve `content-md5` yasak). Test, `x-amz-checksum-sha256`'nın gövdenin SHA-256'sı (base64) olmasını ve kilit başlığı ile `content-md5`'in yine gitmemesini isteyecek şekilde değişir; bugün başlık gitmediği için düşer. `:268`'deki `WHEN_REQUIRED` testi değişmez.
    - Canlı kanıt: düzeltmeden sonra aynı `s3Store.put` ile `c5b/probe.bin`'e tek PUT (yeni 30 günlük kilitli sürüm), ardından G22.1'in KALAN'ı kapanır.
    - "`x-amz-checksum-sha256`'ya dayanılmaz" kuralı (rev. 1 yanıt 7) değişmez: başlık depo kabulü içindir; bütünlük kanıtı yine şifreli kap, `OFFSITE-SHA256SUMS` ve içerideki `SHA256SUMS`'tır.
    - Seçenekler: (1) `ChecksumSHA256` (öneri); (2) ek `Content-MD5` hesabı (ikinci özet, B2 mesajı kabul ediyor ama ölçülmedi); (3) istemciyi `WHEN_SUPPORTED`'a almak (ölçülen tek başarılı yol `Buffer` gövdeydi; akış gövdesinde SDK iz başlıklı `aws-chunked` gönderir ve `signedBodySha256` ara katmanıyla çakışır, ölçülmedi).
- **ADR-0015'e yazılacaklar (son belge commit'i):** yukarıdaki tablo; `listBuckets` gerekmez; PUT'un checksum başlığı zorunluluğu ve düzeltmesi.

### Sıradaki adım

■ DUR: ürün sahibi düzeltme seçeneğini onaylar. Sonra düzeltme commit'i (önce kırmızı test, tam kapı, `npm run smoke`), B2'de tek PUT ölçümü, ardından C6b.

## C5b — düzeltme (ürün sahibi onayı: seçenek 1, 2026-12-18)

Kapanış kuralı 1: canlıda düşen AC'nin yalnız bu düzeltmesi. Öncesinde RUNBOOK'taki #126 cümlesi ayrı commit'lendi (`a55fbe1`), ağaç temizdi.

### Kırmızı

- `tests/offsite.test.ts` "no lock or checksum header" testi değişti ("…x-amz-checksum-sha256, and no lock header or trailer"):
  - `x-amz-checksum-sha256` gövdenin SHA-256'sının base64'ü olmalı.
  - Gitmemesi gerekenler: `x-amz-object-lock*`, başka `x-amz-checksum-*`, `content-md5`, `x-amz-sdk-checksum-algorithm`, `x-amz-trailer`, `x-amz-decoded-content-length`; `content-encoding` `aws-chunked` içermemeli.
- Düzeltmeden önce beklenen nedenle düştü: `expected undefined to be 'c6maIS0g…'` (başlık hiç gitmiyordu).

### Düzeltme

- `src/db/offsite.ts` `s3Store.put`: `PutObjectCommand`'a `ChecksumSHA256: Buffer.from(meta.sha256, "hex").toString("base64")`. İstemci `WHEN_REQUIRED` kalır (`:268`'deki test değişmedi). Belge yorumu güncellendi: başlık depo kabulü içindir, bütünlük age kabı ve `SHA256SUMS`'tadır.
- Testte SDK değeri düz başlık olarak gönderdi; iz başlığı ve `aws-chunked` yok, `x-amz-content-sha256` hâlâ imzalı gövde özeti.
- Dosya 242 satır.

### Mutasyonlar (ikisi de geri alındı; `git diff` yalnız düzeltmeyi gösteriyor, 26/26)

- M1: base64 yerine onaltılık (`ChecksumSHA256: meta.sha256`) → test düştü (`expected '58808fb7…' to be 'WICPt9C6…'`).
- M2: alan kaldırıldı → test düştü (`expected undefined to be 'XqzQs9SU…'`).

### Kapı ve smoke (tek başına; başka iş koşmadı)

- `npm run check`: çıkış 0. 1489 geçti, 1 atlandı; `test:replay` 34/34.
- `npm run smoke`: çıkış 0. `smoke-offsite`: `ops` yükledi (MinIO başlığı doğrular), AC22.2 şifreli, AC22.4 `OFFSITE-SHA256SUMS` eşleşti, AC22.5 `restore-check` altı adım, AC22.9 başarısız koşu "current"ı değiştirmedi, ada göre silmeden sonra sürüm indirildi, sürüm silme, yaşam döngüsü, kilit, saklama kısaltma ve sürümleme değişiklikleri reddedildi. `down -v` yapıldı.

### B2 (sunucu anahtarı, `s3Store.put`, `c5b/probe.bin`)

- PUT kabul edildi (2xx): `versionId=…24139772`, 86 bayt.
- Sürüm listesi: `…24139772` 86 bayt latest; `…22951029` 98 bayt (C5b'nin ilk sürümü). Silme işareti (`…22951283`) artık latest değil.
- Yeni sürüm de compliance kilidinde 30 gün kalır. **G22.1'in KALAN'ı kapandı.**

### Tek PUT (koddan doğrulandı)

- Yükleme tek `PutObjectCommand`'dır (`src/db/offsite.ts:207`, çağıran `:158`). `@aws-sdk/lib-storage` bağımlılıklarda yok (`package.json:65` yalnız `@aws-sdk/client-s3`); `src/` ve `scripts/`'te `CreateMultipartUpload`, `UploadPart` ya da `Upload` geçmiyor. Çok parçalı yükleme kullanılmıyor.

### ADR-0015'e eklenecekler (son belge commit'i)

- C5b tablosu ve `listBuckets`'ın gerekmediği.
- PUT'un checksum başlığı zorunluluğu (B2, varsayılan saklamalı kova) ve `x-amz-checksum-sha256` düzeltmesi; MinIO başlıksız PUT'u kabul eder, CI bunu yakalayamaz.
- **Bilinen sınır:** yükleme tek PUT'tur; S3 tek PUT'ta nesne başına 5 GB sınırı koyar. Şifreli yedek 5 GB'ı aşarsa yükleme düşer ve koşu `upload_failed` olur (bayat yedek uyarısı 26 saatte gelir). Çok parçalı yükleme eklenmedi.

### Sıradaki adım

■ DUR: C6b'ye ürün sahibi söyleyince geçilir.

**Kabul (ürün sahibi, 2026-12-18):** C5b düzeltmesi kabul edildi. PRODUCT X15 son belge commit'inde düzeltilir (yukarıdaki liste).

## Devam noktası (C6b öncesi)

- **HEAD:** `f55b399` ("C5b — düzeltme"); düzeltme kodu `45cc94c`, RUNBOOK #126 `a55fbe1`. Bu bölüm ondan sonraki keşif commit'indedir. Çalışma ağacı temiz.
- **Kapı (`45cc94c`, tek başına):** `npm run check` çıkış 0; 1489 geçti, 1 atlandı; `test:replay` 34/34. `npm run smoke` çıkış 0. Sonraki commit'lerin pre-commit kapıları aynı sayılarla geçti.
- **Kapanan:** G22.1, K22.2. **Açık:** G22.2 ve G22.4 (KALAN), C6b, C9, son belge commit'i.
- **C6b yeni oturumda yapılır** (ürün sahibi kararı). `check` ve `test:e2e` koşmazken (E5); gizli değerler basılmaz.

### C6b adımları

1. **Ön denetim:** `docker compose -p spendgate ps` ve `-p spendgate-livecheck ps`; açık bir livecheck varsa önce `--livecheck down` (#106 koruması `up`'ı reddeder). Port 3200 boş olmalı, doluysa `--port N`.
2. **Kalkış:** `npm run smoke -- --livecheck up --ops` (`--tls` olmadan; sertifika koşulu "yapılandırılmamış" kalır). `.env`'den yalnız allowlist'in 13 adı okunur. Eksik ad varsa hiçbir şey kalkmadan adlar basılır.
   - Beklenen: `/healthz`'te `heartbeat:"configured"`, `alerts:"configured"`, `offsite:"configured"`; API açılış logunda `external heartbeat: none` olmamalı.
3. **İlk gerçek yükleme:** `ops`'ta kayıt yok, ilk tur hemen koşar (`isDue`). `docker compose -p spendgate-livecheck logs ops` içinde yükleme satırı ve `ops.heartbeat`.
   - B2'de `livecheck/backup.tar.age` sürümü: `versionId`, boyut (sunucu anahtarıyla sürüm listesi, C5b betiğinin deseniyle). Üretimin `spendgate/backup.tar.age` adı oluşmamalı.
   - Livecheck'in `backups` hacminde `<stamp>/`, `<stamp>.result.json` (`status:"ok"`), `<stamp>.offsite.json`, `OFFSITE-SHA256SUMS`.
4. **Nabız yeşil:** izleme turu 5 dk'da bir GET atar. Healthchecks'te "Savak Live Check" denetimi yeşile döner; zaman not edilir.
5. **Uyarıyı tetikleme (`worker_failing`):** `docker compose -p spendgate-livecheck stop postgres`.
   - İşçi 60 sn'de bir döner (`WORKER_INTERVAL_MS` varsayılanı, `src/server/env.ts:130`); 3 hatalı tur (`MONITOR_WORKER_FAILED_TOURS`) koşulu açar, izleme turu (5 dk) e-postayı gönderir. Beklenen: durdurmadan yaklaşık 3–10 dk sonra tek e-posta, konu `SpendGate alert [livecheck]: worker_failing`. Koşul açıkken nabız atılmaz.
   - Aynı arıza için ikinci e-posta gitmemeli (en az iki tur daha beklenir).
   - `docker compose -p spendgate-livecheck start postgres`: ilk hatasız turda koşul kapanır, nabız döner.
   - İsteğe bağlı: koşul kapandıktan sonra yeniden tetiklemek yeni bir e-posta üretmeli (AC22.6).
6. **Yığın durunca alarm:** `npm run smoke -- --livecheck down`. "Savak Live Check" süre (30 dk) ve tolerans dolunca kırmızıya döner, alarm ürün sahibinin kişisel adresine gider. Zaman not edilir (son nabız → alarm).
7. **Gmail 24 saat denetimi (B7):** C6b'nin kalkış zamanından en az 24 saat sonra, C9'da. Gmail güvenlik sayfasında kilit ya da şüpheli giriş uyarısı olmamalı. Kalkış zamanı C6b durumuna yazılır, denetim zamanı oradan hesaplanır.
   - Not: livecheck 6. adımda iner; yoklama (60 dk'da bir giriş) yalnız yığın açıkken sürer. 24 saatlik giriş deseni isteniyorsa yığın C9'a kadar açık bırakılır ve 6. adım C9'a kayar. Karar ürün sahibinindir.

### Ürün sahibinden istenecek gözlemler

- **Gelen kutusu (`savak.spendgate@gmail.com`):** uyarı e-postalarının sayısı, konusu ve geliş saati; gövde yalnız koşul adını, sayıyı ve zamanı taşımalı. Spam klasörü de denetlenir.
- **Telefon bildirimi:** uyarı e-postası telefona bildirim olarak düştü mü, saati.
- **Healthchecks:** "Savak Live Check" durumu (yeşil zamanı, son ping, kırmızıya dönüş zamanı) ve alarmın kişisel adrese gelip gelmediği. Üretim denetimi (`HEARTBEAT_URL`) bu sırada hiç ping almamalı.
- **B2 web arayüzü (isteğe bağlı):** `livecheck/backup.tar.age` sürümü ve kilit bitiş tarihi.

### C6b'den sonra

C6b durumu commit'lenir ve G22.4'ün KALAN'ı kapanır. Sonra C9 (geri yükleme anahtarı ve özel anahtar gerektiren adımlar ürün sahibine kopyalanabilir komutlarla verilir, uzunluk korumalı), son belge commit'i, `/slice-finish`.

## C6b — durum (2026-12-19, saatler +03)

**Değişiklik (ürün sahibi kararı, 2026-12-19):** 6. adımda yığın indirilmedi. Yalnız `api` ve `ops` durduruldu (`docker compose -p spendgate-livecheck stop api ops`). Alarm gelince ikisi yeniden başlatıldı. Yığın C9'a kadar açık kalır; Gmail 24 saat denetimi ve uyku testi bu yığında yapılır. Bu, "C6b adımları" 7. maddedeki notun kararıdır.

Koşulan komutlar gizli değer basmadı. `api`/`ops` logları dosyaya alınıp `hc-ping`, `healthchecks.io`, `age1…`, `AGE-SECRET`, `backblazeb2.com` desenleriyle tarandı: 0 eşleşme. `check` ve `test:e2e` bu sırada koşmadı (E5).

### 1. Ön denetim (13:19:04)

- `-p spendgate` ve `-p spendgate-livecheck`: konteyner yok. Port 3200 boş. `vitest`/`playwright` süreci yok.

### 2. Kalkış (13:19:10 → 13:20:34)

- `npm run smoke -- --livecheck up --ops` çıkış 0. **Kalkış zamanı: 2026-12-19 13:20:34 (+03).**
- `/healthz`: `{"status":"ok","db":true,"storage":true,"heartbeat":"configured","alerts":"configured","offsite":"configured"}`.
- API açılış logu: `external heartbeat: configured` (`none` yok).

### 3. İlk gerçek yükleme (13:20:33 → 13:20:34)

- `ops.start offsite:"enabled"` → `ops.cert status:"unconfigured"` → adımlar `backup`, `build-info`, `verify`, `encrypt`, `upload` (10:20:33.267Z → 10:20:34.878Z), `prune`, `mark`, `clean` → `ops.retention` (0/0/0/0) → `ops.run status:"ok"` → `ops.heartbeat record:"healthy" sent:true` (10:20:34.897Z).
- Hacim (`/app/backups`): `20261219T102033Z/`, `20261219T102033Z.result.json` (`{"status":"ok","offsite":"configured"}`), `20261219T102033Z.offsite.json`, `OFFSITE-SHA256SUMS` (`42edc273…f7036  20261219T102033Z.tar.age`).
- `offsite.json`: anahtar `livecheck/backup.tar.age`, `versionId …u01797675633764`, 102616 bayt, SHA-256 `OFFSITE-SHA256SUMS` ile aynı.
- B2 sürüm listesi (yalnız sunucu anahtarı, `tsx --env-file=.env`, depo dışı betik `c6b-list.mts`, projenin `s3Store.listVersions`'ı; ortamda `RESTORE_S3_*` yok):
  - `livecheck/backup.tar.age`: 1 sürüm, `…u01797675633764`, 102616 bayt, latest.
  - `spendgate/backup.tar.age`: 0 sürüm. Üretimin adı oluşmadı.

### 4. Nabız yeşil

- **Gözlem (ürün sahibi):** "Savak Live Check" yeşil; üretim denetimi gri, "last ping never".

### 5. `worker_failing` (13:30:02 → 14:15:33)

- 13:30:02 `stop postgres`.
- 13:30:33 ilk izleme turu: `monitor tour failed input:"dead_letters" err:"DrizzleQueryError <- Error code=ENOTFOUND"`. Tur başarısız sayıldı, nabız atılmadı (`monitor.ts:107-111`, `shouldBeat` `tourFailed`). Son nabız 13:25:33'teki turdur.
- 13:35:33 `monitor conditions active:"worker_failing"` (durdurmadan 5 dk 31 sn sonra). `monitor alert failed` yok.
- **Gözlem (ürün sahibi):** `savak.spendgate@gmail.com` kutusuna tek e-posta, 13:35. Konu harfi harfine `SpendGate alert [livecheck]: worker_failing` (#124 doğru). Gövde: `Condition: worker_failing / Count: 5 / At: 2026-12-19T10:35:33.214Z / See docs/RUNBOOK.md for how to close it.` Telefonda bildirim sesi yoktu; e-posta kutuda görüldü.
- 13:40:33'ten 14:10:33'e 7 tur daha koştu (hepsi yalnız `dead_letters` hatası). İkinci uyarı e-postası gitmedi.
- **Gözlem (ürün sahibi):** Healthchecks `DOWN | savak-livecheck` 14:00:34, kişisel adrese, "grace time passed", son ping 35 dk önce (Success).
  - Değerlendirme: K3'e uygun (ADR-0015 §5, "nabız yalnız aktif koşul yokken"). 13:25:33 + 5 dk + 30 dk = 14:00:33. Planda bu alarm 6. adımda bekleniyordu. Postgres 35 dakikadan uzun kapalı kaldığı için (ürün sahibinin gözlemi beklenirken) 5. adımda da geldi. Bir AC düşmedi.
- 14:13:55 `start postgres`. 14:14:33 işçi turu hatasız. 14:15:33 izleme turu: koşul kapandı (`alerts.json` `notified:[]`, `logged.json` `logged:[]`), `health.json` `{"at":"…T11:15:33.261Z","beat":true}`.
- **Gözlem (ürün sahibi):** `UP | savak-livecheck` 14:15:33, kesinti 14 dk 58 sn, toplam ping 4, "OK, all checks up".
- İsteğe bağlı yeniden tetikleme (AC22.6) yapılmadı.

### 6. Durdurma alarmı (`api` + `ops`; 14:25:07 → 15:23:37)

- Son nabız 14:20:33 (`health.json` `beat:true`). 14:25:07 `stop api ops` (14:25:33 turundan önce). `postgres` ve `mailpit` açık kaldı.
- **Gözlem (ürün sahibi):** `DOWN | savak-livecheck` 14:55:36, "Last Ping 35 minutes ago" (son nabız → alarm 35 dk 3 sn).
- 15:18:36 `start api ops` (gözlem yanıtı geldikten sonra). `/healthz` yine üçü de `configured`. `ops.start offsite:"enabled"`; yedek koşmadı (son başarı 13:20, süresi gelmedi); 15:21:38 `ops.cert unconfigured`.
- İzleme açılışta yoklamadan hemen sonra bir tur koşar (`monitor.ts:204-218`). 15:23:37 turunda `health.json` `beat:true`; koşul ve uyarı satırı yok.
- **Gözlem (ürün sahibi):** `UP | savak-livecheck` 15:18:40, "The downtime lasted 23 minutes, 4 seconds", toplam ping 6; denetim yeşil. Değer önce başka bir Claude oturumunun notuyla geldi, ürün sahibi bu oturumda doğruladı.

### Kapanan ve kalan

- **G22.3 ve G22.4'ün KALAN'ları kapandı** (`:11`, `:13`).
- Yığın `spendgate-livecheck` açık (`--ops`, `--tls` yok). C9'a kadar kalır.
- **Gmail 24 saat denetimi (B7):** en erken **2026-12-20 13:20:34 (+03)**, C9'da. Gmail güvenlik sayfasında kilit ya da şüpheli giriş uyarısı olmamalı.
- Telefon bildirimi gelmedi. E-posta teslim edildi; bildirim telefondaki posta uygulamasının işidir, ürünün değil. Bu yüzden issue açılmadı.
- Sıradaki: C9, son belge commit'i, `/slice-finish`.

## C9 — koşu planı (taslak, ürün sahibi onayı bekleniyor)

Kapsam: "C9 — canlı kanıt listesi"nin tamamı ve ürün sahibinin 2026-12-19 ekleri. Kod turu kapalıdır. Canlıda bir AC düşerse durulur, düzeltme yazılmadan karar beklenir. Gizli değer ekrana basılmaz; logda değer görünürse durulur. `check` ve `test:e2e` C9 boyunca koşmaz (E5).

### Koddan çıkan bulgular (planı belirleyenler)

- **Yük altında yedeği tetikleyecek yapılandırma yolu yok.**
  - `ops` her 60 sn'lik turda `isDue`'ya bakar (`src/db/ops-run.ts:250-263`). Durum dosyası her turda `ops_state/run.json`'dan yeniden okunur (`:110-113`).
  - `isDue` (`src/domain/backup-policy.ts:41-60`) yalnız şu iki durumda koşar:
    - son deneme bugünkü slottan eskiyse (`attempt < slot`);
    - son başarı 24 saatten eskiyse ve son deneme en az 1 saat önceyse.
  - Slot `BACKUP_DAILY_AT`'tir (varsayılan `03:00`, `ops-run.ts:59`). Varsayılan compose onu `.env`'den geçirir (`docker-compose.yml:125`). Livecheck `--env-file /dev/null` ile koşar ve `.env`'den yalnız 13 adı alır; `BACKUP_DAILY_AT` bunların arasında değil.
  - Bugünkü deneme 13:20:33'te, slottan (03:00) sonra yapıldı. Bu yüzden yığın açıkken bir sonraki koşu 2026-12-20 03:00'tedir. `ops`'u yeniden başlatmak da koşu açmaz.
  - Kod yazmadan iki yol var:
    - (a) `run.json`'daki `lastAttemptAt`'i bugünkü slottan önceye çekmek;
    - (b) yükü 2026-12-20 03:00'te koşmak.
  - **■ Karar K1.**
- **`restore-drill.sh --from` yalnız iki adım koşar** (`scripts/restore-drill.sh:151-165`): `spendgate_restore_drill` ve `var/storage/restore_drill`'e geri yükler, manifesti ve `/healthz`'i doğrular, raporu mühürler. `check` ve `test:e2e` koşmaz (onlar yalnız fixture kipinin B evresindedir). Parola `PGPASSWORD`'den ya da `.env`'deki `POSTGRES_PASSWORD`'den, betiğin kendisi okur.
- **`restore-offsite.sh` 2. adımı** `RESTORE_OFFSITE_BACKUPS/OFFSITE-SHA256SUMS` varsa o kopyanın satırını doğrular, yoksa "machine gone" der ve yalnız meta veri denetimine güvenir (`scripts/restore-offsite.sh:66-77`). Livecheck'in özeti makinede değil, `backups` hacmindedir. Önerilen yol: özet `docker compose cp` ile boş `mktemp -d` klasörüne kopyalanır, böylece 2. adım da sınanır. Kopyalanmazsa adım "machine gone" yolunu sınar. **■ Karar K4.**
- **`secret-scan`** `docker ps -aq` ile bütün konteynerleri (durmuş `migrate`/`seed` dahil), `docker volume ls -q` ile bütün hacimleri tarar (`scripts/secret-scan.mjs:144-178`). Livecheck'in 5 hacmi ve `spendgate_pgdata` kapsamdadır.
- **Uyku:** `pmset -g` → `sleep 1 (sleep prevented by caffeinate, powerd, sharingd, Claude, Aibo)`. Kendiliğinden uyku engelli; test elle uyutmayla yapılır (Apple menüsü → Uyku).
  - RUNBOOK "Uyku" ("Uyanınca `ops` telafi koşusunu yapar") yalnız uyku slotu (03:00) aştıysa doğrudur; aşmadıysa koşu olmaz.
  - Kod doğru. RUNBOOK cümlesi son belge commit'inde düzeltilir.
- **Varsayılan yığın gerçek üretimdir.** `docker-compose.yml` `.env`'i olduğu gibi okur. Sonuçları:
  - Üretimin `HEARTBEAT_URL`'i ilk kez ping alır; yığın sonra inerse üretim denetimi alarm verir.
  - İlk `spendgate/backup.tar.age` sürümü `spendgate_pgdata`'daki veriyle yüklenir ve compliance kilidiyle 30 gün silinemez.
  - Uyarılar etiketsiz gider.
  - `spendgate-ops:2.0.0` imajı makinede yok, önce `docker compose build` gerekir. `./backups/ops` henüz yok; bu, ilk açılış kanıtı için iyidir.
  - **■ Karar K2.**

### Kararlar (onay bekleyen)

- **K1 (yük):** (a) önerilir. 4. maddedeki komut `run.json`'u `ops` konteynerinin içinde geçici dosya + `rename` ile atomik yazar. Yalnız `lastAttemptAt` `2026-12-18T23:59:00.000Z` olur, `lastSuccessAt` korunur. Sonraki turda (≤ 60 sn) koşu açılır ve `ops` dosyayı kendi kaydıyla yeniden yazar. Bu bir durum düzenlemesidir, kod değil. (b) seçilirse 4. madde 2026-12-20 02:58'e kayar.
- **K2 (varsayılan yığın):** 11. madde üretimi gerçekten başlatır. Ürün sahibi üç şeye karar verir: yığının açık kalıp kalmayacağı, `--profile tls` ile mi kalkacağı ve ilk üretim sürümünün o anki `spendgate_pgdata` verisiyle yüklenmesinin kabul edilip edilmediği.
- **K3 (uyku):** iki seçenek var.
  - Önerilen: gece uykusu. 03:00'ı aşar, telafi koşusunu kanıtlar.
  - Alternatif: gündüz ≥ 40 dk uyku. Yalnız Healthchecks DOWN/UP'ı kanıtlar, koşu olmaz.
- **K4 (özet kopyası):** kopyalanması önerilir (yukarıda).

### Sıra

#### 1. Ön denetim — ben

- Komut: `docker compose -p spendgate-livecheck ps`; `curl -s localhost:3200/healthz`; `pgrep -fl "vitest|playwright"`; `age --version`; `git status --short`.
- Ardından sunucu anahtarıyla B2 sürüm listesi: `npx tsx --env-file=.env <scratchpad>/c6b-list.mts`. Ortamda `RESTORE_S3_*` varsa betik durur.
- Beklenen: 5 servis (`api`, `ops`, `postgres`, `mailpit` açık; `migrate`/`seed` çıkmış). `/healthz` üçü de `configured`. Kapı süreci yok. `age v1.4.0`. Ağaç temiz. `livecheck/backup.tar.age` 1 sürüm, `spendgate/backup.tar.age` 0 sürüm.
- Bitti: hepsi beklendiği gibi. Değilse durulur.

#### 2. Yük altında yedek (K1-a) — ben

- Önce: `docker compose -p spendgate-livecheck exec -T postgres psql -U spendgate -d spendgate -Atc "select count(*) from documents"` (taban; beklenen 0).
- Yük (arka planda): `LOAD_PASSWORD=livecheck-pass-1234 npm run load:xml -- --origin http://localhost:3200 --count 60 --per-minute 25`. Parola belgelenmiş placeholder'dır (CLAUDE.md); yaklaşık 2,4 dk sürer.
- Yük başladıktan yaklaşık 30 sn sonra:
  - Komut: `docker compose -p spendgate-livecheck exec -T ops node -e '<run.json oku; lastAttemptAt="2026-12-18T23:59:00.000Z"; .run.json.tmp yaz; rename>'`
  - Konteyner yoludur, depo yolu değil. `guard-bash` engellerse ürün sahibi aynı komutu `!` ile koşar.
- Beklenen kanıt:
  - `ops.step backup` zamanı yükün başı ile sonu arasında, ardından `verify`, `encrypt`, `upload`, `ops.run status:"ok"`.
  - `<stamp>.result.json` `status:"ok"`.
  - `<stamp>/manifest.json` → `public.documents` = N, `0 < N <` yük sonundaki sayı (`select count(*) from documents`). Yük anlık görüntüden sonra da yazmaya devam etmiştir.
  - B2'de `livecheck/backup.tar.age` 2 sürüm, yenisi latest. `OFFSITE-SHA256SUMS` 2 satır.
  - `load:xml` çıkış 0.
- Bitti: koşu `ok` ve örtüşme sayıyla gösterildi. Koşu `failed` ya da `INCOMPLETE` olursa AC22.1 düşmüştür → dur.

#### 3. Deney (c) ve kilit tarihleri — ürün sahibi, kendi Terminal'inde

- 4. maddeyle aynı betikte koşar; aşağıda.
- Ben `<scratchpad>/c9-probe.mts`'i yazarım. Betik yalnız `RESTORE_S3_*`'ı okur ve projenin `s3Client`'ını kullanır. İki iş yapar:
  - `c5b/probe.bin`'in `…22951029` ile biten gizli sürümünü (`ListObjectVersions` ile bulunur) `GetObject` ile indirir; boyut ve SHA-256 basar.
  - Bu sürüm ile `livecheck/backup.tar.age`'in latest sürümüne `HeadObject` yapar; `ObjectLockMode` ve `ObjectLockRetainUntilDate` basar.
- Hiçbir anahtar ya da uç adresi basılmaz.
- Beklenen kanıt: `probe.bin` 98 bayt, indirme 200. İki sürümde `COMPLIANCE`; bitiş tarihleri sırasıyla yaklaşık 2027-01-17 ve yükleme tarihi + 30 gün.
- Bitti: indirme başarılı ve iki kilit tarihi okundu (C5b'deki deney (c) kapanır).

#### 4. Passwords'ten alınan kimlikle `restore-offsite` (livecheck nesnesi) — ürün sahibi, kendi Terminal'inde

- Ben `<scratchpad>/c9-owner.sh`'i yazarım (gizli değer içermez). Ürün sahibi `bash <yol>` ile koşar. Betik kendi sürecinde şunları yapar, değerler süreç bitince gider:
  1. `umask 077`; `D=$(mktemp -d)`; `chmod 700 "$D"`; `stat -f %Lp "$D"` → `700`.
  2. Sırayla `IFS= read -rs` ile (ekrana yansımaz) `RESTORE_S3_ENDPOINT`, `RESTORE_S3_REGION`, `RESTORE_S3_BUCKET`, `RESTORE_S3_ACCESS_KEY_ID`, `RESTORE_S3_SECRET_ACCESS_KEY` ve özel anahtar istenir.
     - Uzunluk korumaları: anahtar kimliği tam 25, anahtar ≥ 31, özel anahtar tam 74 ve `AGE-SECRET-KEY-1` ile başlar.
     - Biri tutmazsa yalnız adı ve "uzunluk tutmadı" basılır, betik hiçbir şey indirmeden çıkar.
  3. Özel anahtar `"$D/identity.txt"`'e yazılır (0600). Değişken hemen `unset` edilir.
  4. `trap` (EXIT) her çıkışta kimlik dosyasını ve klasörü siler.
  5. 3. madde: `npx tsx <scratchpad>/c9-probe.mts`.
  6. `B=$(mktemp -d)`. K4 onaylıysa `docker compose -p spendgate-livecheck cp ops:/app/backups/OFFSITE-SHA256SUMS "$B/"`.
  7. `RESTORE_OFFSITE_BACKUPS="$B" bash scripts/restore-offsite.sh --identity "$D/identity.txt" --key livecheck/backup.tar.age`
  8. Temizlik: `rm -P "$D/identity.txt"`, `rmdir "$D"`; `test ! -e "$D" && echo "identity dir removed"`. `B` silinir. Betik sonunda `env | grep -c '^RESTORE_S3_'` → `0`.
- Beklenen kanıt satırları:
  - `restore-offsite: 1/4 download and metadata check`.
  - `2/4 local summary` ve `<stamp>.tar.age: OK` (K4 kopyasız ise `no local OFFSITE-SHA256SUMS (machine gone)…`).
  - `3/4 decrypt with stock age…`, `4/4 inner SHA256SUMS`, beş `: OK` satırı.
  - `PASS -> var/restore-offsite/<stamp>`. `<stamp>` 2. maddenin damgasıdır.
  - `identity dir removed`; `0`.
- Bitti: PASS, klasörün silindiği denetlendi, ortamda `RESTORE_S3_*` yok. Ürün sahibi yalnız bu satırları bana aktarır. **G22.2'nin KALAN'ı kapanır.**

#### 5. İndirilen yedekle tatbikat — ben

- Komut: `bash scripts/restore-drill.sh --from var/restore-offsite/<stamp>` (port 3300 boş olmalı; `lsof -iTCP:3300`).
- Beklenen kanıt: `restore-drill: 1/2 restoring …`, `2/2 sealing the report`, `restore-report.txt: OK`, `restore-drill: PASS -> …/restore-report.txt`. Raporda manifest 0 farkla doğrulanır ve `/healthz` 200 döner.
- Bitti: çıkış 0. Düşerse AC22.5 düşmüştür → dur.

#### 6. `secret-scan` gerçek docker ile — ben (4. madde temizlendikten sonra)

- Önce `docker ps -a` ve `docker volume ls`'te livecheck'in konteynerleri ve 5 hacmi görülür.
- Komut: `npm run secret-scan`
- Beklenen kanıt: çıkış 0; özet satırı `…, <N> containers, <M> volumes`. N, `docker ps -aq | wc -l`'e; M, `docker volume ls -q | wc -l`'e eşit. Bulgu satırı yok.
- Bitti: çıkış 0 ve sayılar eşit. Çıkış 1 olursa AC22.3 düşmüştür → dur. Çıkış 2 (tarama düştü) olursa durulur.

#### 7. Uyku testi (K3) — uyutmayı ürün sahibi yapar, okumayı ben

- Önce (ben): son `health.json`, `run.json`, B2 sürüm sayısı, `date -u` (makine) ve `docker compose -p spendgate-livecheck exec -T ops date -u` kaydedilir.
- Ürün sahibi: Apple menüsü → Uyku. Gece seçeneğinde uyku 03:00'ı aşar; kalkınca bana yazar.
- Uykuda beklenen: Healthchecks `DOWN | savak-livecheck` son nabız + 35 dk (kişisel adres). Savak kutusuna e-posta gelmez; konteynerler de uyur.
- Uyanınca beklenen:
  - İlk izleme turunda `health.json` `beat:true`, Healthchecks `UP`.
  - Gece seçeneğinde `ops`: tek koşu (`ops.step backup` … `ops.run status:"ok"`) ve B2'de bir sürüm daha. Çift koşu yok.
  - `stale_backup` ya da `worker_failing` e-postası yok. Son başarı < 26 saat; uyanışta tek tur işçi hatası olabilir, eşik 3'tür.
  - Makine ile konteyner saati arasında birkaç saniyeden fazla fark yok.
- Gözlem (ürün sahibi): DOWN ve UP e-postalarının saatleri, savak kutusunda e-posta olmadığı.
- Bitti: DOWN/UP görüldü, gece seçeneğinde tek telafi koşusu loglandı, fazladan e-posta yok. Fazla ya da eksik e-posta olursa ya da nabız yanlış anda atılırsa → dur.

#### 8. `ALERT_EMAIL_TO` yeniden sınama — bekler (ürün sahibi kararı)

- Ön koşul: ürün sahibi adresi seçer ve `.env`'de `ALERT_EMAIL_TO`'yu kendisi değiştirir (ajan `.env`'i okumaz).
- Yığın `.env`'i yalnız kalkışta okur. Karar livecheck inmeden gelirse `--livecheck down` + `up --ops` gerekir. Bu boş yeni kurulum demektir, yeni ilk yükleme sürümü oluşur ve 2–7. maddelerin kanıtları korunur. Karar 11. maddeden sonra gelirse sınama varsayılan yığında yapılır.
- Komut (ben): `docker compose -p <proje> stop postgres`. Yaklaşık 8 dk sonra (koşul ~5–6 dk'da açılır) `start postgres`. 35 dakikayı aşmamak için en geç 25 dk içinde başlatılır.
- Beklenen kanıt: `monitor conditions active:"worker_failing"`; tek e-posta yeni adrese. Konu livecheck'te `SpendGate alert [livecheck]: worker_failing`, varsayılanda `SpendGate alert: worker_failing`. Koşul kapanınca `beat:true`. Healthchecks alarmı yok.
- Gözlem (ürün sahibi): yeni adreste tek e-posta (konu, saat), eski adrese gitmediği.
- Bitti: tek e-posta doğru adreste.

#### 9. Gmail 24 saat denetimi (B7) — ürün sahibi + ben, en erken 2026-12-20 13:20:34 (+03)

- Ben: `docker compose -p spendgate-livecheck logs --no-color --since 2026-12-19T10:20:00Z api | grep -c "alert smtp probe failed"` → `0`.
- Ürün sahibi: `savak.spendgate@gmail.com` → Google Hesabı → Güvenlik → "Son güvenlik etkinlikleri". Kilit, "şüpheli giriş engellendi" ya da uygulama parolası iptali olmamalı.
- Bitti: ikisi de temiz.

#### 10. Livecheck iniş — ben (9. maddeden sonra)

- Komut: `npm run smoke -- --livecheck down`. `down -v` hacimleri siler; B2'deki livecheck sürümleri kilit bitene kadar kalır.
- Beklenen: `docker compose -p spendgate-livecheck ps -a` boş; 3200 boş.
- Bitti: ikisi de boş.

#### 11. Varsayılan yığında `./backups/ops` (K2) — ben

- Önce: `ls -ln backups/ops` → yok.
- Komut: `docker compose build`, ardından `docker compose up -d` (K2'ye göre `--profile tls` eklenir; önce `nc -z 127.0.0.1 80/443` 1 dönmeli).
- Beklenen kanıt:
  - Makinede `ls -ln backups/ops`: klasör ilk açılışta oluştu.
  - `docker compose exec -T ops ls -ln /app/backups`: `<stamp>/`, `<stamp>.result.json`, `<stamp>.offsite.json`, `OFFSITE-SHA256SUMS`; konteynerde uid 999 sahipliği ve makinedeki karşılığı.
  - `result.json` `status:"ok"`. `ops` logunda `ops.run status:"ok"`.
  - B2'de `spendgate/backup.tar.age` 1 sürüm.
  - Gözlem (ürün sahibi): üretim denetimi Healthchecks'te yeşil.
- Bitti: dosyalar makinede ve konteynerde görüldü. Yığının sonu K2'ye göredir.

### Kapanacaklar

- G22.2 (4. madde). "C9 — canlı kanıt listesi"nin bütün maddeleri:
  - `--ops` kalkışı (C6b'de alındı);
  - stok `age` ile geri yükleme (4);
  - `secret-scan` (6);
  - deney (c) (3);
  - Gmail (9);
  - `./backups/ops` (11).
- Ekler: yük (2), tatbikat (5), uyku (7), `ALERT_EMAIL_TO` (8).
- Her maddenin zamanı ve kanıt satırları "C9 — durum"a yazılır.
- RUNBOOK "Uyku" cümlesi, `restore-offsite.sh`'deki USB yorumları için ürün sahibi kararı ve ADR-0015 sayıları son belge commit'ine girer.

## C9 — restore-offsite düşüşü (2026-12-19)

### Bu noktaya kadar (saatler +03)

- **Kararlar (ürün sahibi, 2026-12-19):**
  - K1: `run.json` değiştirilir.
  - K2: varsayılan yığın merge'den sonra, `--profile tls` olmadan açılır.
  - K3: gündüz ≥ 40 dk uyku; gece telafi koşusu merge'den sonra.
  - K4: özet kopyalanır.
  - Gmail 24 saat, `./backups/ops` ve gece telafisi "KALAN: merge sonrası" olur ve tek takip issue'sunda toplanır.
  - `ALERT_EMAIL_TO` C9'dan çıkar.
- **Ön denetim (15:43:52):** yığın açık (`seed` `run --rm` olduğu için listede yok). `/healthz` üçü de `configured`. Kapı süreci yok, `age v1.4.0`, ağaç temiz. B2'de livecheck 1 sürüm, üretim 0 sürüm.
- **K1 — yük altında yedek:**
  - `load:xml` 12:44:00Z → 12:46:22Z, çıkış 0, `60/60 RESERVED`; taban 0 belge, son 60 belge.
  - 12:44:34Z'de `run.json` değiştirildi; o anda 14 belge vardı.
    - Eski `lastAttemptAt`: `2026-12-19T10:20:33.197Z`.
    - Yeni: `2026-12-18T23:59:00.000Z` (`lastSuccessAt` korundu, geçici dosya + `rename`, konteyner içinde).
  - Sonraki tur 12:44:39Z: `backup` → `build-info` → `verify` → `encrypt` → `upload` (12:44:39.676Z → 12:44:41.575Z) → `prune` → `mark` → `clean` (`ops.retention files:17 referenced:17`) → `ops.run status:"ok"` → `ops.heartbeat sent:true`.
  - `20261219T124439Z.result.json` `status:"ok"`. Manifest: `public.documents` 17, `document_lines` 34, `reservations` 17, `outbox_messages` 17, 17 blob.
  - Koşudan hemen sonra veritabanında 35 belge vardı, yük sonunda 60. `0 < 17 < 60`: koşu yükün ortasına düştü; anlık görüntüden sonra gelen belgeler yedekte yok.
  - B2'de `livecheck/backup.tar.age` 2 sürüm. Yeni sürüm `…u01797684280445`, 123096 bayt, latest. `OFFSITE-SHA256SUMS` 2 satır (`4bbef3f2…b7c6  20261219T124439Z.tar.age`). `spendgate/backup.tar.age` 0 sürüm.
- **`var/c9/c9-owner.sh` + `var/c9/c9-probe.mts`:** git yok sayar (`.gitignore:19`). Eleştirmen onayından sonra ürün sahibi koştu.
- **Deney (c) (ürün sahibinin aktarımı):**
  - `c5b/probe.bin`'in gizli sürümü geri yükleme anahtarıyla indi, 98 bayt. **Deney (c) kapandı.**
  - Kilit tarihleri (`HeadObject` alanları ve `GetObjectRetention`) 403 döndü; ürün sahibi bunları B2 web arayüzünden okuyacak.
  - Stok `age`'in PQ uyarısı beklenen davranıştır (#129); RUNBOOK'a bir cümle eklenecek (son belge commit'i).
- **Düşen adım:** `restore-offsite: 3/4` → `FAIL: the container does not hold exactly the five backup files`. AC22.5'in elle geri dönüş yolu canlıda düştü (kapanış kuralı 1). İndirilen kap `var/restore-offsite/20261219T124439Z.tar.age` (123096 bayt) yerinde bırakıldı, düzeltmeden sonra yeniden kullanılacak.

### Yeniden üretim (gizli değer yok)

- Tek kullanımlık anahtarlar scratchpad'de üretildi (`age-keygen`; v1.4.0'ın varsayılanı PQ, ikinci anahtar `-pq=false` ile klasik). İş bitince `rm -P` ile silindi.
- Kap, `ops`'un kullandığı aynı fonksiyonla kuruldu: konteynerde `dist-server/chunks/offsite-BpZgGLbr.mjs`'in `encryptBackup`'ı (dışa adı `i`), dizin `/app/backups/20261219T124439Z`. Kap `docker compose cp` ile Mac'e alındı. Konteynerdeki geçici dosyalar silindi (`ls /tmp | grep -c c9` → 0).
- Ortamlar:
  - `ops`: GNU tar 1.35, `LANG=en_US.utf8`.
  - Mac: bsdtar 3.5.3 (libarchive 3.7.4), `LANG=en_NZ.UTF-8`.
- Mac'te stok `age -d` ile çözüldü. `/usr/bin/tar -tf` çıktısı olduğu gibi:

  ```
  db.dump
  manifest.json
  files.tar.gz
  build-info.json
  SHA256SUMS
  ```

  - `od -c`: yalnız bu beş ad ve `\n`. `./` öneki, klasör, `PaxHeader` ya da başka girdi yok.
  - Konteynerde GNU `tar -tvf`: beş düz dosya (`-rw-r--r-- postgres/postgres`).
  - Ad sırası `BACKUP_FILES` dizisinin sırasıdır (`src/db/offsite.ts:19-25`, `:66`).
- `restore-offsite.sh:83-85`'in karşılaştırması (`tar -tf | sort | tr '\n' ' '` = `"$FILES "`, `FILES="SHA256SUMS build-info.json db.dump files.tar.gz manifest.json"`), aynı kapla:

  | `sort`'un yerel ayarı | Sonuç | Sıralanmış liste |
  |---|---|---|
  | kabuğun varsayılanı (`LANG=en_NZ.UTF-8`) | uyuşmuyor | `build-info.json db.dump files.tar.gz manifest.json SHA256SUMS` |
  | `LC_ALL=C` | **uyuşuyor** | `SHA256SUMS build-info.json db.dump files.tar.gz manifest.json` |
  | `LC_ALL=en_US.UTF-8` | uyuşmuyor | (ilk satır gibi) |
  | `LC_ALL=tr_TR.UTF-8` | uyuşmuyor | (ilk satır gibi) |

- `restore-check`'in yolu `decryptBackup` (`src/db/offsite.ts:99-103`): `tar -tf` çıktısını JS'te `.sort()` ile, yani UTF-16 kod birimine göre (C ile aynı) sıralar. Aynı klasik kapla:
  - Mac'te `src/db/offsite.ts` (bsdtar): `ok: SHA256SUMS build-info.json db.dump files.tar.gz manifest.json`.
  - `ops`'ta paketlenmiş `decryptBackup` (GNU tar): aynı satır, `ok`.

### Neden

- Kap doğru. `restore-offsite.sh`'deki `sort` yerel ayara bağlıdır. UTF-8 yerel ayarlarında (macOS'ta `en_*`, `tr_TR`) harmanlama büyük/küçük harf farkını ilk düzeyde yok sayar ve `SHA256SUMS`'u sona koyar. Beklenen dizi (`FILES`) ise C sırasıyla (büyük harf önce) yazılmıştır.
- Ürün sahibinin Terminal'i (ve bu makinedeki her etkileşimli kabuk) UTF-8 yerel ayarındadır. Bu yüzden 3/4 her gerçek koşuda düşer. Kap içeriğinden bağımsızdır; PQ ya da klasik anahtar fark etmez.
- `restore-check` (AC22.5'in `ops` içindeki ve smoke'taki yolu) etkilenmez, çünkü JS sıralaması yerel ayardan bağımsızdır.

### Test neden yakalamadı

- `tests/restore-offsite.test.ts:115-128` betiği sıfırdan kurulmuş bir `env` ile başlatır: `PATH`, `HOME`, `RESTORE_*`. `LANG`/`LC_*` geçmez, bu yüzden `sort` POSIX/C yerel ayarında koşar ve dizi uyuşur. Test makinede ve CI'da yeşildir, ama betiğin gerçek kabukta koştuğu koşulu hiç kurmaz.
- `npm run smoke` ve `smoke-offsite` AC22.5'i `dist-server/restore-check.mjs` ile sınar (`scripts/smoke-offsite-client.mjs:79-84`); kabuk betiğini koşmaz.
- Stok `age` ile canlı koşu planda bilerek C9'a bırakılmıştı (`:255`, `:359`). Düşüş de orada yakalandı.

### Düzeltme önerisi (kod yazılmadı)

- **Kırmızı test:** `tests/restore-offsite.test.ts`'te mutlu yol testi bir de `LC_ALL=en_US.UTF-8` (ve `LANG` aynı) ile koşar.
  - Bu makinede düzeltmeden önce beklenen nedenle düşmeli: `the container does not hold exactly the five backup files`.
  - Sınır: CI'daki Linux'ta `en_US.UTF-8` üretilmemişse `sort` sessizce C'ye düşer ve test orada kırmızı olmaz. Kırmızı kanıt bu makinededir. Test, `locale -a` ile yerel ayarın varlığını denetleyip yoksa bunu açıkça yazabilir (atlama değil, ek iddia). Ayrıntı düzeltme turunda kararlaştırılır.
- **Düzeltme:** `scripts/restore-offsite.sh:83`'te yalnız `sort` → `LC_ALL=C sort`. Karşılaştırma aynı kalır: tam dizi eşitliği. Beş ad ve yalnız beş ad.
  - Gevşeyen bir şey yok. Fazla girdi, yinelenen girdi ve `../` ya da `./` taşıyan ad eskisi gibi uyuşmazlıkla reddedilir.
  - `tar -xf` yalnız uyuşmadan sonra koşar.
- **Mutasyon:** düzeltme geri alınınca (çıplak `sort`) yeni test düşmeli. `LC_ALL=C` yalnız `tar -tf`'e taşınırsa da düşmeli; bu, yerel ayarın `sort`'ta olması gerektiğini gösterir.
- **Kapsam dışı (bulgu, #130):** "link reddi" bugün iki yolda da yoktur. Denetim yalnız adlara bakar; beş addan birini taşıyan sembolik ya da sert bağ girdisi geçer. Fazla girdi, `../` adı ve bağ için hiçbir yolda test yoktur. Kapanış kuralı 1 gereği bu düzeltmeye girmez; #130 (`bug`) olarak açıldı.
- **Düzeltmeden sonra:** `npm run check` tek başına koşar. Ardından ürün sahibi `c9-owner.sh`'in yalnız 4. maddesini, indirmeyi atlayarak yerel kapla yeniden koşar. Bunun yolu (betikte `--version-id` ile yeniden indirme ya da kabın yeniden kullanımı) düzeltme turunda önerilir.
  - Sonra C9 planın kalanıyla sürer: tatbikat → `secret-scan` → gündüz uyku → livecheck iniş.

## C9 — durum (2026-12-19, saatler +03)

Ön denetim, K1 ve deney (c)'nin ilk kanıtı "C9 — restore-offsite düşüşü / Bu noktaya kadar"dadır; burada yalnız özetlenir.

### Kararlar (ürün sahibi, 2026-12-19, plana göre değişenler)

- K2: varsayılan yığın merge'den önce açılmaz.
- K3: gündüz uykusu yapılmaz. Merge'den sonraki ilk gece uykusu hem Healthchecks DOWN/UP'ı hem 03:00 telafi koşusunu kanıtlar.
- `ALERT_EMAIL_TO` C9'dan çıktı. Ürün sahibi `.env`'de değiştirir ve telefon bildirimini elle sınar.
- Livecheck, ürün sahibi Healthchecks'te "Savak Live Check"i Pause ettikten sonra indi.

### 1. Ön denetim — 15:43:52, geçti

### 2. K1 — yük altında yedek, geçti

- `load:xml` 60/60. Koşu 15:44:39'da `ok`.
- Manifestte 17 belge; yük o anda 14 ile 35 arasındaydı, sonunda 60 (`0 < 17 < 60`).
- B2'de livecheck 2 sürüm, yenisi `…u01797684280445`, 123096 bayt.
- Ayrıntı ve eski/yeni `lastAttemptAt` "Bu noktaya kadar"dadır.

### 3. Deney (c) ve kilit tarihleri — `c9-owner.sh` 2. koşu (ürün sahibinin aktarımı)

- `{"probeDownload":"ok","versionId":"…_d20261218_m194231_…_u01797622951029","bytes":98,"sha256":"6634b1cf6077ee11e763cf20012d19f27592262924eef541c56db9b4261f6307"}`. Gizli ve kilitli sürüm geri yükleme anahtarıyla indi. **Deney (c) kapandı.**
- `c5b/probe.bin` ve `livecheck/backup.tar.age` (`…u01797684280445`, 123096 bayt) için `headLockMode` / `headRetainUntil` `not returned`, `getObjectRetention` `refused (AccessDenied 403)`.
  - Geri yükleme anahtarında `readFileRetentions` yok. Kilit bitiş tarihleri bu anahtarla okunamaz.
  - **Ürün sahibi tarihleri B2 web arayüzünden okur**; okunan tarih ADR'ye değil, gerekirse #131'e yazılır.
- **Kilit bitiş tarihleri (ürün sahibi, B2 web arayüzü, compliance):** her sürüm yükleme anından tam 30 gün sonra çıkar.
  - `livecheck/backup.tar.age`:
    - `…u01797675633764` (yükleme 2026-12-19 10:20 GMT, C6b) → 2027-01-18 10:20 GMT;
    - `…u01797684280445` (yükleme 12:44 GMT, K1) → 2027-01-18 12:44 GMT.
  - `c5b/probe.bin`:
    - `…u01797622951029` (yükleme 2026-12-18 19:42 GMT, C5b'nin ilk sürümü, gizli) → 2027-01-17 19:42 GMT;
    - `…24139772` (C5b düzeltmesinden sonraki PUT) → 2027-01-17 20:02 GMT.
  - Bu tarihlere kadar dört sürüm de silinemez. Sonra gizlenmiş olanlar yaşam döngüsüyle (`daysFromHidingToDeleting=30`) gider.

### 4. `restore-offsite` — düşüş, düzeltme, yeniden koşu

- 1. koşu: 3/4'te düştü. Neden ve yeniden üretim "C9 — restore-offsite düşüşü"ndedir.
- **Düzeltme `1859c1f`** (kapanış kuralı 1, AC22.5, ürün sahibi onayı):
  - `scripts/restore-offsite.sh:83` → `tar -tf … | LC_ALL=C sort | …`. Beş adın birebir eşitliği aynen durur.
  - Kırmızı test (`tests/restore-offsite.test.ts`, "passes in a UTF-8 locale whose sort order differs from C"):
    - Önce ön koşul iddia edilir: `en_US.UTF-8`'de `sort` beş adı C'den farklı sıralamalıdır. Yerel ayar yoksa `sort` C'ye düşer (`xx_XX.UTF-8` ile gösterildi) ve test açık mesajla düşer.
    - Sonra mutlu yol `LANG`/`LC_ALL=en_US.UTF-8` ile koşar.
    - Düzeltmeden önce `FAIL: the container does not hold exactly the five backup files` ile düştü; sonra dosya 10/10.
  - Mutasyonlar (ikisi de geri alındı; `git diff` yalnız düzeltmeyi gösterdi):
    - M1, çıplak `sort`: düştü.
    - M2, `LC_ALL=C tar -tf … | sort`: düştü.
  - Tam kapı (tek başına): `npm run check` çıkış 0; 1490 geçti, 1 atlandı; `test:replay` 34/34. Commit'in pre-commit kapısı aynı sayılarla geçti. İlk commit denemesi kullanıcı tarafından kesildi; commit oluşmamıştı, aynı mesajla yeniden yapıldı.
  - Düzeltmeden sonra 1. koşunun indirdiği kap (`var/restore-offsite/20261219T124439Z.tar.age`) silindi; ürün sahibi betiği baştan koştu.
- 2. koşu (ürün sahibi, `bash var/c9/c9-owner.sh`, çıkış 0; çıktı satırları):
  - `c9: identity dir mode 700`, `c9: identity file mode 600`.
  - `restore-offsite: 1/4 download and metadata check` → `version …u01797684280445, size and sha256 match its metadata`.
  - `2/4 local summary` → `c9: summary lines copied: 2`, `20261219T124439Z.tar.age: OK` (K4: livecheck özeti hacimden geçici klasöre kopyalandı; 2. adım sınandı).
  - `3/4 decrypt with stock age, unpack the five files`. `age: warning: the encrypted file could be decrypted by a future quantum computer` beklenen davranıştır (#129).
  - `4/4 inner SHA256SUMS` → `db.dump: OK`, `manifest.json: OK`, `files.tar.gz: OK`, `build-info.json: OK`. İç `SHA256SUMS` kendini listelemez; dört satır doğrudur, plandaki "beş `: OK`" yanlıştı.
  - `restore-offsite: PASS -> var/restore-offsite/20261219T124439Z`.
  - `c9: identity dir removed`, `c9: summary dir removed`, `c9: RESTORE_S3_* left in environment: 0`, `c9: exit 0`.
  - Özel anahtar Passwords'ten girildi, yalnız `700` geçici klasörde durdu ve silindi. **G22.2'nin KALAN'ı kapandı** (`:10`).

### 5. Tatbikat — 16:49:54 → 16:49:56, geçti

- `bash scripts/restore-drill.sh --from var/restore-offsite/20261219T124439Z` çıkış 0. Port 3300 boştu.
- Rapor (`commit: 1859c1f`, `pg_restore` 18.7):
  - Satırlar: `documents` 17, `document_lines` 34, `reservations` 17, `outbox_messages` 17, `approval_tokens` 17, `audit_events` 34, `admin_events` 3, `budget_envelopes` 1, `departments` 1, `users` 2, `ledger_entries` 0.
  - `net_ledger_minor … = 0`, `blobs verified: 17`, `restore verify: OK`.
  - `migrations: journal=28 applied=28 gate=OK`.
  - `healthz: 200 (built server, NODE_ENV=production, WORKER_ENABLED=false, port 3300)`.
  - `restore-report.txt: OK`, `restore-drill: PASS`.
- Yük altında alınan yedek uzaktan indirilip stok `age` ile çözüldü ve 0 farkla geri yüklendi.
- Ardından `var/restore-offsite/` boşaltıldı: çözülmüş klasörün altı dosyası, klasör ve `.tar.age`. `ls -A var/restore-offsite | wc -l` → `0`.
- Tatbikat hedefleri (`spendgate_restore_drill`, `var/storage/restore_drill`) betiğin sabit adlarıdır ve bir sonraki tatbikatta yeniden kurulur.

### 6. `secret-scan` — 16:50:10 → 16:50:20, geçti

- `npm run secret-scan` çıkış 0: `secret-scan: OK (14 backups, 5 containers, 7 volumes)`.
- Sayılar `docker ps -aq` (5: livecheck `api`, `ops`, `migrate`, `postgres`, `mailpit`) ve `docker volume ls -q` (7: livecheck'in 5 hacmi, `spendgate_pgdata` ve bir hacim daha) ile aynı. Yedinci hacmin adı not edilmedi. İnişten sonra yalnız `spendgate_pgdata` kaldı; o hacim de `down -v` ile gitti. Büyük ihtimalle #121'deki anonim `ops` hacmidir (çıkarım).
- Yeniden üretimin tek kullanımlık anahtarları taramadan önce silinmişti (konteyner `/tmp`'de `c9` girdisi 0).

### 7. Gündüz uykusu — yapılmadı

- Ürün sahibi kararı: merge sonrasına taşındı (K3).
- Uyku öncesi kayıt (16:50:29):
  - makine ve `ops` saati aynı (13:50:29Z);
  - son nabız 16:48:37;
  - son koşu 15:44:39 `ok`;
  - B2'de livecheck 2, üretim 0 sürüm.

### 8. Livecheck iniş — 17:04:47 → 17:04:48, geçti

- Ürün sahibi "Savak Live Check"i Pause etti, sonra `npm run smoke -- --livecheck down` koştu (çıkış 0).
- İnişten hemen önce: son nabız 17:03:37. Kalkıştan beri (13:20:34 → 17:04:47) `alert smtp probe failed` sayısı 0.
- Sonra:
  - `docker compose -p spendgate-livecheck ps -a` boş;
  - livecheck hacmi 0;
  - 3200'de dinleyen yok.
- B2'deki livecheck sürümleri (2) compliance kilidi bitene kadar kalır.

### KALAN: merge sonrası (#131)

- **İlk üretim yüklemesi:** `spendgate/backup.tar.age` ilk sürümü, `ops.run ok`, üretim denetimi yeşil. Önce `spendgate_pgdata` tablo başına satır sayısı (compose ile, değer yok). `--profile tls` olmadan (K2).
- **Varsayılan yığında `./backups/ops`:** `ls -ln` (makine ve konteyner), `<stamp>/`, `<stamp>.result.json`, `OFFSITE-SHA256SUMS`.
- **İlk gece uykusu:** Healthchecks DOWN/UP saatleri, 03:00 telafi koşusu (tek koşu), fazladan e-posta yok.
- **Gmail 24 saat denetimi (B7):** üretimin ilk açılışından en az 24 saat sonra; `alert smtp probe failed` 0 ve Google güvenlik etkinliklerinde kilit yok.

### Kapanan

- G22.2.
- "C9 — canlı kanıt listesi"nde:
  - `--ops` kalkışı (C6b);
  - stok `age` ile geri yükleme (2. koşu);
  - `secret-scan`;
  - deney (c).
- Ekler: yük (K1), tatbikat.
- `./backups/ops` ve Gmail #131'dedir.

## Devam noktası (/slice-finish öncesi)

- **HEAD:** bu bölümü taşıyan son belge commit'i. Ondan önceki commit'ler:
  - `a616b5c`: C9 durumu;
  - `1859c1f`: `restore-offsite` düzeltmesi;
  - `90291fb`: düşüşün nedeni.
- **Kapı (son belge değişiklikleri üzerinde, tek başına):** `npm run check` çıkış 0; 1490 geçti, 1 atlandı; `test:replay` 34/34. Ayrıca `check-slice-preconditions` 5 ön koşul, `check-product-refs` 178 kural.
- **Son belge commit'inin içeriği:**
  - ADR-0015 Accepted (2026-12-19):
    - §3 zamanlayıcı ve yük ölçümü;
    - §4 compliance, PUT başlıkları (`x-amz-checksum-sha256`), `ListBuckets`, K22.2 (a)–(d), tek PUT 5 GB sınırı ve kilit tarihi sınırı;
    - §4 özel anahtar (bellekte üretim, Passwords + kâğıt, `700` geçici klasör, PQ uyarısı) ve geri dönüş ölçümü (`LC_ALL=C` düzeltmesi, #130 sınırı);
    - §5 C6b ölçümü.
  - ADR-0007/0013/0014'e birer `Durum:` satırı: ADR-0015 §1; §2, §8; §7.
  - PRODUCT X15: `x-amz-checksum-sha256` gönderir, kilit başlığı göndermez.
  - RUNBOOK:
    - anahtarlar (USB → Passwords + kâğıt, `-pq=false` notu);
    - compliance (iki yer);
    - geri dönüş örneği (geçici kimlik klasörü, uzunluklar, PQ uyarısı cümlesi);
    - "Uyku" cümlesi (telafi yalnız slot aşıldıysa).
  - `.env.example`: compliance, özel anahtar Passwords + kâğıt.
  - CLAUDE.md Commands `restore-offsite` satırı.
  - `scripts/restore-offsite.sh`: USB yorumları ve "is the USB mounted?" hata eki.
  - Bu dosyada G22.1 (compliance) ve G22.2 (bellekte üretim, KALAN kapandı); G22.3 ve G22.4'e "KALAN: merge sonrası (#131)".
- **Açık ve sonra yapılacaklar:**
  - #131 (merge sonrası): ilk üretim yüklemesi (önce `spendgate_pgdata` tablo başına satır sayısı), varsayılan yığında `./backups/ops`, ilk gece uykusu ve 03:00 telafisi, Gmail 24 saat. Varsayılan yığın `--profile tls` olmadan (K2).
  - #130 (`bug`): bağ girdisi reddi. Dilim 24'ten önce karar.
  - `ALERT_EMAIL_TO` (karar 2026-12-19): ürün sahibinin kişisel adresi, `.env`'de değiştirildi; savak yalnız gönderici. Telefon bildirimi elle sınandı (geldi, 17:17). G22.3, RUNBOOK ve ADR-0015 §5 buna göre yazıldı. C6b kanıtları (savak kutusuna tek e-posta) olduğu gibi kalır. Yeni alıcı ilk gerçek uyarıyla doğrulanır (#131, madde 5).
  - Kilit bitiş tarihleri okundu ("C9 — durum", 3): livecheck 2027-01-18 10:20 ve 12:44 GMT, `c5b/probe.bin` 2027-01-17 19:42 ve 20:02 GMT.
- **`/slice-finish` canlı kontrol listesi (ürün sahibi kararı):** yeni canlı koşu istenmez. Kanıtlar bölüm adıyla:
  - "C5b — durum", "C5b — düzeltme";
  - "C6b — durum";
  - "C9 — restore-offsite düşüşü", "C9 — durum".

  Merge sonrası maddeler #131'dedir.
  - Healthchecks "Savak Live Check" Pause'tadır (ürün sahibi).
- **Docker Hub (#113, `ci.yml:86-99`, değiştirilmedi):** `smoke` işindeki `docker/login-action` adımı iki GitHub Actions sırrı bekler: `DOCKERHUB_USERNAME` (`secrets.DOCKERHUB_USERNAME`, `username`) ve `DOCKERHUB_TOKEN` (`secrets.DOCKERHUB_TOKEN`, iş ortamında `env.DOCKERHUB_TOKEN`, `password`). Adım yalnız `env.DOCKERHUB_TOKEN != ''` iken koşar; sır yoksa atlanır.
- **PR notları:**
  - PRODUCT X15 değişti; PR gövdesine "PRODUCT: değişmedi" yazılmaz.
  - `## Gözlenen tuhaflıklar`: #119, #120, #121, #122, #123, #124, #125, #126, #127, #128, #129, #130 ve takip #131.
- **Makinede kalanlar (git yok sayar):**
  - `var/c9/c9-owner.sh` ve `var/c9/c9-probe.mts` (gizli değer yok);
  - `var/restore-offsite/` boş;
  - tatbikat hedefleri `spendgate_restore_drill` ve `var/storage/restore_drill` (livecheck yer tutucu verisi);
  - `spendgate_pgdata` hacmi dokunulmadı.
- **Sıradaki:** `/slice-finish` yeni oturumda. Canlı kontrol C9'dur; "Canlı kontrol onaylandı mı?" sorusu ürün sahibinindir.

## Tuhaflıklar

- #119: `/slice-start` çok satırlı argümanı `$ARGUMENTS` yerine olduğu gibi koydu; dal ve dosya adı şablonları bozuldu.
- #120 (park): zamanlanmış `clean --apply` (ürün sahibi kararı 1).
- #121: `ops` imajı `postgres:18`'in `VOLUME /var/lib/postgresql` bildirimini miras alır; her konteynere anonim hacim bağlanır (`down -v` siler, düz `down` bırakır). C8'de belgelendi ve park edildi; karar v3 mühründen (Dilim 24) önce.
- #122: `.env.example`'da `ops` servisinin adları (`BACKUP_*`, `CERT_CHECK_URL`) yok (C8'de görüldü).
- #123 (`idea`): `OFFSITE-SHA256SUMS` budanan kopyaların satırlarını tutuyor, günde bir satır büyüyor (D2'de görüldü).
- #124 (`idea`): livecheck `--ops` uyarıları üretimle aynı alıcıya aynı konu biçimiyle gider (D3'te görüldü).
- #129 (`idea`): Homebrew `age-keygen` varsayılan olarak PQ kimlik üretir; ileride PQ alıcıya geçiş (■ DUR #3'te görüldü).
- #130 (`bug`): kap denetimi iki yolda da yalnız adlara bakar; beş addan birini taşıyan bağ girdisi reddedilmez, fazla girdi ve `../` adı için test yok (C9 düşüşünün yeniden üretiminde görüldü).

## Patch (ürün sahibi uygular)

`var/patches/slice-22-skills.patch` (git dışı, `git apply --check` geçti): `/slice-start` plan çıktısına zorunlu `■ DUR ve SOR: <commit>` satırı ve Filtre 2'ye 7a durma adımı; `/slice-merge` 5. adımı #114'e göre `git fetch -q origin pull/<n>/head && git diff --stat FETCH_HEAD <merge-sha>`. Ürün sahibi uyguladı.

`var/patches/slice-22-skills-fix.patch` (düzeltme): ilk patch `/devir`'i ters tırnakla yazdı; `check-claude-refs` onu proje skill'i arar (`devir` eklenti skill'idir) ve `check`'i düşürür. Düzeltme iki satırda ``/devir (`npm run handoff -- <n>`)`` yazar.

## Onaylı plan ayrıntıları (rev. 2)

Bu bölüm, onaylı plan rev. 2'nin (rev. 1'in hâlâ geçerli kısımlarıyla birlikte) yeni bir oturumun ihtiyaç duyduğu bütün ayrıntılarıdır. Çelişkide rev. 2 geçerlidir. Kararlar ADR-0015'tedir; bu bölüm uygulama ayrıntısıdır.

### Koşu sırası ve kapsam (rev. 1 yanıt 1, 4, 5, 6)

- `ops` koşusu: yedek (`takeBackup`, C3'te hazır) → `build-info.json` + `SHA256SUMS` → doğrulama → `tar` + age şifreleme → yükleme → yerel budama → `retention:mark --apply` → kuru `retention:clean` → `cert-check` → durum dosyaları → nabız (yalnız aktif koşul yoksa).
- Kapsam yalnız veri: `db.dump`, `manifest.json`, `files.tar.gz`, `build-info.json`, `SHA256SUMS` (+ varsa `INCOMPLETE`). git ve gh yok; `repo.bundle`, issue ve PR dışa aktarımı elle `npm run backup`'ta kalır.
- `ops-run` `DATABASE_URL`, `FILE_STORAGE_DIR` ve `BACKUP_OUT_DIR`'i varsayılansız ister. `backup.sh`'in elle varsayılanı (`spendgate_dev`) değişmez.
- `build-info.json`: `appVersion` (package.json), son migration etiketi; `SHA256SUMS`'a dahil.
- Yalnız 0 koduyla biten ve doğrulanmış yedek yüklenir. `INCOMPLETE` (3) ya da kilit zaman aşımı (5) yüklenmez ve koşu başarısızdır.
- Saklama adımı (`mark --apply`, kuru `clean`) yalnız yedek **ve** yükleme başarılıysa koşar. Kuru `clean` sayıları yalnız `msg:"ops.retention"` satırına gider. `mark` hatası loga yazılır, koşuyu düşürmez, AC22.6 arızası değildir.

### B3 — kilit simetrisi (C3'te uygulandı)

`clean` kilit doluyken 4 ile çıkar (kuru ve `--apply`). Yedek `BACKUP_LOCK_WAIT_SEC` (600) boyunca 5 sn arayla dener, sonra 5 ile çıkar; yükleme yapılmaz. Anlık görüntü işlemi kilit bağlantısında koşar. `clean` her silmeden önce `pg_backend_pid()` ile kilit sahibini yoklar. Testler `tests/backup-snapshot.test.ts`'te.

### B4 — makine kaybı

- PUT nesneye `x-amz-meta-stamp` ve `x-amz-meta-sha256` yazar.
- `scripts/restore-offsite.sh` yalnız geri yükleme anahtarı ve USB ile çalışır: varsayılan "current" sürümü ya da `--version-id` ile verileni indirir; `HeadObject`'ten `stamp` ve `sha256`'yı okuyup indirilen baytla karşılaştırır; yerelde `backups/OFFSITE-SHA256SUMS` varsa ayrıca `shasum -c` koşar. Sonra stok `age -d -i /Volumes/<USB>/…` ile çözer, `var/restore-offsite/<stamp>` altına açar, içerideki `SHA256SUMS` ve manifest doğrulanır, ardından `restore-drill.sh --from`.
- Meta veriyi sunucu yazar ve güvenilir değildir; asıl bütünlük kanıtı şifreli kap, içerideki `SHA256SUMS` ve manifesttir.
- RUNBOOK "makine yok" yolu: yeni makine → GitHub'dan klon → `build-info`'daki sürümün checkout'u → `restore-offsite --version-id …` → `restore-drill --from`.
- Smoke'ta `restore-check`, `backups` bağlanmamış temiz bir konteynerde yalnız okuma anahtarı ve CI anahtarıyla koşar.

### B5 — K22.2 (d) deneyi

Sunucu anahtarıyla `PutBucketLifecycleConfiguration`, `PutObjectLockConfiguration`, `PutObjectRetention` (kısaltma), `PutBucketVersioning` (askıya alma) denenir; hepsi reddedilmeli. Aynı değişmez CI'da MinIO'da da sınanır: yazıcı politikası bu eylemleri içermez. Deney (c), sunucu anahtarında `readFiles` olmadığı için sürüm listesiyle (`ListObjectVersions`) yapılır; indirme kanıtı C9'da geri yükleme anahtarıyla alınır.

### B6 — uyku ve saat sıçraması

- Zamanlayıcı uzun bir `setTimeout` kullanmaz; 60 sn'de bir saf `isDue(now, lastSuccessAt, lastAttemptAt, dailyAt, tz)` çağırır (`src/domain/backup-policy.ts`). `BACKUP_DAILY_AT` (Europe/Istanbul). Açılışta son başarı 24 saatten eskiyse koşu hemen yapılır (telafi).
- Test: saat 02:59'dan ertesi gün 09:00'a sıçrar → tam bir koşu, çift koşu yok; aynı gün 03:01'de ikinci tur → koşu yok.
- İzleme, `ops_state/run.json`'da 1 saatten yeni bir `running` kaydı varsa bayat yedek koşulunu erteler (testli).
- RUNBOOK uyku notu: adaptördeyken uyku kapalı (`sudo pmset -c sleep 0`; Ayarlar → Pil → "Ekran kapalıyken otomatik uykuyu engelle"). Uyku sırasında gelen Healthchecks alarmı gerçektir.
- Canlı kontrolde Mac 30 dk'dan uzun uyutulur: kişisel adrese alarm gelir; uyanınca telafi koşusu ve nabız döner.

### B7, B8 — yanlış alarm ve Gmail girişleri

- İzleme turu 5 dk (`MONITOR_INTERVAL_MS`) ve SMTP'ye girmez.
- Uyarı SMTP yoklaması (`verify`: EHLO + STARTTLS + AUTH, e-posta gitmez): normalde `ALERT_SMTP_PROBE_MS` = 60 dk (günde 24 giriş). Başarısızlıkta 3 deneme 30 sn arayla, sonra 5, 10, 20, 60 dk beklenir. Gönderilen her uyarı başarılı yoklama sayılır.
- Bir tur, son başarılı yoklama 2 saatten yeniyse "SMTP erişilebilir" sayar.
- Healthchecks: süre 5 dk, tolerans 30 dk. Tek geçici hata alarm üretmez.
- AC22.7: SMTP gerçekten arızalıysa en geç ~2 saat + 35 dk içinde nabız kesilir (ADR-0015'e sayıyla).
- C6b'de başlayan 24 saatin sonunda Gmail güvenlik sayfası denetlenir: kilit ya da şüpheli giriş uyarısı olmamalı.

### B9 — gönderilemeyen uyarı

Bastırma durumu (`monitor_state` hacmi, api'de `/app/var/monitor`) yalnız gönderim başarılı olunca yazılır. SMTP kapalıyken koşul aktif olur, e-posta gitmez, durumda o koşul yoktur, nabız atılmaz; SMTP dönünce aynı arızanın e-postası tam 1 kez gider.

### B10 — eşikler

| Koşul | Değer | Değiştirilebilir mi |
|---|---|---|
| Bayat yedek | 26 saat | `BACKUP_MAX_AGE_HOURS` (1–720) |
| Üst üste hatalı işçi turu | 3 | `MONITOR_WORKER_FAILED_TOURS` (1–100) |
| Outbox | ADR-0011 §1 ölü mektup (kullanılabilir token, belge `RESERVED`) > 0; 0'a inince kapanır | Hayır |
| Sertifika | kök ≤ 30 gün WARN; zincir geçersiz, süre dolmuş ya da CA eksik FAIL | Hayır (ADR-0014 §9) |
| İzleme turu | 5 dk | `MONITOR_INTERVAL_MS` |
| SMTP yoklaması | 60 dk | `ALERT_SMTP_PROBE_MS` |

`cert.json` 48 saatten eskiyse sertifika koşulu değerlendirilmez (bayat yedek `ops`'un ölü olduğunu zaten söyler).

### B11 — eksik yapılandırma ve yığınlar

- `ops`: `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_AGE_RECIPIENT` hepsi, ya da açık `BACKUP_OFFSITE=disabled` (yalnız yerel yedek). Bir kısmı eksikse **E3**: çıkmaz; eksik adları bir kez loglar, `ops_state/run.json`'a `config_error` yazar, yedek almadan bekler (yeniden başlatma döngüsü yok, testli).
- API (production): `ALERT_SMTP_HOST`, `ALERT_SMTP_FROM`, `ALERT_EMAIL_TO` ya da `ALERT_CHANNEL=disabled`; eksikse açılış H4 biçiminde reddedilir (eksikler tek mesajda, adıyla).
- `/healthz`: `heartbeat: configured|none`, `alerts: configured|disabled`, `offsite: configured|disabled|invalid|unknown`. URL ya da adres yok. `tests/healthz.test.ts:33` `toEqual` güncellenir.

| Yığın | Uyarı kanalı | Dış yedek | Nabız |
|---|---|---|---|
| Varsayılan | `.env` ya da `ALERT_CHANNEL=disabled` | B2 ya da `BACKUP_OFFSITE=disabled` | `HEARTBEAT_URL` ya da none |
| Smoke | Mailpit (`ALERT_EMAIL_TO=ops@smoke.local`, düz metin serbest, kimlik yok) | MinIO, yer tutucu anahtar | yok; `heartbeat:"none"` beklenir |
| Livecheck `--ops` olmadan | betik `ALERT_CHANNEL=disabled` | betik `BACKUP_OFFSITE=disabled` | yok |
| Livecheck `--ops` ile | `.env` allowlist | `.env` allowlist | `.env` allowlist |

`--ops` ile allowlist'ten tek değer eksikse livecheck kalkmadan eksik adları basar ve durur.

**E3 — production paketini açan yerler:** `scripts/restore-drill.sh` `healthz_on` (`:69-88`, sabit ortam listesine `ALERT_CHANNEL=disabled`), `ops` `restore-check` 6. adımı, smoke, livecheck, varsayılan compose. RUNBOOK yükseltme notu: Dilim 24 tatbikatı v2.0.0 `.env`'iyle başlar; yeni sürüme geçişte `ALERT_*` ya da `ALERT_CHANNEL=disabled` eklenir.

### B12 — bağımlılıklar

`dependencies`'e, aralıksız tam sürümle: `age-encryption` 0.3.1 (saf JS + WebCrypto, akış, yerel ikili yok; ops'ta şifreleme, vitest ve CI `restore-check`'te çözme; birlikte çalışma canlıda stok `age -d` ile kanıtlanır) ve `@aws-sdk/client-s3` 3.1192.0 (SigV4, sürüm listesi, `HeadObject`; `lib-storage` gerekmez, tek PUT ≤ 5 GB). Başka paket yok.

### B13 — elle yedek ve tatbikat

`backup.sh` arayüzü değişmez (C3'te inceltildi). Doğrulama listesinde: `npm run backup`, `npm run drill:restore` (fixture kipi, ADR-0007 §10), `tests/backup-script.test.ts` yeşil.

### B14 — CI imajları

- MinIO `smoke` işinin internal ağında; yeni CI iş adı yok. İmajlar `cgr.dev/chainguard/minio@sha256:3614fc2e165a6ac257b6481a0ce244522e3caeff331dae97ce80620cf1720486` ve `cgr.dev/chainguard/minio-client@sha256:691a77d4c8d07b48e5a3a7c5b0fb33345ac405c5dfc925ba2daeb6b55f117fc9` (giriş noktası `mc`, kabuk yok; kurulum `MC_HOST_*` ile ardışık tek seferlik `mc` komutları; kök kimlikle `mc retention set --default GOVERNANCE 1d`).
- `docker/login-action` commit SHA'sıyla sabitlenir (`gh api repos/docker/login-action/git/ref/tags/<sürüm>`, yanına sürüm yorumu). `DOCKERHUB_TOKEN` sırrı yoksa adım atlanır.
- RUNBOOK "CI imaj digest'i güncelleme": `docker buildx imagetools inspect cgr.dev/chainguard/minio:latest` (ve `minio-client`) → compose'da digest PR ile → smoke yeşil. Digest düşerse CI açıkça kırmızı olur.

### B15 — Object Lock

Yalnız kova varsayılan saklaması (governance 30 gün, sahip kurar). PUT kilit başlığı göndermez. Sunucu anahtarında `writeFileRetentions`, `writeBucketRetentions`, `bypassGovernance` yok.

### B16 — PRODUCT değişiklikleri (C8)

X5 (compose sırasına `ops`, `migrate`'ten sonra, kalıcı), X11 (offsite zinciri ve MinIO), X13 (`dist-server/cert-check.mjs`, ops'un günlük koşusu, uyarıya bağlantı), X6, R6, H4 ve X3 (`/healthz` ayrıntısı) değişir. Yeni X14 (zamanlanmış yedek ve kilit), X15 (dış depo), X16 (izleme ve nabız). X10 değişmez (`ops` ve MinIO port yayınlamaz; `check-ports` kendiliğinden denetler). Her kural ADR-0015 maddesine ya da AC'ye bağlanır (`check-product-refs`).

### B17 — `root.crt`

`ops`'ta `CERT_CHECK_CA=/app/var/tls/root.crt` (salt okunur). Varsayılan yığın `./var/compose/tls/root.crt` (RUNBOOK: `docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt …`); livecheck `--tls --ops` `./var/livecheck/root.crt` (bağlantı `docker-compose.livecheck-tls.yml`'a). `CERT_CHECK_URL` dolu ama dosya yoksa FAIL ve uyarı; tls profili kapalıyken `CERT_CHECK_URL` boş ve durum "yapılandırılmamış".

### Rev. 1'den hâlâ geçerli olanlar

- **Sabit nesne anahtarı:** `spendgate/backup.tar.age` + sürümleme; en son başarılı yedek "current" sürümdür. Depoda budamayı kovanın yaşam döngüsü yapar (sahibin kimliğiyle kurulur, yalnız eski sürümleri siler). Yerel düz yedekler `BACKUP_LOCAL_KEEP` (7) ile saf seçiciyle budanır; en son başarılı yedek hiç seçilmez (AC22.9).
- **Özet (yanıt 7):** yerelde `backups/OFFSITE-SHA256SUMS` (her satır `<sha>  <stamp>.tar.age`) ve `backups/<stamp>.offsite.json` (`versionId`, boyut, kova, anahtar). Yüklemede SigV4 imzalı gövde SHA-256'sı ve aynı PUT'ta `x-amz-meta-sha256`; ardından liste yanıtında boyut ve `versionId` denetlenir. `x-amz-checksum-sha256`'ya dayanılmaz. C5b'de ölçülecek: SDK'da `requestChecksumCalculation:"WHEN_REQUIRED"` gerekiyor mu, kilitli kovaya PUT `Content-MD5` istiyor mu.
- **Özel anahtar ve tarama (yanıt 8):** çözme stok `age -d -i /Volumes/<USB>/…`; anahtar USB'den okunur, kopyalanmaz. `scripts/secret-scan.mjs` iki tarama yapar: (1) özel anahtar deseni (`AGE-SECRET-KEY-1`) depo, `backups/`, `var/`, bütün konteyner dosya sistemleri, ortam değişkenleri ve hacimlerde; (2) düz yedeğin içi (`pg_restore -f -` ve `tar -xO`) `.env`'den şu adlarla okunan değerlere karşı: `POSTGRES_PASSWORD`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `SMTP_PASS`, `ALERT_SMTP_PASS`, `BACKUP_S3_SECRET_ACCESS_KEY`, `SPENDGATE_ADMIN_PASSWORD`, `HEARTBEAT_URL`. Yalnız ≥ 8 karakterlik değerler; e-posta adresleri listede yok. Rapor yalnız değişken adını basar. `.env` yedeğe girmez (arşiv listesi testi).
- **Canlı kontrol yığını (yanıt 9):** proje `spendgate-livecheck`, `npm run smoke -- --livecheck up --tls --ops`; depo `storage` hacmi `ops`'a salt okunur. `scripts/livecheck-env.mjs` `.env`'den yalnız `ALERT_SMTP_*`, `ALERT_EMAIL_TO`, `HEARTBEAT_URL`, `BACKUP_S3_*`, `BACKUP_AGE_RECIPIENT` okur; Anthropic yer tutucu kalır. Yük `scripts/load-xml.mjs` ile: benzersiz ETTN'li XML, oturum rotaları, yalnız yükleme + SUBMIT; onay linkleri dakikada 30'un altında (#110, tek kova). Kalkıştan önce `docker compose -p spendgate ps` boş olmalı (#106).
- **cert-check (yanıt 10):** `ops` günlük `--url $CERT_CHECK_URL` (= HTTPS `APP_ORIGIN`), `--address proxy`, `--ca /app/var/tls/root.crt`; sonuç `ops_state/cert.json`. `caddy_data` hiçbir servise bağlanmaz.
- **RUNBOOK (yanıt 11):** `caddy_data` kaybında yeni kök; `root.crt` yeniden dışa aktarılıp cihazlara ve `var/compose/tls/root.crt`'ye yüklenir.
- **DATA.md (yanıt 13):** yedek satırı (age, B2 AB, yalnız yazma anahtarı, düz kopya makinede); nabız satırı (Healthchecks.io'ya gövdesiz istek: genel IP, zaman, User-Agent); uyarı satırı (Gmail üzerinden yalnız koşul adı, sayı, zaman). Yurt dışı aktarım "hukukçuya sorulacak".
- **SMTP (yanıt 16):** 465'te `secure`; diğer portlarda loopback dışındaki sunucu için `requireTLS: true`. `SMTP_ALLOW_PLAINTEXT=true` yalnız kullanıcı ve şifre yokken; compose'daki Mailpit bunu açar. İki gönderici için tek fonksiyon (`src/server/email.ts:25-35`).
- **Çelişkiler (ADR-0015 çözer):** AC22.8 ↔ ADR-0007 §5 ve ADR-0014 §9 (`/healthz` yalnız sabit alanlarla genişler, sertifika girmez); AC22.6 ↔ O5 ve ADR-0011 §1 (ops uyarısı operatöre değil sistem adresine, yalnız sayı taşır); ADR-0007 §9 sessizlik kuralı kalkar; ADR-0013 §3 ve R6 değişir.

### Seam ve dosyalar

- Saf: `src/domain/backup-policy.ts` (`isDue`, yerel budama seçici), `src/domain/monitor.ts` (dört koşul, bastırma, sağlıklı tur, yoklama geri çekilmesi).
- Kabuk: `src/db/backup-snapshot.ts` + `src/db/ops-lock.ts` (C3, hazır), `src/db/offsite.ts` (age akışı, S3 yükleme, indirme, çözme), `src/db/ops-run.ts` (zamanlayıcı, tek koşu, `restore-check`), `src/server/monitor.ts`.
- Migration yok, yeni API öneki yok, arayüz değişmiyor.

| Commit | Dosyalar |
|---|---|
| C4 SMTP TLS + env | `src/server/email.ts`, `src/server/env.ts`, `docker-compose.yml` (Mailpit `SMTP_ALLOW_PLAINTEXT`), `scripts/restore-drill.sh` (`healthz_on` E3), `tests/smtp-tls.test.ts` (yeni), `tests/env.test.ts`, `tests/migration-gate.test.ts`, `playwright.config.ts`, `vitest.config.ts` gerekiyorsa, `.env.example` |
| C5 ops | `Dockerfile` (`ops` aşaması: `postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328` + `node:26-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818`'dan node ikilisi, uid 999), `docker-compose.yml` (`ops` servisi, `ops_state` hacmi), `vite.server.config.ts` (`ops-run`, `cert-check`, `backup-manifest` girdileri), `package.json` (iki bağımlılık), `src/domain/backup-policy.ts`, `src/db/offsite.ts`, `src/db/ops-run.ts`, `src/server/cert-check.ts`, `tests/backup-policy.test.ts`, `tests/offsite.test.ts`, `tests/ops-run.test.ts` |
| C5b K22.2 | yalnız keşif dosyası ve ADR-0015 (deney sonuçları) |
| C6 izleme | `src/domain/monitor.ts`, `src/server/monitor.ts`, `src/server/worker.ts` (ardışık hatalı tur sayacı), `src/server/index.ts`, `src/server/ops.ts` (`/healthz`), `tests/monitor.test.ts`, `tests/healthz.test.ts`; parça 2'nin tam listesi "C6 — sapma"da |
| C6b canlı | yalnız keşif dosyası |
| C7 | `docker-compose.smoke.yml` (MinIO, `mc` kurulumu), `scripts/smoke.mjs`, `scripts/smoke-offsite.mjs`, `scripts/smoke-livecheck.mjs`, `scripts/livecheck-env.mjs`, `docker-compose.livecheck*.yml`, `.github/workflows/ci.yml`, `scripts/load-xml.mjs`, `scripts/secret-scan.mjs`, `scripts/restore-offsite.sh`, `tests/smoke.test.ts`, `tests/secret-scan.test.ts`, `tests/compose.test.ts`, `tests/check-ports.test.ts` gerekiyorsa |
| C8 belgeler | `docs/PRODUCT.md`, `docs/RUNBOOK.md` (`:7` zamanlama, E4 kapatma adımları, uyku, makine yok, digest, `caddy_data`, haftalık `clean`, yükseltme notu), `docs/DATA.md` (`:35-36`), `CLAUDE.md` (Commands; "smoke `.env` asla okunmaz" cümlesi `--ops` allowlist'ine göre), ADR-0015 §4 eki (taslak kalır) |
| C9 | yalnız keşif dosyası (canlı kanıt) |
| Son belge commit'i (C9 sonrası, `/slice-finish` öncesi) | ADR-0015 C5b/C6b/C9 sayıları ve Accepted; ADR-0007/0013/0014 `Durum:` satırları ("taslak" eki yok) |

### Önce kırmızı yazılacak testler (AC başına)

- **AC22.1** `tests/backup-snapshot.test.ts` — C3'te yeşil (6 test: anlık görüntü sonrası yazma, arşiv = manifest − incomplete, kilit zaman aşımı, kilit bağlantısı kesilince yedek düşer, `clean` 4 ile reddeder, `clean` kilit kaybında durur).
- **AC22.2** `tests/offsite.test.ts`: depoya giden bayt `age-encryption.org/v1` ile başlar ve bilinen düz metin işaretlerini taşımaz. Smoke'ta MinIO'daki nesne de şifreli.
- **AC22.3** `tests/offsite.test.ts`: anahtarsız ya da yanlış anahtarla çözme sıfırdan farklı kodla çıkar ve hiçbir dosya çıkarmaz. `tests/secret-scan.test.ts`: dosyaya ve ortam değişkenine yerleştirilmiş özel anahtar bulunur, yalnız adıyla raporlanır.
- **AC22.4** smoke-offsite: indirilen nesnede `shasum -c OFFSITE-SHA256SUMS` geçer; sunucu anahtarıyla her silme denemesinden sonra (ada göre ya da sürümle) önceki sürüm `versionId` ile hâlâ indirilebilir ve sürüm silme reddedilir (değişmez kontrolü; MinIO/B2 gizleme farkına bağlanmaz); yazıcı kimliğiyle yaşam döngüsü, kilit, saklama ve sürümleme değişiklikleri reddedilir (B5). Başarısız yükleme koşuyu düşürür ve `mark` çalışmaz (aynısı vitest'te sahte portla, `tests/ops-run.test.ts`).
- **AC22.5** smoke-offsite: CI'da age anahtarı her koşuda yeniden üretilir, commit'lenmez; `ops` konteynerinde `restore-check` ADR-0007 §10'un altı adımını koşar (`shasum -c`, `pg_restore`, arşiv, manifest doğrulaması, migration kapısı, production paketi 3300'de `/healthz` 200), `backups` bağlanmamış temiz konteynerde yalnız meta veriyle (B4). Canlıda `restore-drill.sh --from`.
- **AC22.6** `tests/monitor.test.ts` (saf) ve `tests/monitor-shell.test.ts` (kabuk; C7 parça 1'de ayrıldı): dört koşulun her biri tek e-posta (yakalayıcı sahte SMTP); aynı arıza için ikinci e-posta yok, yeniden başlatmadan sonra da; düzelip yeniden çıkarsa yeni e-posta; SMTP kapalıyken bastırma yazılmaz, dönünce tek e-posta (B9); `running` kaydı varken bayat yedek ertelenir (B6); yoklama geri çekilmesi ve 2 saatlik pencere (B7).
- **AC22.7** `tests/monitor.test.ts` ve `tests/monitor-shell.test.ts` (yerel HTTP alıcısı): sağlıklı turda nabız atılır; uyarı SMTP'si düşükken, koşul aktifken ya da tur hata atarken atılmaz.
- **AC22.8** `tests/healthz.test.ts` `heartbeat:"none"` bekler; açılış logu "external heartbeat: none".
- **AC22.9** `tests/backup-policy.test.ts`: daha yeni ama başarısız ya da `INCOMPLETE` yedekler varken ve `keep=0` iken de en son başarılı yedek seçilmez; saat sıçramasında tek telafi koşusu (B6). Smoke'ta başarısız koşu "current" sürümü değiştirmez.
- **S16** `tests/smtp-tls.test.ts`: STARTTLS sunmayan, loopback dışındaki sunucuda gönderim düşer ve sahte sunucu AUTH baytı görmez. `tests/env.test.ts`: `SMTP_ALLOW_PLAINTEXT=true` ile kimlik bilgisi birlikte verilirse açılış reddedilir.
- **B11/E3** `tests/ops-run.test.ts`: eksik yapılandırmada `ops` çıkmaz, adları bir kez basar, `config_error` yazar, yedek almaz; `disabled` ile açılır. `tests/env.test.ts`: API production'da `ALERT_*` olmadan reddedilir. Livecheck `--ops` eksik allowlist değerinde durur (`tests/smoke.test.ts`).

### ■ DUR noktaları ve ürün sahibinden istenenler

Sıra değişikliğinden (2026-12-17, C5 sonrası) sonraki hali:

- **■ DUR #1 (C3 sonrası, geçildi):** `/devir` alındı.
- **■ DUR #2 (C6 sonrası):** `/devir`? C7'ye geçiş onayı. Hesap istenmez.
- **■ DUR #3 (`gate-runner` + `adversarial-reviewer` bulguları kapandıktan sonra, C5b/C6b ölçümlerinden önce):** `/devir`? İstenecekler, hepsi doğrudan `.env`'e:
  - B2: kova (AB, Object Lock, governance 30 gün, yaşam döngüsü `daysFromHidingToDeleting=30`), sunucu anahtarı (`BACKUP_S3_*`); geri yükleme anahtarı `.env`'e girmez (Apple Passwords).
  - Gmail: uygulama parolası (`ALERT_SMTP_PASS`) ve `ALERT_SMTP_HOST=smtp.gmail.com`, `ALERT_SMTP_PORT=587`, `ALERT_SMTP_USER`, `ALERT_SMTP_FROM`, `ALERT_EMAIL_TO`.
  - Healthchecks: `HEARTBEAT_URL` (süre 5 dk, tolerans 30 dk, alarm kişisel adrese).
  - age: `brew install age`, `age-keygen -o /Volumes/<USB>/spendgate-backup-identity.txt`, `age-keygen -y` çıktısı `BACKUP_AGE_RECIPIENT`; ikinci kopya Apple Passwords'ta (E1).
- C5b + C6b → gerekirse düzeltme commit'i (önce kırmızı test) → C9 (E2) → son belge commit'i: ADR-0015 ölçüm sayılarıyla Accepted ve aynı commit'te ADR-0007/0013/0014 `Durum:` satırları (ürün sahibi kararı, 2026-12-18; "taslak" eki yok) → `/slice-finish` ("Canlı kontrol onaylandı mı?"). C9, Gmail 24 saat denetimini (B7) C6b'den en az 24 saat sonra yapar.
- E5: gizli değerler hiçbir komutun argümanında, çıktısında ya da bu dosyada görünmez; ölçümler yalnız ■ DUR noktalarında, `check`/`test:e2e` koşmazken.

### Açık işler

- #113: `DOCKERHUB_TOKEN` (ve kullanıcı adı) sırrını ürün sahibi ekler; sır yoksa login adımı atlanır.
- B2 kovası, sunucu anahtarı ve geri yükleme anahtarı C5b'den önce hazır olur (`.env` adları: `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`; geri yükleme anahtarı `.env`'e girmez). B2 S3 arayüzünde `listBuckets`'ın gerekip gerekmediği C5b'de ölçülür.
- `var/patches/slice-22-skills.patch` ve `slice-22-skills-fix.patch` ürün sahibince uygulandı; iki SKILL.md ayrı commit'te.
- C8: RUNBOOK digest güncelleme adımına `ops` imajında `ldd` eksik kütüphane denetimi ("C5 — sapma", `libatomic` notu).
- C8: "makine yok" yolunda `restore-drill.sh --from` veritabanı parolasını `PGPASSWORD`'den ya da `.env` `POSTGRES_PASSWORD`'den okur (`scripts/pg-env.sh`). Yeni makinede `.env` yoktur. RUNBOOK, parolanın nereden geldiğini ve nasıl verildiğini yazar (değer komut satırına ya da dosyaya girmez).
