# SpendGate — İşletim Kılavuzu

Bu belge kurulumu, yükseltmeyi, geri dönüşü ve elle yapılan işletim adımlarını toplar. `<!-- blok: … -->` işaretli blokları v3.0.0 mühür tatbikatı olduğu gibi koşmuştur; hangi komutu kimin koştuğu `scripts/seal/runbook-map.json`'dadır ve `npm run check` denetler (AC24.6, ADR-0021 §3).

## Kurulum, yükseltme ve geri dönüş (ADR-0007, ADR-0021 §4)

**Kurallar**

- Komutlar kurulumun klasöründe, `zsh` ile, sırayla yapıştırılır. Her blok ilk hatada kendi başına durur. **Bir blok durursa sonrakine geçilmez.**
- `read` ile biten blok değer bekler: değer yazılır ya da yapıştırılır, Enter'a basılır. Gizli değer ekrana yansımaz. Parola `.env`'deki `POSTGRES_PASSWORD`'dür; URL'ye ve komut satırına yazılmaz.
- `.env`'deki `SPENDGATE_PG_PORT` ya da `SPENDGATE_HTTP_PORT` varsayılandan farklıysa kabukta da aynı değerle `export` edilir.
- `tls` profili kullanan kurulumda bloklardaki her `up`'tan önce `--profile tls` yazılır.
- Sürüm değiştiren blok sessizce durursa çalışma ağacı temiz değildir; nedeni `git status --short` gösterir.
- Çalışan sürüm `var/compose/commit.txt`'tedir. Depo klasörünün HEAD'i çalışan sürümü göstermez.

**Ortak başlangıç.** Kurulumun, yükseltmenin, geri dönüşün ve dış yedekten dönüşün başında, her yeni terminalde bir kez:

<!-- blok: O1 -->
```sh
export DB="postgres://spendgate@127.0.0.1:${SPENDGATE_PG_PORT:-5433}/spendgate" &&
export DEPO=var/compose/storage &&
export PGPASSWORD &&
read -rs PGPASSWORD
```

**Hangi komut nereye gider**

| Komut | Veritabanı | Dosya deposu | Parola |
|---|---|---|---|
| `backup` | `$DB` = yığının `spendgate`'i | `$DEPO` | `PGPASSWORD` |
| `db:check` (kurulum, yükseltme, yol seçimi) | `$DB` | — | `PGPASSWORD` |
| `restore-drill.sh --from` | Aynı sunucuda `spendgate_restore_drill` | `var/storage/restore_drill` | `PGPASSWORD` |
| `createdb`, `pg_restore`, `verify`, ikinci `db:check` | `spendgate_geri` | `var/compose/storage_geri` | `PGPASSWORD` |
| `psql` ile ad değişimi | `postgres` bakım veritabanı | — | `PGPASSWORD` |
| Compose içindeki `migrate`, `api`, `ops`, `seed` | `spendgate` | `/app/var/storage` = `$DEPO` | `.env` `POSTGRES_PASSWORD` |

### Kurulum

Ön koşul: Docker, Node (`.nvmrc`), git ve makinede PostgreSQL 18 istemcisi. Dış yedek için `age` (Homebrew) ve elle yedek için oturumu açık `gh`.

1. Deponun adresi ve kurulacak yeni klasörün adı verilir, klonlanır, sürüme geçilir:

   <!-- blok: K1 -->
   ```sh
   export DEPO_ADRESI KLASOR &&
   read -r DEPO_ADRESI &&
   read -r KLASOR
   ```

   <!-- blok: K2 -->
   ```sh
   git clone "$DEPO_ADRESI" "$KLASOR" &&
   cd "$KLASOR"
   ```

   <!-- blok: K3 -->
   ```sh
   git checkout v3.0.0
   ```

