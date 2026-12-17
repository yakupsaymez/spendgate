# Dilim 22 — Keşif ve Ön Koşul Kanıtı

Dal: `slice/22-offsite-backup-alerts`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; sonradan tamamlanacak kanıt `| KALAN: <adım>` ile yazılır.
Keşif 2026-12-17'de `main` (`13bc3fc`) üzerinde, `0 diff` iken yapıldı; `main` CI'ı yeşildir (#113 yeniden koşusu). Plan rev. 2 ürün sahibince onaylandı (rev. 1 incelemesi B1–B17, kararlar K1–K5, onay notundaki ekler E1–E5).

## Ön koşullar

- **G22.1** KARŞILANDI: Backblaze B2, AB bölgesi, S3 uyumlu arayüz. Sunucu anahtarı yalnız `listFiles` + `writeFiles` taşır ve tek kovaya bağlıdır; geri yükleme anahtarı (`listFiles` + `readFiles`) sunucunun dışında durur. Kova açılırken Object Lock açılır ve varsayılan saklama governance 30 gün olur (K2, B15). Yaşam döngüsünde yalnız `daysFromHidingToDeleting=30` tanımlanır. Uç adresi ve bölge yalnız yapılandırmadan okunur. | KALAN: C5b (hesap, kova ve iki anahtar ■ DUR #1'de istenir)
- **G22.2** KARŞILANDI: araç `age` (X25519). Ürün sahibi `brew install age` ve `age-keygen -o /Volumes/<USB>/spendgate-backup-identity.txt` çalıştırır; `age-keygen -y` çıktısı (`age1…`) `.env`'e `BACKUP_AGE_RECIPIENT` olarak girer. İkinci kopya Apple Passwords'tadır (E1). | KALAN: C9 (anahtar ■ DUR #3'te istenir)
- **G22.3** KARŞILANDI: `savak.spendgate@gmail.com` hem gönderici hem uyarı adresidir ve yalnız yapılandırmadan okunur (`ALERT_SMTP_FROM`, `ALERT_EMAIL_TO`). Uyarılar ayrı gönderici ayarıyla gider (`ALERT_SMTP_*`); onay e-postaları canlı kontrolde Mailpit'te kalır. | KALAN: C6b (uygulama parolası ■ DUR #2'de `.env`'e girer)
- **G22.4 (isteğe bağlı)** satırı aşağıdadır; betik bu biçimi yakalamaz (#88, #104), yine de yanıtlanır.
- **G22.4** KARŞILANDI: dış nabız Healthchecks.io; alarm ürün sahibinin kişisel adresine gider (Healthchecks arayüzünde). Süre 5 dk, tolerans 30 dk (B7). | KALAN: C6b (`HEARTBEAT_URL` ■ DUR #2'de `.env`'e girer)
- **K22.1** KARŞILANDI: yöntem "dump ile manifest aynı anlık görüntüden": kilit → `REPEATABLE READ READ ONLY` → `pg_export_snapshot()` → `pg_dump --snapshot` → aynı işlemde manifest → manifestteki blob listesinden arşiv → COMMIT. ADR-0015 §1. Ölçüm (C3, aşağıda): eski yol yük altında 10/10 düştü, yeni yol 0/10.
- **K22.2** KARŞILANDI: B2 belgeleri (alıntılar aşağıda): gizleme `writeFiles` ile yapılabilir, sürüm silme `deleteFiles` ister, Object Lock silmeyi ve yaşam döngüsü silmesini durdurur. Belgeler kendi içinde çelişkilidir. | KALAN: C5b (deneyler (a)–(d) ve PUT başlıkları B2'de)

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

C1 keşif + patch'ler → C2 smoke dosyalarını önce bölme → C3 K22.1 + kilit + ince `backup.sh` + ADR-0015 taslağı → **■ DUR #1** → C4 SMTP TLS + env → C5 `ops` → C5b K22.2 deneyleri (G22.1, K22.2 kapanır) → **■ DUR #2** → C6 izleme + nabız + `/healthz` → C6b canlı uyarı/nabız (G22.3, G22.4 kapanır; Gmail 24 saat sayacı başlar) → **■ DUR #3** → C7 smoke/MinIO, CI, livecheck `--ops`, yük, tarama, `restore-offsite` → C8 belgeler → `gate-runner` + `adversarial-reviewer` → C9 canlı kanıt (G22.2 ve kalanlar kapanır) → `/slice-finish`.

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

## Tuhaflıklar

- #119: `/slice-start` çok satırlı argümanı `$ARGUMENTS` yerine olduğu gibi koydu; dal ve dosya adı şablonları bozuldu.
- #120 (park): zamanlanmış `clean --apply` (ürün sahibi kararı 1).

## Patch (ürün sahibi uygular)

`var/patches/slice-22-skills.patch` (git dışı, `git apply --check` geçti): `/slice-start` plan çıktısına zorunlu `■ DUR ve SOR: <commit>` satırı ve Filtre 2'ye 7a durma adımı; `/slice-merge` 5. adımı #114'e göre `git fetch -q origin pull/<n>/head && git diff --stat FETCH_HEAD <merge-sha>`.