2. Klasörde `.env` elle yazılır (açıklamalar `.env.example`'da). `tls` profili için aşağıdaki "Yerel ağdan HTTPS" bölümüne bakılır.

   **Kurulumun zorunlu adları**
   - `POSTGRES_PASSWORD`
   - `SPENDGATE_ADMIN_EMAIL`, `SPENDGATE_ADMIN_PASSWORD`
   - `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`
   - `COMPANY_TAX_ID`
   - `ALERT_SMTP_HOST`, `ALERT_SMTP_FROM`, `ALERT_EMAIL_TO` ya da `ALERT_CHANNEL=disabled`
   - `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_AGE_RECIPIENT` ya da `BACKUP_OFFSITE=disabled`

3. "Ortak başlangıç" bloğu, sonra:

   <!-- blok: K4 -->
   ```sh
   npm ci &&
   docker compose build &&
   docker compose up -d &&
   docker compose run --rm seed &&
   curl -fsS --retry 30 --retry-delay 2 --retry-all-errors "http://localhost:${SPENDGATE_HTTP_PORT:-3200}/healthz" &&
   DATABASE_URL="$DB" npm run db:check &&
   git rev-parse HEAD > var/compose/commit.txt
   ```

### Yükseltme

Yükseltmeden önce çalışma ağacı temiz olmalıdır. Sıra: "Ortak başlangıç", etiketler, Y0–Y7. Yükseltme öncesi yedeği **eski kod** alır; yeni kodun `backup`'ı eski şemayı reddeder.

**Sürüm etiketlerini al.**

<!-- blok: YT -->
```sh
git fetch --tags origin
```

**Y0. Yalnız ilk yükseltmede: çalışan sürümü yaz.** Dosya varsa blok durur ve bir şey yazmaz; Y1'e geçilir.

<!-- blok: Y0 -->
```sh
test ! -e var/compose/commit.txt &&
echo cb167d725f2248bbd824bd0344a80e90702861b1 > var/compose/commit.txt
```

**Y1. Sürümler ve yeni migration'lar.** Liste boşsa geri dönüşte yol a beklenir.

<!-- blok: Y1 -->
```sh
ESKI="$(cat var/compose/commit.txt)" &&
export ESKI SURUM=v3.0.0 &&
git diff --name-only --diff-filter=A "$ESKI" "$SURUM" -- 'drizzle/*.sql'
```

**Y2. TLS ayarı.** Eşleşme yoksa 1 döner; hata değildir. `SPENDGATE_TLS_HOST` doluysa `SPENDGATE_TRUST_PROXY=true` olmalıdır; değilse yeni API açılmaz ve logda `SPENDGATE_TLS_HOST is set: SPENDGATE_TRUST_PROXY=true is required in .env` yazar. `tls` profilini bırakmış kurulum `SPENDGATE_TLS_HOST`'u boşaltır.

<!-- blok: Y2 -->
```sh
grep -E '^SPENDGATE_(TLS_HOST|TRUST_PROXY)=' .env
```

**Y3. Eski koda geçiş.**

<!-- blok: Y3 -->
```sh
test -z "$(git status --porcelain)" &&
git checkout "$ESKI"
```

**Y4. Eski imajlar makinede mi?** Adlar geri dönüş için saklanır. Eksik imajda blok durur, uygulama hâlâ açıktır.

<!-- blok: Y4 -->
```sh
npm ci &&
(set -o pipefail && docker compose config --images | grep '^spendgate' | sort -u > var/compose/imaj-onceki.txt) &&
xargs docker image inspect --format '{{.Id}} {{.RepoTags}}' < var/compose/imaj-onceki.txt
```

**Y5. Durdur, yedekle, yedeği dene.** Tatbikat yedeği **üretimin PostgreSQL sunucusunda**, ayrı adla (`spendgate_restore_drill`) ve ayrı klasörde açar; `spendgate`'e dokunmaz. İkisi üretim verisinin kopyasıdır, PASS'tan sonra silinir. Blok burada durursa yükseltme yapılmamıştır: G5'in ilk satırı eski sürümü açar.

<!-- blok: Y5 -->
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

<!-- blok: Y6 -->
```sh
test -z "$(git status --porcelain)" &&
git checkout "$SURUM"
```

Burada `.env`'e eklenir. `COMPANY_TAX_ID` ya da uyarı kanalı eksikse v3 API'si açılmaz ve yığın kalkmaz. Dış yedek adları eksikse `ops` `config_error`'da bekler, yedek almaz ve 26 saat sonra `stale_backup` uyarır.

**v3.0.0'ın yeni zorunlu adları**
- `COMPANY_TAX_ID`
- `ALERT_SMTP_HOST`, `ALERT_SMTP_FROM`, `ALERT_EMAIL_TO` (gerekirse `ALERT_SMTP_PORT`, `ALERT_SMTP_USER`, `ALERT_SMTP_PASS`) ya da `ALERT_CHANNEL=disabled`
- `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_AGE_RECIPIENT` ya da `BACKUP_OFFSITE=disabled`

`SPENDGATE_TLS_HOST` doluysa `SPENDGATE_TRUST_PROXY=true` da eklenir. İsteğe bağlı: `HEARTBEAT_URL`, `CERT_CHECK_URL`.

**Y7. Derle ve aç.**

<!-- blok: Y7 -->
```sh
npm ci &&
docker compose build &&
docker compose up -d &&
curl -fsS --retry 30 --retry-delay 2 --retry-all-errors "http://localhost:${SPENDGATE_HTTP_PORT:-3200}/healthz" &&
DATABASE_URL="$DB" npm run db:check &&
git rev-parse HEAD > var/compose/commit.txt
```

**Y7 durursa** hata okunur. Yeni terminalde önce "Ortak başlangıç" koşulur.

İmajlar derlenirken ya da daha önce durduysa (örneğin ağ kesildi) uygulama kapalıdır ama veri değişmemiştir: Y7 baştan koşulur. Yığın kalkarken durduysa migration'lar uygulanmış olabilir; hepsi tek işlemde uygulandığı için yarım şema kalmaz ve yine önce Y7 baştan koşulur. Yineleyince de geçmiyorsa ya da yığın kalktıktan sonra `/healthz` yanıt vermediyse "Geri dönüş" G1'den başlar.

İki durumda geri dönülmez:

- **`.env` eksik ya da hatalı.** `/healthz` yanıt vermez, `api` logunda `invalid environment` ve adlar yazar. `.env` düzeltilir, Y7 baştan koşulur.
- **`/healthz` yanıt verdi, blok ondan sonra durdu.** Yeni sürüm açıktır ve veri yazılıyor olabilir; yol b o veriyi kaybettirirdi. Neden sürüm değil, kabuktaki `$DB` ve parola ya da yazılamayan `var/compose/commit.txt`'tir. Neden giderilir, "Ortak başlangıç" ve Y7 baştan koşulur. `commit.txt` yazılmadan bırakılmaz: Z3 ve sonraki yükseltme onu okur.

Y7 geçince "Kapanış".

### Geri dönüş

Yükseltmeden sonra eski sürüme dönülür. **Şema geri alınmaz.** Yolu eski kodun açılış kapısı (G3) seçer; tahmin edilmez.

| G3'ün çıktısı | Yol | Ne yapılır | Yükseltmeden sonra yazılan veri |
|---|---|---|---|
| `migration gate: database matches the journal` | **a** | Eski commit ve eski imaj aynı veritabanında açılır; G4 atlanır | Kalır |
| `unknown in database` | **b** | G4: yükseltme öncesi yedeğe dönülür | **Kaybolur** |
| Başka bir hata | Dur | Geri dönüş başlamaz, neden incelenir | — |

Sıra: "Ortak başlangıç", G1, G2, G3, (yalnız yol b) G4, G5, "Kapanış".

**G1. Eski imajlar duruyor mu, uygulamayı durdur.** Durdurma yeni kodun compose dosyasıyla yapılır: `ops` eski sürümde tanımlı olmayabilir ve açık bağlantısı adların değişmesini engellerdi.

<!-- blok: G1 -->
```sh
ESKI="$(cat var/compose/commit-onceki.txt)" &&
export ESKI &&
test -s var/compose/imaj-onceki.txt &&
xargs docker image inspect --format '{{.Id}} {{.RepoTags}}' < var/compose/imaj-onceki.txt &&
(set -o pipefail && docker compose config --services | grep -Ex 'api|ops' | xargs docker compose stop)
```

**G2. Eski koda geçiş.**

<!-- blok: G2 -->
```sh
test -z "$(git status --porcelain)" &&
git checkout "$ESKI"
```

**G3. Yolu seç.**

<!-- blok: G3 -->
```sh
npm ci &&
DATABASE_URL="$DB" npm run db:check
```

**G4, yalnız yol b. Yükseltmeden sonra yazılan veri kaybolur.** Yedek ayrı bir veritabanına ve klasöre açılır (PRODUCT X7). Doğrulama ve kapı geçmeden adlar değişmez; iki ad tek işlemde değişir. Yükseltilmiş veri silinmez: `spendgate_yukseltilmis` ve `var/compose/storage_yukseltilmis` olarak kalır.

<!-- blok: G4 -->
```sh
YEDEK="$(cat var/compose/yedek-onceki.txt)" &&
ADLAR="$(psql "${DB%/*}/postgres" -X -At -c "SELECT string_agg(datname, ' ' ORDER BY datname) FROM pg_database WHERE datname IN ('spendgate_geri', 'spendgate_yukseltilmis')")" &&
(test -z "$ADLAR" && test ! -e var/compose/storage_geri && test ! -e var/compose/storage_yukseltilmis || (echo "G4 başlamadı: önceki bir kopya duruyor" && false)) &&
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

**G4 hata verdiyse** önce hangi kopyaların durduğuna bakılır:

<!-- blok: G4A -->
```sh
psql "${DB%/*}/postgres" -X -At -c "SELECT datname FROM pg_database WHERE datname IN ('spendgate_geri', 'spendgate_yukseltilmis') ORDER BY datname" &&
ls -d var/compose/storage*
```

| Görünen | Anlamı | Yapılacak |
|---|---|---|
| Adında `_yukseltilmis` olan hiçbir şey yok | Adlar değişmeden durdu | G4B, sonra G4 baştan |
| `spendgate_yukseltilmis` ve `storage_geri` birlikte var | Adlar değişti, klasörler değişmedi | G4C. **Bitmeden G5 koşulmaz** |
| `_yukseltilmis` var, `_geri` yok, G4 `G4 başlamadı` yazdı | Önceki bir geri dönüşün kopyası duruyor; bu kez hiçbir şey değişmedi | G4D, sonra G4 baştan |

- **G4B: yarım kopyayı siler.** Adlar değişmişse durur; o durumda `var/compose/storage_geri` çalışan veritabanının deposudur ve silinmez.

  <!-- blok: G4B -->
  ```sh
  SAYI="$(psql "${DB%/*}/postgres" -X -At -c "SELECT count(*) FROM pg_database WHERE datname = 'spendgate_yukseltilmis'")" &&
  test "$SAYI" = 0 &&
  dropdb --if-exists --maintenance-db="${DB%/*}/postgres" spendgate_geri &&
  mkdir -p var/compose/storage_geri &&
  chmod -R u+w var/compose/storage_geri &&
  rm -r var/compose/storage_geri
  ```

- **G4C: kalan klasör taşımasını bitirir.** Yeni veritabanı eski depo klasörüyle kalmıştır. `spendgate_geri` veritabanı hâlâ duruyorsa adlar değişmemiştir ve blok durur.

  <!-- blok: G4C -->
  ```sh
  ADLAR="$(psql "${DB%/*}/postgres" -X -At -c "SELECT string_agg(datname, ' ' ORDER BY datname) FROM pg_database WHERE datname IN ('spendgate_geri', 'spendgate_yukseltilmis')")" &&
  test "$ADLAR" = spendgate_yukseltilmis &&
  test -d var/compose/storage_geri &&
  (test -e var/compose/storage_yukseltilmis || mv var/compose/storage var/compose/storage_yukseltilmis) &&
  test ! -e var/compose/storage &&
  mv var/compose/storage_geri var/compose/storage
  ```

- **G4D: önceki geri dönüşün kopyasını tarihli bir ada taşır.** Hiçbir şey silinmez; artık gerekmeyen kopyayı silmek ayrı bir karardır.

  <!-- blok: G4D -->
  ```sh
  test ! -e var/compose/storage_geri &&
  EK="$(date -u +%Y%m%d%H%M%S)" &&
  SAYI="$(psql "${DB%/*}/postgres" -X -At -c "SELECT count(*) FROM pg_database WHERE datname = 'spendgate_yukseltilmis'")" &&
  (test "$SAYI" = 0 || psql "${DB%/*}/postgres" -X -v ON_ERROR_STOP=1 -c "ALTER DATABASE spendgate_yukseltilmis RENAME TO spendgate_yukseltilmis_$EK") &&
  (test ! -e var/compose/storage_yukseltilmis || mv var/compose/storage_yukseltilmis "var/compose/storage_yukseltilmis_$EK")
  ```

**G5. İki yolun da sonu.** Eski imaj yoksa compose onu Docker Hub'da aramaz, durur.

<!-- blok: G5 -->
```sh
docker compose up -d --no-build --pull never --remove-orphans &&
curl -fsS --retry 30 --retry-delay 2 --retry-all-errors "http://localhost:${SPENDGATE_HTTP_PORT:-3200}/healthz" &&
cp var/compose/commit-onceki.txt var/compose/commit.txt
```

### Kapanış

Parola kabuktan silinir:

<!-- blok: Z1 -->
```sh
unset PGPASSWORD
```

Yükseltmeden ve geri dönüşten sonra klasör bir dalda değildir (detached HEAD). Aynı klasörde geliştirme de yapılıyorsa ona dönülür:

<!-- blok: Z2 -->
```sh
git switch main
```

Compose, komutun koşulduğu andaki `docker-compose.yml`'i okur. `main` ilerlemiş olabilir; bu yüzden üretimi değiştiren her compose komutundan (`up`, `stop`, `restart`, `build`, `run`) önce kurulu sürüme geçilir. `ps`, `logs` ve `exec` için gerekmez.

<!-- blok: Z3 -->
```sh
KURULU="$(cat var/compose/commit.txt)" &&
test -z "$(git status --porcelain)" &&
git checkout "$KURULU"
```

### v2.0.0 arşivi (G24.1)

`~/spendgate-arsiv/` altındadır, yalnız okunur; mühür tatbikatının kaynağıdır.

- Yedek: `20261207T234923Z/` (18 migration). İçindeki `SHA256SUMS` 7 dosyayı listeler ve 7/7 tutar; listenin kendi SHA256'sı `1c171935f52a76c35f34d8b9332586ab385607ea61ab8b685cf22c9fe068f4dd`.
- İmaj: `spendgate-v2.0.0-image.tar.gz`, `v2.0.0` etiketinden (`565100d`). SHA256 `197daf0cf1b603ceb5dbb14fc38912ee1780339bc83e628b5082d693efd3fe3e`.

## Dosya saklama ve temizlik (ADR-0013 §3–§6, ADR-0015 §2, §8)

İki iş vardır. **Saklama işi yalnız işaretler, temizlik işi yalnız siler.** İkisi de `--apply` verilmezse kuru çalışır: hiçbir şey yazmaz ya da silmez, yalnız sayıları ve kimlikleri basar.

Zamanlama: `ops` servisinin günlük koşusu, yedek ve yükleme başarılıysa `mark --apply` ve kuru `clean` çalıştırır. Kuru `clean`'in sayıları yalnız `ops` logundaki `msg:"ops.retention"` satırındadır (`docker compose logs ops`); e-posta gitmez. `mark` hatası koşuyu düşürmez, `ops.mark_failed` satırı olarak loglanır. **`clean --apply` elle kalır:** haftada bir, o günün yedeği yüklendikten sonra çalıştırılır (aşağıda "Haftalık temizlik").

Compose kurulumunda (API ile aynı imaj, ortam ve depo hacmi) dört ayrı adımdır; her adımın çıktısı okunmadan sonrakine geçilmez. İşaretleme, kuru ve gerçek:

<!-- blok: S1 -->
```sh
docker compose run --rm --no-deps api node dist-server/file-retention.mjs mark
```

<!-- blok: S2 -->
```sh
docker compose run --rm --no-deps api node dist-server/file-retention.mjs mark --apply
```

Temizlik, kuru ve gerçek:

<!-- blok: S3 -->
```sh
docker compose run --rm --no-deps api node dist-server/file-retention.mjs clean
```

<!-- blok: S4 -->
```sh
docker compose run --rm --no-deps api node dist-server/file-retention.mjs clean --apply
```

Kuru koşu konteynersiz de yapılır ("Ortak başlangıç"tan sonra; veritabanı ve depo adıyla verilir). `spendgate_dev` ya da `var/storage/spendgate_dev` üzerinde `--apply` reddedilir (çıkış 2).

<!-- blok: S5 -->
```sh
DATABASE_URL="$DB" FILE_STORAGE_DIR="$DEPO" npm run retention:mark &&
DATABASE_URL="$DB" FILE_STORAGE_DIR="$DEPO" npm run retention:clean
```

Ayarlar (ikisi de 0 ya da daha büyük tam sayı):

- `DISCARDED_RETENTION_DAYS` (varsayılan 90): `DISCARDED` ya da `PARSE_FAILED` olduktan kaç gün sonra dosya işaretlenir.
- `FILE_CLEANUP_GRACE_HOURS` (varsayılan 24): sahipsiz dosya kaç saatten eskiyse silinir.

Sıra ve kurallar:

1. Önce `mark` kuru, sonra `mark --apply`. Rapordaki "no start event" satırları hiçbir zaman işaretlenmez; bu satırlar incelenmelidir.
2. Sonra `clean` kuru; "orphan" listesine bakılır, sonra `clean --apply`. Atlanan (`skipped`) dosyalara dokunulmaz.
3. **`clean`, yedek alınırken çalışmaz.** Yedek ile `clean` aynı danışma kilidini ister. Kilit doluysa `clean` (kuru ya da `--apply`) hiçbir şey silmeden 4 koduyla çıkar: yedek bitince yeniden çalıştırılır. `clean` her silmeden önce kilidin hâlâ kendisinde olduğunu yoklar; değilse durur.
4. İşaretli belgenin önizlemesi 410 döner. Aynı dosya yeniden yüklenebilir.

Çıkış kodları: 0 başarılı, 1 kullanım ya da ayar hatası, 2 geliştirici verisinde `--apply` reddi, 4 (yalnız `clean`) yedek kilidi tutuyor.

### Haftalık temizlik

1. O günün yedeği yüklenmiş mi: `docker compose exec ops cat /app/var/ops/run.json`. `status` `ok`, `lastSuccessAt` bugün olmalı.
2. `docker compose run --rm --no-deps api node dist-server/file-retention.mjs clean`: "orphan" listesine bakılır.
3. `docker compose run --rm --no-deps api node dist-server/file-retention.mjs clean --apply`. Çıkış 4 ise yedek koşuyordur; bitince tekrarlanır.

## Zamanlanmış yedek: `ops` servisi (ADR-0015 §1–§4)

`ops` compose'da `migrate` bittikten sonra kalkar ve sürekli çalışır (`restart: unless-stopped`); port yayınlamaz, depoyu salt okunur bağlar. 60 saniyede bir koşu zamanının gelip gelmediğine bakar:

- Günlük slot `BACKUP_DAILY_AT` (Europe/Istanbul, `HH:MM`, varsayılan `03:00`). Son slottan beri deneme yoksa koşar; hiç koşu kaydı yokken (`ops_state` boş) ilk açılışta hemen koşar.
- **Telafi:** son başarı 24 saatten eskiyse ve son deneme en az 1 saat önceyse yeniden dener. Makine uykudan uyandığında ya da saat sıçradığında, atlanan slot sayısı ne olursa olsun tek koşu yapılır. Saat geri alındıysa, 1 dakikadan fazla ileri tarihli son başarı ve son deneme yok sayılır; koşu beklemeden yapılır (inceleme D-b).

Bir koşu sırasıyla şunları yapar: yedek (tek anlık görüntü), `build-info.json` (uygulama sürümü, son migration) ve `SHA256SUMS`, doğrulama, `tar` + age şifreleme, yükleme, koşu kaydı (`<stamp>.result.json`) ve yerel budama, `mark --apply`, kuru `clean` (bu ikisi yalnız başarılı koşuda), `ops_state/run.json`. Sertifika denetimi koşunun parçası değildir: tur onu yedekten bağımsız olarak saatte bir yapar ("Yerel ağdan HTTPS: `tls` profili"). Koşu git ve gh kullanmaz; `repo.bundle` ile GitHub dışa aktarımı yalnız elle yedektedir.

- Yalnız tamamlanmış ve doğrulanmış yedek yüklenir. `INCOMPLETE` ya da kilit zaman aşımı (`BACKUP_LOCK_WAIT_SEC`, varsayılan 600 sn) koşuyu başarısız yapar.
- Kilit bağlantısının ömür sınırı yoktur. Anlık görüntü işleminin ilk sorgusu kilidin hâlâ o bağlantıda olduğunu yoklar; bağlantı koptuysa koşu anlık görüntü almadan `backup_failed` ile düşer.
- **İki tür yerel düz yedek vardır:**
  - Elle yedek ("Elle yedek ve tatbikat"): `./backups/<stamp>/`. `ops` bu klasörü görmez ve hiçbir zaman budamaz; elle yedekler elle silinir.
  - `ops`'un kopyaları: `./backups/ops/<stamp>/` (konteynerde `/app/backups`). Smoke ve livecheck yığınları kendi adlı `backups` hacimlerini kullanır.
- Her `ops` koşusu, yedek dizini yazıldıysa yanına `backups/ops/<stamp>.result.json` (`{"status":"ok"|"failed","offsite":"configured"|"disabled"}`) yazar. Yalnız `status:"ok"` kaydı olan kopya başarılıdır (tam, doğrulanmış, dış yedek kapalı değilse yüklenmiş); kaydı olmayan dizin başarısız sayılır ama sayıya girer.
- **Budama kuralı:** son `BACKUP_LOCAL_KEEP` (varsayılan 7) kopya ve en son başarılı yedek her zaman kalır. Budama her biten koşuda, yükleme düştüğünde de yapılır; böylece dış depo uzun süre düşükken yüklenmemiş kopyalar da `BACKUP_LOCAL_KEEP` ile sınırlanır. Budanan kopyanın `<stamp>.result.json` ve `<stamp>.offsite.json` kayıtları da silinir. **Sınır:** saat ileriyken alınmış başarılı bir kopya, saat düzelince damgası yüzünden "en son başarılı" sayılmaya devam eder (ADR-0015 §4). Böyle bir kopya varsa saat düzeltildikten sonra elle silinir.
- Yarım şifreli kap (`backups/ops/.<stamp>.tar.age`, süreç yükleme sırasında öldüyse) `ops`'un sonraki açılışında silinir; logda `ops.partial_removed` (yalnız sayı).
- Dış yedek: kova `.env`'de `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` ve `BACKUP_AGE_RECIPIENT` (`age1…`) ile tanımlanır. Yalnız yerel yedek için `BACKUP_OFFSITE=disabled`. Yükleme sonrası yerelde `backups/ops/OFFSITE-SHA256SUMS` (her satır `<sha256>  <stamp>.tar.age`) ve `backups/ops/<stamp>.offsite.json` (kova, anahtar, `versionId`, boyut) kalır; şifreli kap yerelde tutulmaz.
- Eksik ya da hatalı yapılandırmada `ops` çıkmaz: eksik adları bir kez loglar (`ops.config_error`), `run.json`'a `config_error` yazar ve yedek almadan bekler. `/healthz` `offsite:"invalid"` gösterir. Düzeltip `docker compose up -d ops` ile yeniden yaratılır.
- Durum: `docker compose exec ops cat /app/var/ops/run.json` (`status`: `running`, `ok`, `failed` + `reason`, `config_error` + `missing`; `corruptAt` varsa dosya o anda bozuk bulunmuştur, bkz. `stale_backup`). Adımlar logda `msg:"ops.step"` satırlarıdır.

`ops` imajı `postgres:18`'in `VOLUME /var/lib/postgresql` bildirimini miras alır; her `ops` konteynerine boş, adsız bir hacim bağlanır. İçinde veri yoktur. `down -v` onu siler ama kurulumun veritabanını da siler, üretimde koşulmaz; düz `down` bırakır (#121, kabul edildi; ADR-0017 §4).

### Uyku

Sunucu olan Mac adaptördeyken uyumamalıdır: `sudo pmset -c sleep 0`, ayrıca Ayarlar → Pil → "Ekran kapalıyken otomatik uykuyu engelle". Uyku sırasında nabız kesilir; o sırada gelen Healthchecks alarmı gerçektir. Uyanınca izleme turu nabzı döndürür. `ops` yalnız uyku günlük slotu (`BACKUP_DAILY_AT`, varsayılan 03:00) aştıysa tek telafi koşusu yapar; aşmadıysa koşu olmaz.

### Elle yedek ve tatbikat

"Ortak başlangıç"tan sonra. Üç argüman her zaman verilir: argümansız `backup` geliştirme veritabanına gider. Çıkış 0 tam, 3 `INCOMPLETE`, 5 kilit zaman aşımı. `gh` GitHub'dan yalnız okur.

<!-- blok: E1 -->
```sh
npm run backup -- "$DB" backups "$DEPO"
```

Fixture tatbikatı (ADR-0007 §10) kendi verisini üretir ve parolasız yerel geliştirme sunucusunda koşar: `PG_BASE_URL=postgres://localhost:5432 npm run drill:restore`.

## Anahtarlar (AC22.3, ADR-0015 §4)

- Sunucuda yalnız age **alıcısı** (açık anahtar, `BACKUP_AGE_RECIPIENT`) durur.
- **Özel anahtar** X25519'dur. Projenin `age-encryption` kütüphanesiyle bellekte üretildi ve diske hiç yazılmadı. Apple Passwords'te ve kâğıtta durur; iki kopya da alıcıyla eşleşerek sınandı.
  - Makinede kalıcı kopyası yoktur. Geri yüklemede Passwords'ten yetkisi `700` olan geçici bir klasöre (dosya `600`) yazılır, iş bitince silinir ve silindiği denetlenir.
  - Homebrew'daki `age-keygen` varsayılan olarak post-quantum kimlik (`age1pq…`) üretir. Yeni anahtar elle üretilecekse `-pq=false` verilir (#129). Aşağıdaki blok alıcıyı (`Public key: age1…`) basar; dosya Passwords'e ve kâğıda geçirildikten sonra "Dış yedekten geri dönüş"ün R6 bloğuyla silinir.

    <!-- blok: N1 -->
    ```sh
    D="$(mktemp -d)" &&
    chmod 700 "$D" &&
    (umask 077 && age-keygen -pq=false -o "$D/identity.txt")
    ```
- **Geri yükleme anahtarı** (kovada yalnız listeleme ve okuma yetkili) Apple Passwords'tadır; `.env`'e girmez, yalnız o kabukta ortam değişkeni olarak verilir.
- Sunucu anahtarı (`BACKUP_S3_*`) yalnız yazar ve listeler; eski sürümleri kovanın varsayılan Object Lock saklaması (compliance, 30 gün) korur. Compliance'ta kimse, ana anahtar da, kilidi kısaltamaz. Bedeli: yanlış bir yükleme de 30 gün silinemez.
- Bilinen sınır: Apple Passwords sunucu olan Mac'in anahtar zincirine de eşitlenir. Tarama anahtar zincirini kapsamaz; şifreleme depo tarafını korur, makinenin ele geçirilmesini değil.

Tarama: `npm run secret-scan`; konteynersiz biçimi `npm run secret-scan -- --no-docker`. Öbür seçenekleri `--root <dir>` ve `--env-file <path>`'tir. Ağaçta (`node_modules` ve `.git` hariç), ortamda, her konteynerin ortamı ve dosya sisteminde ve her hacimde özel anahtar desenini; `backups/<stamp>`, `backups/ops/<stamp>` ve `var/restore-offsite/<stamp>` düz yedeklerinin içinde ayrıca `.env`'deki gizli değerleri arar. Rapor yalnız yer ve değişken adı basar. Çıkış 0 temiz, 1 bulgu, 2 tarama düştü.

Tarama ayrıca test imza anahtarlarını arar (ADR-0016 §9). Ağaçtaki tek yerleri `tests/fixtures/einvoice/signing/test-leaf-*.key`'dir. Orada bulunurlarsa rapor `secret-scan: test fixture <yol>` satırı basar; bu bir bulgu değildir. Aynı anahtar başka bir dosyada, düz yedekte, konteyner dosya sisteminde ya da hacimde `test signing key in …` bulgusudur ve çıkış 1 olur.

## Dış yedekten geri dönüş (B4, AC22.5)

Üç adımdır: indirip çözmek, yedeği denemek, istenirse üretim verisinin yerine koymak. "Ortak başlangıç" bloğuyla başlanır.

1. İndir, doğrula, çöz. Okuma anahtarı yalnız bu kabukta verilir; gizli değer komut satırına yazılmaz. Önce uç, bölge ve kova, sonra anahtar kimliği, sonra anahtar:

   <!-- blok: R1 -->
   ```sh
   export RESTORE_S3_ENDPOINT RESTORE_S3_REGION RESTORE_S3_BUCKET &&
   read -r RESTORE_S3_ENDPOINT &&
   read -r RESTORE_S3_REGION &&
   read -r RESTORE_S3_BUCKET
   ```

   <!-- blok: R2 -->
   ```sh
   export RESTORE_S3_ACCESS_KEY_ID &&
   read -rs RESTORE_S3_ACCESS_KEY_ID
   ```

   <!-- blok: R3 -->
   ```sh
   export RESTORE_S3_SECRET_ACCESS_KEY &&
   read -rs RESTORE_S3_SECRET_ACCESS_KEY
   ```

   Özel anahtar Passwords'ten yapıştırılır:

   <!-- blok: R4 -->
   ```sh
   D="$(mktemp -d)" &&
   chmod 700 "$D" &&
   read -rs K
   ```

   <!-- blok: R5 -->
   ```sh
   (umask 077 && printf '%s\n' "$K" > "$D/identity.txt") &&
   unset K &&
   bash scripts/restore-offsite.sh --identity "$D/identity.txt"
   ```

   **Özel anahtar dosyası, R5 geçse de düşse de hemen silinir.** Son satır `identity removed` olmalıdır:

   <!-- blok: R6 -->
   ```sh
   rm -P "$D/identity.txt" &&
   rmdir "$D" &&
   test ! -e "$D" &&
   echo "identity removed"
   ```

   Gizli değerler ekrana yansımaz. Anahtar kimliği 25, anahtar en az 31, özel anahtar 74 karakterdir (`AGE-SECRET-KEY-1…`); uzunluk tutmuyorsa yapıştırma eksiktir. Stok `age` çözerken "could be decrypted by a future quantum computer" uyarısı basar. Bu beklenir: alıcı X25519'dur, PQ'ya geçiş #129'dadır.

   Nesne `--key` ile seçilir; varsayılanı üretimin adı `spendgate/backup.tar.age`'dir (üretimin `ops`'u her zaman bu adla yazar; livecheck'inki `livecheck/backup.tar.age`). Ad kabuktan miras alınmaz; geçersiz ad hiçbir istekten önce reddedilir. Varsayılan "current" sürümdür; eski bir sürüm `--version-id` ile seçilir (`versionId`'ler `backups/ops/<stamp>.offsite.json`'dadır; budanan kopyanın kaydı da silinir, eski sürümler B2 arayüzünden listelenir). Betik boyutu ve `sha256`'yı nesnenin meta verisiyle karşılaştırır. `backups/ops/OFFSITE-SHA256SUMS` (K1; `RESTORE_OFFSITE_BACKUPS` ile değişir) varsa yalnız o kabın satırını `shasum` ile denetler. "no line" hatası, "current" sürümün yüklemesi sonradan doğrulanamamış bir koşudan geldiğini gösterir (ADR-0015 §4, bilinen sınır 8): önceki sürüm `--version-id` ile seçilir ya da `RESTORE_OFFSITE_BACKUPS` boş bir klasörü gösterirse yalnız meta veri denetimi yapılır. Sonra stok `age` ile çözer, tam beş dosyayı açar ve içerideki `SHA256SUMS`'ı doğrular. Çıktı `var/restore-offsite/<stamp>/`'tir. Eksik okuma anahtarı yalnız adıyla bildirilir; hata çıkışı 1'dir ve düz çıktı bırakılmaz.
2. Yedeği dene. Tatbikat onu aynı sunucuda `spendgate_restore_drill` veritabanına ve `var/storage/restore_drill`'e yükler; `spendgate`'e dokunmaz. Manifesti doğrular, migration kapısını ve production paketinin `/healthz`'ini denetler. Sunucu `PG_BASE_URL`'dedir; URL'ye yazılmış parola reddedilir.

   <!-- blok: R7 -->
   ```sh
   GELEN="$(set -o pipefail && ls -d var/restore-offsite/2*Z | tail -n 1)" &&
   echo "$GELEN" &&
   PG_BASE_URL="${DB%/*}" bash scripts/restore-drill.sh --from "$GELEN"
   ```

   PASS'tan sonra denemenin kopyası silinir:

   <!-- blok: R8 -->
   ```sh
   dropdb --maintenance-db="${DB%/*}/postgres" spendgate_restore_drill &&
   chmod -R u+w var/storage/restore_drill &&
   rm -r var/storage/restore_drill
   ```

3. **Üretim verisinin yerine koymak, yalnız gerekiyorsa.** Çalışan sistemde yedekten sonra yazılan veri kaybolur. Kod, yedeğin son migration'ını taşıyan sürümde olmalıdır ("Makine yok", 4. adım). Önce o kodun imajı derlenir, sonra uygulama durdurulur ve yedek gösterilir:

   <!-- blok: R9 -->
   ```sh
   docker compose build &&
   (set -o pipefail && docker compose config --services | grep -Ex 'api|ops' | xargs docker compose stop) &&
   echo "$GELEN" > var/compose/yedek-onceki.txt
   ```

   Sonra "Geri dönüş"ün G4 bloğu aynen koşulur (hata verirse oradaki adımlarla). Yerinden alınan veri `spendgate_yukseltilmis` ve `var/compose/storage_yukseltilmis` adıyla kalır. Sonra uygulama açılır:

   <!-- blok: R10 -->
   ```sh
   docker compose up -d --no-build &&
   curl -fsS --retry 30 --retry-delay 2 --retry-all-errors "http://localhost:${SPENDGATE_HTTP_PORT:-3200}/healthz" &&
   DATABASE_URL="$DB" npm run db:check &&
   git rev-parse HEAD > var/compose/commit.txt
   ```

### Makine yok

1. Yeni makinede "Kurulum"un ön koşulları ve `age` kurulur (denetim: `age --version`).
2. "Kurulum" bölümü koşulur; depo GitHub'dan klonlanır. Yeni `.env` yazılır, eski parola gerekmez. Yalnız yedeği denemek için bütün yığın yerine PostgreSQL yeter:

   <!-- blok: M1 -->
   ```sh
   docker compose up -d postgres
   ```

3. Yukarıdaki 1. adım koşulur. Yerel `OFFSITE-SHA256SUMS` olmadığı için yalnız meta veri denetimi yapılır.
4. Yedeğin son migration'ı okunur. Sürüm etiketine değil `migration`'a bakılır: `appVersion` 2.0.0 yazan üretim yedekleri v2.0.0'dan sonraki migration'ları taşır.

   <!-- blok: M2 -->
   ```sh
   GELEN="$(set -o pipefail && ls -d var/restore-offsite/2*Z | tail -n 1)" &&
   cat "$GELEN/build-info.json" &&
   ls drizzle &&
   read -r MIGRATION
   ```

   `drizzle/` listesindeki son `.sql` aynı addaysa (uzantısız) kod doğru sürümdedir, geçiş gerekmez. Değilse o migration'ı getiren commit'e geçilir ve bağımlılıklar yeniden kurulur:

   <!-- blok: M3 -->
   ```sh
   KOD="$(git log --diff-filter=A --format=%H -- "drizzle/$MIGRATION.sql")" &&
   echo "$KOD" &&
   test -n "$KOD" &&
   git checkout "$KOD"
   ```

   <!-- blok: M4 -->
   ```sh
   npm ci
   ```

5. Yukarıdaki 2. adım, sonra veriyi yerine koymak için 3. adım koşulur.

## Uyarılar ve dış nabız (ADR-0015 §5, §6)

İzleme API sürecindedir ve yalnız işçi açıkken çalışır (`WORKER_ENABLED=true`; restore tatbikatı onu kapatır). `MONITOR_INTERVAL_MS` (varsayılan 5 dk) arayla beş koşula bakar. Her yeni koşul `ALERT_EMAIL_TO`'ya tek e-posta olur. Konu `Savak alert: <koşul>`'dur; gövde yalnız koşul adını, varsa sayıyı ve zamanı taşır. Aynı koşul kapanmadan ikinci e-posta gitmez; kapanıp yeniden çıkarsa gider. Uyarı gönderilemediyse SMTP dönünce gider. Teslim ilkesi "en az bir kez"dir: e-posta gittikten sonra `monitor_state/alerts.json` yazılamazsa sonraki tur aynı uyarıyı yeniden gönderir (inceleme D-e). `ALERT_CHANNEL=disabled` iken koşul yalnız ilk çıktığında `monitor conditions` satırıyla loglanır.

Tur girdilerini ayrı ayrı okur. Okunamayan girdi `monitor tour failed` satırında `input` alanıyla görünür: `started`, `run`, `cert` ya da `dead_letters`. O girdinin koşulu o turda ne açılır ne kapanır; öbür koşullar değerlendirilir ve e-postaları gider. Tur yine hatalı sayılır, nabız atılmaz. `input:"run"`, API'nin `run.json`'ı okuyamadığını gösterir (izin ya da G/Ç hatası): `docker compose exec api ls -l /app/var/ops` ile izinlere bakın. İçeriği bozuk `run.json` bu satırı yazmaz; `stale_backup` koşulunu hemen açar. Örneğin veritabanı düşükken `input:"dead_letters"` yazılır, `worker_failing` yine e-postalanır. `input` alanı olmayan `monitor tour failed` satırı, bastırma kayıtlarının (`monitor_state/alerts.json`, `logged.json`) okunamadığını gösterir: o turda hiç e-posta gitmez. Hacmin sahibini (`/app/var/monitor` 1000) ve dosyaların JSON olduğunu denetleyin.

Uyarı kanalı `.env`'de `ALERT_SMTP_HOST`, `ALERT_SMTP_PORT` (varsayılan 587), `ALERT_SMTP_USER`, `ALERT_SMTP_PASS`, `ALERT_SMTP_FROM` ve `ALERT_EMAIL_TO` ile tanımlanır. Bunlar olmadan API production'da açılmaz; kanal istenmiyorsa açıkça `ALERT_CHANNEL=disabled` yazılır. Uyarıyı gönderici hesap (`savak.spendgate@gmail.com`, `ALERT_SMTP_*`) gönderir; alıcı (`ALERT_EMAIL_TO`) ürün sahibinin kişisel adresidir ve Healthchecks alarmları da aynı adrese gider. Adres yalnız `.env`'dedir. Gönderici hesabın kendine gönderdiği posta telefonda bildirim vermez; bu yüzden alıcı gönderici olmamalıdır. Aktarım şifrelidir (465'te TLS, başka portta STARTTLS zorunlu). Uyarı SMTP'si `ALERT_SMTP_PROBE_MS` (varsayılan 60 dk) arayla e-posta göndermeden yoklanır. Başarısızlıkta 30 sn arayla 3 deneme yapılır, sonra 5, 10, 20 ve 60 dk beklenir. Aynı anda tek yoklama koşar; yavaş bir yoklama sürerken zamanlayıcı yenisini açmaz.

### Koşullar ve nasıl kapatılır

| Koşul | Ne zaman | Nasıl kapatılır |
|---|---|---|
| `stale_backup` | Son başarılı `ops` koşusu `BACKUP_MAX_AGE_HOURS`'tan (varsayılan 26 saat) eski; hiç yoksa izlemenin ilk açılışından sayılır. 1 dakikadan fazla ileri tarihli son başarı (saat geri alındı) yok sayılır ve yine ilk açılıştan sayılır. 1 saatten yeni bir `running` kaydı koşulu erteler (1 dakikadan fazla ileri tarihliyse ertelemez). **Bozuk `run.json`:** 26 saat beklenmez, koşul hemen açılır; logda `ops.state_corrupt` vardır. | **`ops.state_corrupt` varsa:** elle bir şey yapmayın, dosyayı silmeyin ya da düzeltmeyin. `ops` kaydı kendisi onarır ve hemen yedek alır; `ops.run` satırında `status:"ok"` arayın. Uyarı en az 2 saat açık kalır; başarılı yedek ve 2 saat tamamlanınca kendiliğinden kapanır. Bu sürede nabız kesilir ve Healthchecks DOWN verebilir; beklenen durumdur. `ops.config_error` da varsa `ops` yedek almaz: önce o giderilir (aşağıda). Yedek düştüyse aşağıdaki `reason` giderilir, telafi koşusu 1 saat sonra gelir. `ops` bozukluk yüzünden saatte en çok bir koşu başlatır; dosya bir saat içinde yeniden bozulursa onarım saat dolunca yapılır. `ops.state_corrupt` ile `ops.tour` birlikte her dakika yineleniyorsa `run.json` yazılamıyordur ve yedek alınmıyordur: `ops_state` hacminin doluluğu, sahibi ve izinleri düzeltilir (`docker compose exec ops ls -ld /app/var/ops`, `docker compose exec ops df -h /app/var/ops`). **Öbür durumlar:** `docker compose ps ops` ve `docker compose logs ops`: `ops.config_error` varsa eksik adlar `.env`'e girer ve `docker compose up -d ops`; `ops.run_failed` varsa `reason` (`lock_timeout`, `incomplete`, `backup_failed`, `upload_failed`) giderilir. Telafi koşusu son denemeden en geç 1 saat sonra gelir; koşu başarıyla bitince koşul kapanır. |
| `worker_failing` | İşçi üst üste `MONITOR_WORKER_FAILED_TOURS` (varsayılan 3) turda hata verdi. | `docker compose logs api` içinde `worker step failed` satırının `step` ve `err` alanları (çoğunlukla veritabanı bağlantısı). Veritabanı düşükken ölü mektup sayısı okunamaz (`input:"dead_letters"`), bu koşul yine e-postalanır. Neden giderilince ilk hatasız turda sayaç sıfırlanır, koşul kapanır. |
| `dead_letters` | Kullanılabilir token'ın onay e-postası teslim edilemedi (Masa'daki teslim hatası, O5); gövdede sayı. | Masa'da hatanın alıcısı ve sınıfı görülür, onay SMTP'si düzeltilir, OPERATOR linki yeniden gönderir (A8: eski token geçersiz olur). Kimse göndermezse belge 72 saat dolunca EXPIRED olur ve koşul kendiliğinden kapanır; yani koşul 72 saate kadar açık kalabilir. |
| `certificate` | `ops`'un son sertifika sonucu `WARN` (kök ≤ 30 gün) ya da `FAIL` (zincir geçersiz, süre dolmuş ya da `root.crt` yok) ve 48 saatten yeni. | `npm run cert:check -- --url https://<ana-makine> --ca var/compose/tls/root.crt` ile ayrıntı görülür. `root.crt` eksikse ya da kök yenilendiyse aşağıdaki "`root.crt`" adımı uygulanır. `ops` sertifikayı yedekten bağımsız olarak saatte bir denetler; düzeltmeden sonra en geç bir saatte `OK` yazar ve koşul sonraki izleme turunda kapanır. Beklemeden denetletmek için `docker compose exec ops rm /app/var/ops/cert.json`: kayıt yoksa sonraki tur (en geç 60 sn) denetler. `docker compose restart ops` yetmez; kayıt hacimde kalır. `ops` artık koşmuyorsa sonuç 48 saatte bayatlar ve yerine `stale_backup` uyarır. |
| `signature_test_root` | API `SIGNATURE_TEST_ROOT_FILE` ile açıldı (e-Fatura imzalarında test kökü etkin) ve `ALERT_SUBJECT_TAG` yok. `/healthz` `signature:"test-root"` der. Canlı kontrolde etiket sabit olduğu için açılmaz. Smoke'ta açılır ve uyarı yığının kendi Mailpit'ine gider; bu beklenen durumdur. | Üretimde hiç açılmamalıdır. Varsayılan compose bu adı geçirmez ve `.env`'den okumaz. Açıldıysa ad bir `docker-compose.override.yml`'den, `run`'ın `-e` seçeneğinden ya da `up`'ın ortamından geliyordur (#126 deseni). O kaynak kaldırılır ve `docker compose up -d api` çalıştırılır. Açılış logu `signature: production roots`, `/healthz` `signature:"production"` dediğinde koşul sonraki turda kapanır. O sürede yüklenen ve `TEST KÖKÜ` taşıyan belgeler DISCARD edilir. |

Koşul açıkken nabız atılmaz. Koşul açıkken makine çökerse ayrıca haber gelmez; bu yüzden koşul gecikmeden kapatılır.

### Dış nabız (AC22.7, AC22.8)

`HEARTBEAT_URL` gizlidir; `.env`'e girer, loglanmaz, `/healthz` yalnız `heartbeat:"configured"` ya da `"none"` der. Compose onu hem `api`'ye hem `ops`'a verir. Nabzın iki kaynağı vardır.

1. **İzleme turu (API):** her 5 dakikada bir, gövdesiz GET atar (zaman aşımı 10 sn). Şu koşullardan biri varsa nabız atılmaz:
   - tur hata verdiyse;
   - bir koşul açıksa;
   - uyarı kanalı açık ama son 2 saatte başarılı yoklama ya da gönderim yoksa.

   Tur bu kararı her seferinde `monitor_state/health.json`'a yazar (`at`, `beat`); dosya önce yanına yazılır, sonra yeniden adlandırılır.
2. **Başarılı `ops` koşusu:** koşunun sonunda `health.json`'ı salt okunur okur. Kayıt `beat:true` diyorsa ve en çok 15 dakika eskiyse tek bir GET atar. `run.json` `corruptAt` taşıyorsa, koşu başarısızsa ya da `health.json` yok, bozuk, bayat (15 dakikadan eski ya da 1 dakikadan fazla ileri tarihli) veya sağlıksızsa nabız atmaz. Karar `ops` logunda tek satırdır: `ops.heartbeat` ve `record` (`healthy`, `unhealthy`, `stale`, `corrupt`, `missing`, `unreadable`) ile `sent`. `unreadable`, `ops`'un (uid 999) dosyayı okuyamadığını gösterir: `monitor_state` hacminin sahibini ve izinlerini denetleyin (`/app/var/monitor` 1000, dosya 0644 olmalı).

`ops` kaydı yalnız okur; K3'ü ve uyarı SMTP'si koşulunu atlayamaz. API yeniden başlarken yoklama ilk turdan önce koşar, nabız kesilmez. Açılış yoklaması geçici olarak düşerse 30 sn arayla 3 deneme yapılır, sonra 5 dakika beklenir; nabız ilk sağlıklı turda döner (en kötü durumda yaklaşık 10 dakika). `WORKER_ENABLED=false` iken (ör. restore tatbikatı) izleme kapalıdır: uyarı gitmez, turdan nabız atılmaz, sağlık kaydı yazılmaz. Kayıt 15 dakikada bayatladığı için `ops`'un nabzı da durur.

Healthchecks.io'da kontrolün süresi 5 dk, toleransı 30 dk'dır; alarm kişisel adrese gider. Uyarı SMTP'si gerçekten bozulursa nabız en geç yaklaşık 2 saat 35 dakika içinde kesilir: 2 saatlik pencere, 5 dakikalık tur ve 30 dakikalık tolerans.

**Sınır:** `HEARTBEAT_URL` yoksa açılış logu `external heartbeat: none` der. O durumda içeriden uyarı SMTP'ye ve makinenin ayakta olmasına bağlıdır; makine tamamen kapanırsa ya da SMTP arızalanırsa hiçbir uyarı gitmez. Bastırma kayıtları okunamazsa da uyarı gitmez; tur hatalı olduğu için yalnız nabız kesilir.

## Canlı kontrol ve yük

- **Varsayılan yığınla birlikte (#106).** Livecheck'in imajı, hacimleri ve ağı proje adını taşır; varsayılan `spendgate` yığınıyla yalnız makine portlarında çakışır: API 3200, `--tls` ile ayrıca Mailpit 8125 ve vekilin 80/443'ü. Her `--livecheck up`, birleşik compose yapılandırmasının yayınlayacağı portlardan biri doluysa hiçbir şey kaldırmadan durur ve portu basar. Üretim açıkken başka port seçilir: `--port N` (API), `--tls` ile `--mail-port N`. 80/443 değiştirilemez; doluysa mesaj o portu kullananın kapatılmasını ister. Üretim `tls` profiliyle açıksa `--tls` livecheck için önce o kapatılır. Sınırlar (inceleme D-c):
  - Yoklama yalnız `127.0.0.1`'e bağlanır. Yalnız LAN adresine ya da IPv6'ya bağlı bir dinleyici kaçar; o durumda compose eskisi gibi bağlama hatasıyla düşer.
  - Koruma kendi projesini ayırmaz: açık bir livecheck'i yeniden `up` etmek kendi portu yüzünden reddedilir. Önce `npm run smoke -- --livecheck down`.
- `npm run smoke -- --livecheck up [--tls] --ops`, `.env`'den yalnız 13 adı okur: `ALERT_SMTP_HOST`, `ALERT_SMTP_PORT`, `ALERT_SMTP_USER`, `ALERT_SMTP_PASS`, `ALERT_SMTP_FROM`, `ALERT_EMAIL_TO`, `LIVECHECK_HEARTBEAT_URL`, `BACKUP_S3_*` (beş ad) ve `BACKUP_AGE_RECIPIENT`. Biri eksik ya da boşsa hiçbir şey kalkmadan adlar basılır.
  - **Nabız:** `LIVECHECK_HEARTBEAT_URL` ikinci bir Healthchecks denetimidir; yığına `HEARTBEAT_URL` adıyla geçer. Üretimin `HEARTBEAT_URL`'i livecheck'e hiç gitmez, livecheck üretimin denetimini beslemez.
  - **Uyarı konusu (#124):** livecheck'in uyarıları üretimle aynı alıcıya gider ama konu `Savak alert [livecheck]: <koşul>`'dur. Etiket `docker-compose.livecheck.yml`'de sabittir (`ALERT_SUBJECT_TAG: livecheck`); başka değer API'yi açılışta durdurur. Varsayılan compose bu adı geçirmez; üretimin konusu etiketsiz kalır.
  - **Nesne:** livecheck'in `ops`'u aynı kovaya `livecheck/backup.tar.age` adıyla yazar. Ad `docker-compose.livecheck.yml`'de sabittir (#124'teki desen); varsayılan compose `BACKUP_S3_OBJECT_KEY`'i hiç geçirmez, üretim her zaman `spendgate/backup.tar.age`'e yazar ve üretimin "current" sürümü livecheck'ten etkilenmez (inceleme Ö1). `ops` adı hâlâ okuduğu için kendi `docker-compose.override.yml`'niz ya da `run`'a verilen `-e BACKUP_S3_OBJECT_KEY=…` üretimi başka nesneye yöneltebilir; üretimde bu ikisinde ad verilmez (#126). Livecheck nesnesi de kovanın 30 günlük compliance kilidine girer; kova alanı kullanır. Geri dönüşü `RESTORE_OFFSITE_BACKUPS=$(mktemp -d) bash scripts/restore-offsite.sh --identity <dosya> --key livecheck/backup.tar.age` ile sınanır. Livecheck'in `OFFSITE-SHA256SUMS`'ı kendi `backups` hacmindedir; makinedeki `backups/ops/OFFSITE-SHA256SUMS` üretimindir ve o satırı taşımaz, boş klasör verilmezse 2. adım "no line" ile durur. `--tls --ops` ile `ops` ancak `root.crt` dışa aktarıldıktan sonra kalkar. `--ops` olmadan livecheck `ALERT_CHANNEL=disabled` ve `BACKUP_OFFSITE=disabled` ile kalkar, `.env` okumaz.
- **Örnek belgeler (`--samples`, ADR-0026 §5).** Livecheck'te sağlayıcı anahtarı yoktur, yüklenen PDF okunmaz (#61). `--livecheck up`'a `--samples` eklenirse seed'den sonra okunmuş alanlı belgeler ve PDF karantinaları yazılır; onayda bekleyenlerden birinin dosyası PNG'dir (`sample-07-waiting.png`, onaycının yakınlaştırması için), ötekilerinki PDF. `operator@livecheck.local` o koşudaki FINANCE şifresiyle açılır. `--tls` ve `--ops` ile birlikte de verilir. Yalnız yeni kurulumda yazar.
  - `--tls` ile örnek adımı hata verirse betik FINANCE şifresini basmadan durur ve yığın açık kalır. Çaresi `--livecheck down`, sonra yeniden `up`'tır.
- Yük: `read -rs LOAD_PASSWORD && export LOAD_PASSWORD`, sonra `npm run load:xml -- --origin <APP_ORIGIN> [--email <adres>] [--count 60] [--per-minute 25]` (varsayılan e-posta livecheck'in yer tutucu FINANCE hesabıdır). FINANCE bu koşuya özel departman, OPERATOR ve 2026-11 zarfını kurar; OPERATOR her seferinde yeni ETTN ve fatura numarasıyla e-Fatura XML'i yükleyip SUBMIT eder. `--tls` ile ayrıca `NODE_EXTRA_CA_CERTS=var/livecheck/root.crt` verilir. Şifre yalnız ortamdan okunur ve basılmaz. Dakikada 30 ve üstü istek atılmadan 2 koduyla reddedilir (#110).

## Kapıda açıklanamayan süre ya da zaman aşımı (AC23B.9, #138, ADR-0018 §1)

Tam kapıda (`npm run check`, pre-commit) bir test dosyası dakikalarca sürer ya da `Test timed out` / `Hook timed out` ile düşer ve tek başına koşunca yeşildir. Kod aramadan önce makinenin o pencerede uyuyup uyumadığına bakılır:

1. Koşunun başlangıç ve bitiş saati alınır (Bash/CI çıktısının zaman damgaları ya da commit çağrısının saati). `pmset` yerel saatle yazar.
2. `pmset -g log | grep -E "^<YYYY-MM-DD> <SS>:" | grep -E '^\S+ \S+ \S+ (Sleep|Wake|DarkWake) '` ile o saatin uyku ve uyanma olayları süzülür (ikinci süzgeç olay sütununa bakar; `PreventUserIdleSystemSleep` gibi assertion satırlarını eler). `Entering Sleep state due to 'Clamshell Sleep' … <n> secs` ve ardından gelen `DarkWake`/`Wake` aranır.
3. Uyku penceresi koşunun içindeyse neden budur: vitest süresi duvar saatiyle sayar; süreç uyanınca birikmiş süre o anda koşan testi ya da kancayı zaman aşımına düşürür ve dosyanın süresi uyku süresini içerir (#138: `budget.test.ts` 557999 ms, uyku 559 s).
4. Uyku yoksa başka neden aranır: aynı veritabanında eşzamanlı bir vitest (#128) ya da ağır bir arka plan işi.

Önlem: kapı koşarken kapak kapatılmaz. `caffeinate` kapak uykusunu önlemez. Otomatik tespit fikri: #148.

## e-Fatura imza kökleri (ADR-0016 §10, AC23.8)

Sabitlenmiş KamuSM kökleri ve alt kökleri `src/server/einvoice/signature/roots/` altındadır. Özetleri (dosya baytlarının SHA-256'sı) aynı klasördeki `ROOTS.sha256`'dadır; satır biçimi `shasum` çıktısıdır, yolsuz dosya adıyla. `npm run check` içindeki `scripts/check-trust-roots.mjs` üç durumda düşer: listede olmayan bir dosya, özeti tutmayan bir dosya ya da bu klasörde test kökü. API açılışta aynı listeyi denetler; tutmazsa açılmaz. Liste yalnız PR ile değişir.

KamuSM yeni bir kök ya da Mali Mühür/NES alt kökü yayımladığında:

1. Sertifika tarayıcıyla `https://sertifikalar.kamusm.gov.tr`'den geçici bir klasöre indirilir. `openssl x509 -in <dosya> -noout -subject -issuer -dates -fingerprint -sha256` ile konu, veren ve tarihler okunur. Alt kökün vereni listede bir kök olmalıdır.
2. Dosya `roots/`'a `cp` ile kopyalanır. `ROOTS.sha256`'ya `roots/` klasörü içinde alınan `shasum -a 256 <dosya>` satırı eklenir. Bayt kopyası dosya yazım kuralının kayıtlı istisnasıdır; PR gövdesinde kaynak adresi ve özetle anılır.
3. `npm run check` yeşil olmalıdır. PR birleşip imaj yeniden derlenince yeni kök geçerli olur.

Süresi dolan kök ya da alt kök listeden **çıkarılmaz**: doğrulama zamanı imza anıdır ve eski faturaların imzası o ana göre geçerlidir. Örneğin Mali Mühür ESHS S2 2026-12-07'de doldu. İptal listesi (CRL/OCSP) denetlenmez. KamuSM bir kökü ele geçirilmiş ilan ederse o dosya PR ile çıkarılır; o köke zincirlenen yeni belgeler UNTRUSTED olur, eski satırların kayıtlı durumu değişmez.

**Test kökü.** `tests/fixtures/einvoice/signing/test-root.pem` yalnız `SIGNATURE_TEST_ROOT_FILE` ile eklenir. Bu ad yalnız `docker-compose.smoke.yml` ve `docker-compose.livecheck.yml`'de sabittir. Dosyanın özeti `test-root.sha256` ile tutmazsa API açılmaz. Üretimde etkin olduğu `/healthz` `signature:"test-root"`, açılış logu `signature: test root enabled` ve `signature_test_root` uyarısıyla görünür; kapatma adımı yukarıdaki koşul tablosundadır.

## Test PKI'sini yenileme (ADR-0016 §9)

`tests/einvoice-test-pki.test.ts`, `tests/fixtures/einvoice/signing/` altındaki bir sertifikanın bitişine bir yıldan az kalınca `check`'i düşürür. Smoke, `load:xml` ve E2E "şimdi" ile imzaladığından süresi dolan bir test sertifikası bütün kapıyı birden kırmızıya çevirir; test bunu bir yıl önceden yakalar. Bugünkü bitiş: tümü 2046-01-01.

1. Geçici bir klasörde 13 sertifikanın hepsi yeniden üretilir. Konu, veren, `basicConstraints` ve `keyUsage` aynı kalır: yapı `tests/fixtures/einvoice/SOURCE.md` "İmza doğrulaması"nda, bugünkü değerler `openssl x509 -in <dosya> -noout -subject -issuer -ext basicConstraints,keyUsage` çıktısında. Geçerlilik en az 10 yıldır. İki yaprak anahtarı (`test-leaf-rsa.key`, `test-leaf-ec.key`) yeniden kullanılabilir; kök ve ara CA anahtarları üretimden sonra atılır, repoya girmez. Örnek, kök ve ondan bir yaprak:

   <!-- blok: P1 -->
   ```sh
   D="$(mktemp -d)" &&
   chmod 700 "$D" &&
   cp tests/fixtures/einvoice/signing/test-leaf-rsa.key "$D/" &&
   openssl req -x509 -newkey rsa:2048 -nodes -keyout "$D/root.key" -out "$D/test-root.pem" -subj "/C=TR/O=SpendGate Test/CN=SpendGate Test Root - NOT FOR PRODUCTION" -not_before 20460101000000Z -not_after 20660101000000Z -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" &&
   openssl req -new -key "$D/test-leaf-rsa.key" -subj "/C=TR/CN=SpendGate Test Tedarikçi A.Ş./serialNumber=9000000001" -utf8 -out "$D/leaf.csr" &&
   printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,nonRepudiation\n' > "$D/leaf.ext" &&
   openssl x509 -req -in "$D/leaf.csr" -CA "$D/test-root.pem" -CAkey "$D/root.key" -out "$D/test-leaf-rsa.pem" -not_before 20460101000000Z -not_after 20660101000000Z -extfile "$D/leaf.ext"
   ```

2. Kök anahtarı ve ara dosyalar silinir, kalanların özeti alınır:

   <!-- blok: P2 -->
   ```sh
   rm -P "$D/root.key" &&
   rm "$D/leaf.csr" "$D/leaf.ext" &&
   (cd "$D" && shasum -a 256 *.pem *.key > SHA256SUMS && shasum -a 256 -c SHA256SUMS)
   ```

   Dosyalar `signing/`'e `cp` ile kopyalanır ve orada aynı `SHA256SUMS` ile denetlenir. Bu bayt kopyası, dosya yazım kuralının kayıtlı istisnasıdır (N-notu); PR gövdesinde anılır.
3. `src/server/einvoice/signature/test-root.sha256`, `shasum -a 256 tests/fixtures/einvoice/signing/test-root.pem` çıktısının özetiyle güncellenir (PEM dosyasının baytları). `src/server/einvoice/signature/test-certs.sha256` de yeniden yazılır: `signing/` altındaki her `.pem` için bir satır, `<sertifika DER SHA-256> <SubjectPublicKeyInfo DER SHA-256>  <dosya adı>`. `scripts/check-trust-roots.mjs` bu listeyi fixture'lardan yeniden hesaplar; eksik, fazla ya da farklı satır `check`'i düşürür. Liste, hiçbir test sertifikasının (hangi kodlamayla ya da aynı anahtarla yeniden düzenlenmiş olursa olsun) sabit kök klasörüne girmediğini hem `check`'te hem API açılışında denetlemek için kullanılır.
4. SOURCE.md'deki bitiş listesi (`- \`<dosya>\` bitiş <YYYY-MM-DD>`) yeni tarihlerle güncellenir. Ardından `npm run check` ve `npm run test:e2e` yeşil olmalıdır; smoke CI'da koşar.

## İmaj digest'i güncelleme

- **MinIO ve `mc` (CI smoke):** `docker buildx imagetools inspect cgr.dev/chainguard/minio:latest` ve `docker buildx imagetools inspect cgr.dev/chainguard/minio-client:latest` ile yeni digest alınır. `docker-compose.smoke.yml`'deki digest PR ile değiştirilir ve smoke yeşil olmalıdır. Eski digest çekilemez olursa CI smoke açıkça kırmızı olur.
- **Mailpit (`docker-compose.yml`, AC23B.12):** sürüm ve çok mimarili index digest'iyle sabittir. Yeni sürümün digest'i `docker buildx imagetools inspect axllent/mailpit:<sürüm>` çıktısındaki üst `Digest`'tir (MediaType `oci.image.index`). PR ile değiştirilir; `tests/tls-config.test.ts` her birleşik yapılandırmada aynı değeri arar. Üretimdeki kap merge sonrasında yenilenir.
- **`postgres` ve `node` (`Dockerfile`, `ops` aşaması):** digest değişince eksik kütüphane denetlenir:

  <!-- blok: D1 -->
  ```sh
  docker build --target ops -t spendgate-ops:probe .
  ```

  <!-- blok: D2 -->
  ```sh
  docker run --rm --entrypoint "" spendgate-ops:probe sh -c 'ldd /usr/local/bin/node | grep "not found"'
  ```

  D2'nin çıktısı boş, çıkışı 1 olmalıdır. Değilse eksik kütüphane aynı node digest'inden kopyalanır (bugünkü örnek: `libatomic.so.1`).

## Yerel ağdan HTTPS: `tls` profili (ADR-0014)

Vekil (Caddy) yalnız TLS sonlandırır; arayüzü yine API sunar. Yalnız vekilin 80 ve 443 portları ağa açılır; API, PostgreSQL ve Mailpit loopback'te kalır.

Kurulumun `.env`'ine (ana makine adı **küçük harf**; `APP_ORIGIN` birebir karşılaştırılır):

```ini
SPENDGATE_TLS_HOST=sunucu.local
SPENDGATE_APP_ORIGIN=https://sunucu.local
SPENDGATE_TRUST_PROXY=true
```

Üç satır birlikte yazılır: `SPENDGATE_TLS_HOST` doluyken `SPENDGATE_TRUST_PROXY=true` değilse API açılmaz (ADR-0019 §3). `tls` profili bırakılırsa `SPENDGATE_TLS_HOST` ve `SPENDGATE_TRUST_PROXY` boşaltılır, `SPENDGATE_APP_ORIGIN` geri alınır.

Sonra vekil açılır. 80 ya da 443 doluysa blok durur; portu tutan kapatılır.

<!-- blok: T1 -->
```sh
! nc -z 127.0.0.1 80 &&
! nc -z 127.0.0.1 443 &&
docker compose --profile tls up -d
```

Sertifika yerel sertifika makamındandır:

- Kök sertifika ikinci cihaza elle kurulur: `docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt ./var/root.crt` (`var/` git'te yok sayılır; ağaç kirli kalırsa yükseltme blokları durur). iPhone'da profil kurulur, sonra Ayarlar → Genel → Hakkında → Sertifika Güven Ayarları'nda tam güven açılır.
- Kökün ve aranın **özel anahtarı** yalnız `caddy_data` hacmindedir. Kopyalanmaz, git'e ve düz yedeğe girmez; hiçbir servis bu hacmi bağlamaz.
- **`root.crt`:** `ops`'un saatlik sertifika denetimi (yedekten bağımsız) kökü `var/compose/tls/root.crt`'den okur (salt okunur) ve `.env`'de `CERT_CHECK_URL=https://sunucu.local` ister. Kurulumda ve kök her değiştiğinde: `docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt ./var/compose/tls/root.crt`. Dosya yoksa sonuç `FAIL`'dir ve `certificate` uyarısı gider. `CERT_CHECK_URL` boşsa denetim "yapılandırılmamış"tır, uyarı üretmez.
- **`caddy_data` kaybı:** Caddy yeni kök üretir. Kök yukarıdaki komutla yeniden dışa aktarılır, `var/compose/tls/root.crt`'ye ve bütün cihazlara yeniden kurulur. Eski kökle denetim `FAIL` verir; yeni kök yerleşince `ops` en geç bir saat içinde `OK` yazar.
- Ömürler: kök 3600 gün, ara 7 gün, yaprak 12 saat. Ara ve yaprak kendiliğinden yenilenir.

Denetim: `npm run cert:check -- --url https://sunucu.local --ca ./var/root.crt` (aynı makinede `--address 127.0.0.1` eklenebilir). Kökün kalan günü 30 ve altındaysa `WARN` (çıkış 1); zincir doğrulanmıyorsa `FAIL` (çıkış 2). Aynı denetimi `ops` saatte bir yapar; `WARN` ve `FAIL` `certificate` uyarısıdır ("Uyarılar ve dış nabız").

Sınırlar:

- `TRUST_PROXY=true` iken API `127.0.0.1`'den de yayınlıdır. Aynı makinedeki, vekile uğramayan bir istek `X-Forwarded-For`'u kendisi yazabilir. Ağdan gelen istek için bu yol yoktur.
- Docker çalışma zamanının port yönlendirmesi istemci adresini ağ geçidine çeviriyorsa, ağdaki bütün istemciler tek rate-limit sayacını paylaşır.

Canlı kontrol yığını: `npm run smoke -- --livecheck up --tls [--host <ad>] [--port N] [--mail-port N]`. FINANCE şifresi her kalkışta rastgele üretilir ve yalnız terminale basılır. `root.crt` `var/livecheck/`'e çıkarılır. `--livecheck logs --tls` API ve vekil loglarını basar. `--livecheck down` CA'yı da siler; ikinci cihazdaki profil kaldırılır.
