# SpendGate — İşletim Kılavuzu

Bu belge, kurulumdan sonra elle yapılan işletim adımlarını toplar. Dilim 20 saklama ve temizlik bölümüyle başlar; kurulum, yükseltme, yedek ve restore bölümleri Dilim 22–24'te eklenir (AC24.6).

## Dosya saklama ve temizlik (ADR-0013 §3–§6, ADR-0015 §2, §8)

İki iş vardır. **Saklama işi yalnız işaretler, temizlik işi yalnız siler.** İkisi de `--apply` verilmezse kuru çalışır: hiçbir şey yazmaz ya da silmez, yalnız sayıları ve kimlikleri basar.

Zamanlama: `ops` servisinin günlük koşusu, yedek ve yükleme başarılıysa `mark --apply` ve kuru `clean` çalıştırır. Kuru `clean`'in sayıları yalnız `ops` logundaki `msg:"ops.retention"` satırındadır (`docker compose logs ops`); e-posta gitmez. `mark` hatası koşuyu düşürmez, `ops.mark_failed` satırı olarak loglanır. **`clean --apply` elle kalır:** haftada bir, o günün yedeği yüklendikten sonra çalıştırılır (aşağıda "Haftalık temizlik").

Compose kurulumunda (API ile aynı imaj, ortam ve depo hacmi):

```sh
docker compose run --rm --no-deps api node dist-server/file-retention.mjs mark            # kuru
docker compose run --rm --no-deps api node dist-server/file-retention.mjs mark --apply
docker compose run --rm --no-deps api node dist-server/file-retention.mjs clean           # kuru
docker compose run --rm --no-deps api node dist-server/file-retention.mjs clean --apply
```

Geliştirme makinesinde: `npm run retention:mark` ve `npm run retention:clean`. `spendgate_dev` ya da `var/storage/spendgate_dev` üzerinde `--apply` reddedilir (çıkış 2).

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

Bir koşu sırasıyla şunları yapar: yedek (tek anlık görüntü), `build-info.json` (uygulama sürümü, son migration) ve `SHA256SUMS`, doğrulama, `tar` + age şifreleme, yükleme, koşu kaydı (`<stamp>.result.json`) ve yerel budama, `mark --apply`, kuru `clean` (bu ikisi yalnız başarılı koşuda), `ops_state/run.json`. Sertifika denetimi koşunun parçası değildir: tur onu yedekten bağımsız olarak saatte bir yapar ("Yerel ağdan HTTPS: `tls` profili"). Koşu git ve gh kullanmaz; `repo.bundle` ile GitHub dışa aktarımı yalnız elle `npm run backup`'tadır.

- Yalnız tamamlanmış ve doğrulanmış yedek yüklenir. `INCOMPLETE` ya da kilit zaman aşımı (`BACKUP_LOCK_WAIT_SEC`, varsayılan 600 sn) koşuyu başarısız yapar.
- Kilit bağlantısının ömür sınırı yoktur. Anlık görüntü işleminin ilk sorgusu kilidin hâlâ o bağlantıda olduğunu yoklar; bağlantı koptuysa koşu anlık görüntü almadan `backup_failed` ile düşer.
- **İki tür yerel düz yedek vardır:**
  - Elle yedek (`npm run backup`): `./backups/<stamp>/`. `ops` bu klasörü görmez ve hiçbir zaman budamaz; elle yedekler elle silinir.
  - `ops`'un kopyaları: `./backups/ops/<stamp>/` (konteynerde `/app/backups`). Smoke ve livecheck yığınları kendi adlı `backups` hacimlerini kullanır.
- Her `ops` koşusu, yedek dizini yazıldıysa yanına `backups/ops/<stamp>.result.json` (`{"status":"ok"|"failed","offsite":"configured"|"disabled"}`) yazar. Yalnız `status:"ok"` kaydı olan kopya başarılıdır (tam, doğrulanmış, dış yedek kapalı değilse yüklenmiş); kaydı olmayan dizin başarısız sayılır ama sayıya girer.
- **Budama kuralı:** son `BACKUP_LOCAL_KEEP` (varsayılan 7) kopya ve en son başarılı yedek her zaman kalır. Budama her biten koşuda, yükleme düştüğünde de yapılır; böylece dış depo uzun süre düşükken yüklenmemiş kopyalar da `BACKUP_LOCAL_KEEP` ile sınırlanır. Budanan kopyanın `<stamp>.result.json` ve `<stamp>.offsite.json` kayıtları da silinir. **Sınır:** saat ileriyken alınmış başarılı bir kopya, saat düzelince damgası yüzünden "en son başarılı" sayılmaya devam eder (ADR-0015 §4). Böyle bir kopya varsa saat düzeltildikten sonra elle silinir.
- Yarım şifreli kap (`backups/ops/.<stamp>.tar.age`, süreç yükleme sırasında öldüyse) `ops`'un sonraki açılışında silinir; logda `ops.partial_removed` (yalnız sayı).
- Dış yedek: kova `.env`'de `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` ve `BACKUP_AGE_RECIPIENT` (`age1…`) ile tanımlanır. Yalnız yerel yedek için `BACKUP_OFFSITE=disabled`. Yükleme sonrası yerelde `backups/ops/OFFSITE-SHA256SUMS` (her satır `<sha256>  <stamp>.tar.age`) ve `backups/ops/<stamp>.offsite.json` (kova, anahtar, `versionId`, boyut) kalır; şifreli kap yerelde tutulmaz.
- Eksik ya da hatalı yapılandırmada `ops` çıkmaz: eksik adları bir kez loglar (`ops.config_error`), `run.json`'a `config_error` yazar ve yedek almadan bekler. `/healthz` `offsite:"invalid"` gösterir. Düzeltip `docker compose up -d ops` ile yeniden yaratılır.
- Durum: `docker compose exec ops cat /app/var/ops/run.json` (`status`: `running`, `ok`, `failed` + `reason`, `config_error` + `missing`; `corruptAt` varsa dosya o anda bozuk bulunmuştur, bkz. `stale_backup`). Adımlar logda `msg:"ops.step"` satırlarıdır.

`ops` imajı `postgres:18`'in `VOLUME /var/lib/postgresql` bildirimini miras alır; her `ops` konteynerine boş, adsız bir hacim bağlanır. İçinde veri yoktur. `docker compose down -v` onu siler; düz `down` bırakır, `docker volume prune` ile temizlenir (#121, kabul edildi; ADR-0017 §4).

### Uyku

Sunucu olan Mac adaptördeyken uyumamalıdır: `sudo pmset -c sleep 0`, ayrıca Ayarlar → Pil → "Ekran kapalıyken otomatik uykuyu engelle". Uyku sırasında nabız kesilir; o sırada gelen Healthchecks alarmı gerçektir. Uyanınca izleme turu nabzı döndürür. `ops` yalnız uyku günlük slotu (`BACKUP_DAILY_AT`, varsayılan 03:00) aştıysa tek telafi koşusu yapar; aşmadıysa koşu olmaz.

### Elle yedek ve tatbikat

`npm run backup` arayüzü aynıdır; çıkış 0 tam, 3 `INCOMPLETE`, 5 kilit zaman aşımı. `npm run drill:restore` fixture tatbikatıdır (ADR-0007 §10).

## Anahtarlar (AC22.3, ADR-0015 §4)

- Sunucuda yalnız age **alıcısı** (açık anahtar, `BACKUP_AGE_RECIPIENT`) durur.
- **Özel anahtar** X25519'dur. Projenin `age-encryption` kütüphanesiyle bellekte üretildi ve diske hiç yazılmadı. Apple Passwords'te ve kâğıtta durur; iki kopya da alıcıyla eşleşerek sınandı.
  - Makinede kalıcı kopyası yoktur. Geri yüklemede Passwords'ten yetkisi `700` olan bir `mktemp -d` klasörüne (dosya `600`) yazılır, iş bitince silinir ve silindiği denetlenir.
  - Homebrew'daki `age-keygen` varsayılan olarak post-quantum kimlik (`age1pq…`) üretir. Yeni anahtar elle üretilecekse `age-keygen -pq=false` kullanılır (#129).
- **Geri yükleme anahtarı** (kovada yalnız listeleme ve okuma yetkili) Apple Passwords'tadır; `.env`'e girmez, yalnız o kabukta ortam değişkeni olarak verilir.
- Sunucu anahtarı (`BACKUP_S3_*`) yalnız yazar ve listeler; eski sürümleri kovanın varsayılan Object Lock saklaması (compliance, 30 gün) korur. Compliance'ta kimse, ana anahtar da, kilidi kısaltamaz. Bedeli: yanlış bir yükleme de 30 gün silinemez.
- Bilinen sınır: Apple Passwords sunucu olan Mac'in anahtar zincirine de eşitlenir. Tarama anahtar zincirini kapsamaz; şifreleme depo tarafını korur, makinenin ele geçirilmesini değil.

Tarama: `npm run secret-scan [-- --root <dir>] [--env-file <path>] [--no-docker]`. Ağaçta (`node_modules` ve `.git` hariç), ortamda, her konteynerin ortamı ve dosya sisteminde ve her hacimde özel anahtar desenini; `backups/<stamp>`, `backups/ops/<stamp>` ve `var/restore-offsite/<stamp>` düz yedeklerinin içinde ayrıca `.env`'deki gizli değerleri arar. Rapor yalnız yer ve değişken adı basar. Çıkış 0 temiz, 1 bulgu, 2 tarama düştü.

Tarama ayrıca test imza anahtarlarını arar (ADR-0016 §9). Ağaçtaki tek yerleri `tests/fixtures/einvoice/signing/test-leaf-*.key`'dir. Orada bulunurlarsa rapor `secret-scan: test fixture <yol>` satırı basar; bu bir bulgu değildir. Aynı anahtar başka bir dosyada, düz yedekte, konteyner dosya sisteminde ya da hacimde `test signing key in …` bulgusudur ve çıkış 1 olur.

## Dış yedekten geri dönüş (B4, AC22.5)

İki adımdır; ikinci adımı kişi çalıştırır.

1. İndir, doğrula, çöz. Okuma anahtarı yalnız bu kabukta verilir; gizli değer komut satırına yazılmaz:

   ```sh
   export RESTORE_S3_ENDPOINT=<uç> RESTORE_S3_REGION=<bölge> RESTORE_S3_BUCKET=<kova>
   read -rs RESTORE_S3_ACCESS_KEY_ID && export RESTORE_S3_ACCESS_KEY_ID
   read -rs RESTORE_S3_SECRET_ACCESS_KEY && export RESTORE_S3_SECRET_ACCESS_KEY
   umask 077; D="$(mktemp -d)"; chmod 700 "$D"
   read -rs K && printf '%s\n' "$K" > "$D/identity.txt"; unset K   # Passwords'ten yapıştır
   bash scripts/restore-offsite.sh --identity "$D/identity.txt" [--version-id <id>] [--key <nesne adı>]
   rm -P "$D/identity.txt"; rmdir "$D"; test ! -e "$D" && echo "identity removed"
   ```

   Değerler ekrana yansımaz. Anahtar kimliği 25, anahtar en az 31, özel anahtar 74 karakterdir (`AGE-SECRET-KEY-1…`); uzunluk tutmuyorsa yapıştırma eksiktir. Stok `age` çözerken "could be decrypted by a future quantum computer" uyarısı basar. Bu beklenir: alıcı X25519'dur, PQ'ya geçiş #129'dadır.

   Nesne `--key` ile seçilir; varsayılanı üretimin adı `spendgate/backup.tar.age`'dir (üretimin `ops`'u her zaman bu adla yazar; livecheck'inki `livecheck/backup.tar.age`). Ad kabuktan miras alınmaz; geçersiz ad hiçbir istekten önce reddedilir. Varsayılan "current" sürümdür; eski bir sürüm `--version-id` ile seçilir (`versionId`'ler `backups/ops/<stamp>.offsite.json`'dadır; budanan kopyanın kaydı da silinir, eski sürümler B2 arayüzünden listelenir). Betik boyutu ve `sha256`'yı nesnenin meta verisiyle karşılaştırır. `backups/ops/OFFSITE-SHA256SUMS` (K1; `RESTORE_OFFSITE_BACKUPS` ile değişir) varsa yalnız o kabın satırını `shasum -a 256 -c` ile denetler. "no line" hatası, "current" sürümün yüklemesi sonradan doğrulanamamış bir koşudan geldiğini gösterir (ADR-0015 §4, bilinen sınır 8): önceki sürüm `--version-id` ile seçilir ya da `RESTORE_OFFSITE_BACKUPS=$(mktemp -d)` ile yalnız meta veri denetimi yapılır. Sonra stok `age -d` ile çözer (`brew install age`), tam beş dosyayı açar ve içerideki `SHA256SUMS`'ı doğrular. Çıktı `var/restore-offsite/<stamp>/`'tir. Eksik okuma anahtarı yalnız adıyla bildirilir; hata çıkışı 1'dir ve düz çıktı bırakılmaz.
2. Betiğin bastığı komut: `bash scripts/restore-drill.sh --from var/restore-offsite/<stamp>`. Tatbikat `spendgate_restore_drill` veritabanına ve `var/storage/restore_drill`'e yükler, manifesti doğrular, migration kapısını ve production paketinin `/healthz`'ini denetler. Veritabanı parolasını `PGPASSWORD`'den, o yoksa `.env`'deki `POSTGRES_PASSWORD`'den okur. `.env` yoksa parola kabukta `read -rs PGPASSWORD && export PGPASSWORD` ile verilir; URL'ye yazılmış parola reddedilir. Sunucu `PG_BASE_URL`'dedir (varsayılan `postgres://localhost:5432`).

Bu yol yedeğin geri dönebilir olduğunu kanıtlar. Production verisine geri dönüş adımları Dilim 24'te yazılır.

### Makine yok

1. Yeni makinede Docker, Node (`.nvmrc`), git ve `age` kurulur.
2. Depo GitHub'dan klonlanır, `npm ci` çalıştırılır.
3. Yukarıdaki 1. adım çalıştırılır. Yerel `OFFSITE-SHA256SUMS` olmadığı için yalnız meta veri denetimi yapılır.
4. `var/restore-offsite/<stamp>/build-info.json`'daki `appVersion` ve `migration` okunur. O sürümün etiketine (`v<appVersion>`) ya da o migration'ı son migration olarak taşıyan commit'e geçilir.
5. Bir PostgreSQL sunucusu açılır, 2. adım çalıştırılır.

## Uyarılar ve dış nabız (ADR-0015 §5, §6)

İzleme API sürecindedir ve yalnız işçi açıkken çalışır (`WORKER_ENABLED=true`; restore tatbikatı onu kapatır). `MONITOR_INTERVAL_MS` (varsayılan 5 dk) arayla beş koşula bakar. Her yeni koşul `ALERT_EMAIL_TO`'ya tek e-posta olur. Konu `SpendGate alert: <koşul>`'dur; gövde yalnız koşul adını, varsa sayıyı ve zamanı taşır. Aynı koşul kapanmadan ikinci e-posta gitmez; kapanıp yeniden çıkarsa gider. Uyarı gönderilemediyse SMTP dönünce gider. Teslim ilkesi "en az bir kez"dir: e-posta gittikten sonra `monitor_state/alerts.json` yazılamazsa sonraki tur aynı uyarıyı yeniden gönderir (inceleme D-e). `ALERT_CHANNEL=disabled` iken koşul yalnız ilk çıktığında `monitor conditions` satırıyla loglanır.

Tur girdilerini ayrı ayrı okur. Okunamayan girdi `monitor tour failed` satırında `input` alanıyla görünür: `started`, `run`, `cert` ya da `dead_letters`. O girdinin koşulu o turda ne açılır ne kapanır; öbür koşullar değerlendirilir ve e-postaları gider. Tur yine hatalı sayılır, nabız atılmaz. `input:"run"`, API'nin `run.json`'ı okuyamadığını gösterir (izin ya da G/Ç hatası): `docker compose exec api ls -l /app/var/ops` ile izinlere bakın. İçeriği bozuk `run.json` bu satırı yazmaz; `stale_backup` koşulunu hemen açar. Örneğin veritabanı düşükken `input:"dead_letters"` yazılır, `worker_failing` yine e-postalanır. `input` alanı olmayan `monitor tour failed` satırı, bastırma kayıtlarının (`monitor_state/alerts.json`, `logged.json`) okunamadığını gösterir: o turda hiç e-posta gitmez. Hacmin sahibini (`/app/var/monitor` 1000) ve dosyaların JSON olduğunu denetleyin.

Uyarı kanalı `.env`'de `ALERT_SMTP_HOST`, `ALERT_SMTP_PORT` (varsayılan 587), `ALERT_SMTP_USER`, `ALERT_SMTP_PASS`, `ALERT_SMTP_FROM` ve `ALERT_EMAIL_TO` ile tanımlanır. Bunlar olmadan API production'da açılmaz; kanal istenmiyorsa açıkça `ALERT_CHANNEL=disabled` yazılır. Uyarıyı gönderici hesap (`savak.spendgate@gmail.com`, `ALERT_SMTP_*`) gönderir; alıcı (`ALERT_EMAIL_TO`) ürün sahibinin kişisel adresidir ve Healthchecks alarmları da aynı adrese gider. Adres yalnız `.env`'dedir. Gönderici hesabın kendine gönderdiği posta telefonda bildirim vermez; bu yüzden alıcı gönderici olmamalıdır. Aktarım şifrelidir (465'te TLS, başka portta STARTTLS zorunlu). Uyarı SMTP'si `ALERT_SMTP_PROBE_MS` (varsayılan 60 dk) arayla e-posta göndermeden yoklanır. Başarısızlıkta 30 sn arayla 3 deneme yapılır, sonra 5, 10, 20 ve 60 dk beklenir. Aynı anda tek yoklama koşar; yavaş bir yoklama sürerken zamanlayıcı yenisini açmaz.

### Koşullar ve nasıl kapatılır

| Koşul | Ne zaman | Nasıl kapatılır |
|---|---|---|
| `stale_backup` | Son başarılı `ops` koşusu `BACKUP_MAX_AGE_HOURS`'tan (varsayılan 26 saat) eski; hiç yoksa izlemenin ilk açılışından sayılır. 1 dakikadan fazla ileri tarihli son başarı (saat geri alındı) yok sayılır ve yine ilk açılıştan sayılır. 1 saatten yeni bir `running` kaydı koşulu erteler (1 dakikadan fazla ileri tarihliyse ertelemez). **Bozuk `run.json`:** 26 saat beklenmez, koşul hemen açılır; logda `ops.state_corrupt` vardır. | **`ops.state_corrupt` varsa:** elle bir şey yapmayın, dosyayı silmeyin ya da düzeltmeyin. `ops` kaydı kendisi onarır ve hemen yedek alır; `ops.run` satırında `status:"ok"` arayın. Uyarı en az 2 saat açık kalır; başarılı yedek ve 2 saat tamamlanınca kendiliğinden kapanır. Bu sürede nabız kesilir ve Healthchecks DOWN verebilir; beklenen durumdur. `ops.config_error` da varsa `ops` yedek almaz: önce o giderilir (aşağıda). Yedek düştüyse aşağıdaki `reason` giderilir, telafi koşusu 1 saat sonra gelir. `ops` bozukluk yüzünden saatte en çok bir koşu başlatır; dosya bir saat içinde yeniden bozulursa onarım saat dolunca yapılır. `ops.state_corrupt` ile `ops.tour` birlikte her dakika yineleniyorsa `run.json` yazılamıyordur ve yedek alınmıyordur: `ops_state` hacminin doluluğu, sahibi ve izinleri düzeltilir (`docker compose exec ops ls -ld /app/var/ops`, `docker compose exec ops df -h /app/var/ops`). **Öbür durumlar:** `docker compose ps ops` ve `docker compose logs ops`: `ops.config_error` varsa eksik adlar `.env`'e girer ve `docker compose up -d ops`; `ops.run_failed` varsa `reason` (`lock_timeout`, `incomplete`, `backup_failed`, `upload_failed`) giderilir. Telafi koşusu son denemeden en geç 1 saat sonra gelir; koşu başarıyla bitince koşul kapanır. |
| `worker_failing` | İşçi üst üste `MONITOR_WORKER_FAILED_TOURS` (varsayılan 3) turda hata verdi. | `docker compose logs api` içinde `worker step failed` satırının `step` ve `err` alanları (çoğunlukla veritabanı bağlantısı). Veritabanı düşükken ölü mektup sayısı okunamaz (`input:"dead_letters"`), bu koşul yine e-postalanır. Neden giderilince ilk hatasız turda sayaç sıfırlanır, koşul kapanır. |
| `dead_letters` | Kullanılabilir token'ın onay e-postası teslim edilemedi (Masa'daki teslim hatası, O5); gövdede sayı. | Masa'da hatanın alıcısı ve sınıfı görülür, onay SMTP'si düzeltilir, OPERATOR linki yeniden gönderir (A8: eski token geçersiz olur). Kimse göndermezse belge 72 saat dolunca EXPIRED olur ve koşul kendiliğinden kapanır; yani koşul 72 saate kadar açık kalabilir. |
| `certificate` | `ops`'un son sertifika sonucu `WARN` (kök ≤ 30 gün) ya da `FAIL` (zincir geçersiz, süre dolmuş ya da `root.crt` yok) ve 48 saatten yeni. | `npm run cert:check -- --url https://<ana-makine> --ca var/compose/tls/root.crt` ile ayrıntı görülür. `root.crt` eksikse ya da kök yenilendiyse aşağıdaki "`root.crt`" adımı uygulanır. `ops` sertifikayı yedekten bağımsız olarak saatte bir denetler; düzeltmeden sonra en geç bir saatte `OK` yazar ve koşul sonraki izleme turunda kapanır. Beklemeden denetletmek için `docker compose exec ops rm /app/var/ops/cert.json`: kayıt yoksa sonraki tur (en geç 60 sn) denetler. `docker compose restart ops` yetmez; kayıt hacimde kalır. `ops` artık koşmuyorsa sonuç 48 saatte bayatlar ve yerine `stale_backup` uyarır. |
| `signature_test_root` | API `SIGNATURE_TEST_ROOT_FILE` ile açıldı (e-Fatura imzalarında test kökü etkin) ve `ALERT_SUBJECT_TAG` yok. `/healthz` `signature:"test-root"` der. Canlı kontrolde etiket sabit olduğu için açılmaz. Smoke'ta açılır ve uyarı yığının kendi Mailpit'ine gider; bu beklenen durumdur. | Üretimde hiç açılmamalıdır. Varsayılan compose bu adı geçirmez ve `.env`'den okumaz. Açıldıysa ad bir `docker-compose.override.yml`'den ya da `docker compose run -e`/`up` ortamından geliyordur (#126 deseni). O kaynak kaldırılır ve `docker compose up -d api` çalıştırılır. Açılış logu `signature: production roots`, `/healthz` `signature:"production"` dediğinde koşul sonraki turda kapanır. O sürede yüklenen ve `TEST KÖKÜ` taşıyan belgeler DISCARD edilir. |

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

## Yükseltme notu (v2.0.0 → Dilim 23C)

Yükseltmeden önce:

- **Yedek:** Yükseltme öncesi yedek `pg_dump` ile ya da eski kodla alınır. Yeni kodun `npm run backup`'ı, 0031 migration'ı uygulanmamış veritabanını `dump is missing: TRIGGER public … _no_truncate` ile reddeder. `pg_dump` yalnız veritabanını kapsar, dosya deposunu kapsamaz; ikisini birlikte alan yol eski kodla `npm run backup`'tır.
- **TLS denetimi:** `grep -E '^SPENDGATE_(TLS_HOST|TRUST_PROXY)=' .env`. `SPENDGATE_TLS_HOST` doluysa `SPENDGATE_TRUST_PROXY=true` olmalıdır; değilse API açılmaz ve logda `SPENDGATE_TLS_HOST is set: SPENDGATE_TRUST_PROXY=true is required in .env` yazar. `tls` profilini bırakmış kurulum `SPENDGATE_TLS_HOST`'u boşaltır.

Dilim 24 tatbikatı v2.0.0 `.env`'iyle başlar. Yeni sürüme geçişte `.env`'e eklenir:

- `ALERT_SMTP_HOST`, `ALERT_SMTP_FROM`, `ALERT_EMAIL_TO` (gerekirse `ALERT_SMTP_PORT`, `ALERT_SMTP_USER`, `ALERT_SMTP_PASS`) ya da `ALERT_CHANNEL=disabled`. Bunsuz API production'da açılmaz ve varsayılan compose yığını kalkmaz.
- `BACKUP_S3_*` ve `BACKUP_AGE_RECIPIENT` ya da `BACKUP_OFFSITE=disabled`. Bunsuz `ops` `config_error`'da bekler, yedek almaz ve 26 saat sonra `stale_backup` uyarır.
- İsteğe bağlı: `HEARTBEAT_URL`; `--livecheck up --ops` için `LIVECHECK_HEARTBEAT_URL`; `tls` profilinde `CERT_CHECK_URL=https://<ana-makine>` ve `var/compose/tls/root.crt`.

## Canlı kontrol ve yük

- **Varsayılan yığınla birlikte (#106).** Livecheck'in imajı, hacimleri ve ağı proje adını taşır; varsayılan `spendgate` yığınıyla yalnız makine portlarında çakışır: API 3200, `--tls` ile ayrıca Mailpit 8125 ve vekilin 80/443'ü. Her `--livecheck up`, birleşik compose yapılandırmasının yayınlayacağı portlardan biri doluysa hiçbir şey kaldırmadan durur ve portu basar. Üretim açıkken başka port seçilir: `--port N` (API), `--tls` ile `--mail-port N`. 80/443 değiştirilemez; doluysa mesaj o portu kullananın kapatılmasını ister. Üretim `tls` profiliyle açıksa `--tls` livecheck için önce o kapatılır. Sınırlar (inceleme D-c):
  - Yoklama yalnız `127.0.0.1`'e bağlanır. Yalnız LAN adresine ya da IPv6'ya bağlı bir dinleyici kaçar; o durumda compose eskisi gibi bağlama hatasıyla düşer.
  - Koruma kendi projesini ayırmaz: açık bir livecheck'i yeniden `up` etmek kendi portu yüzünden reddedilir. Önce `npm run smoke -- --livecheck down`.
- `npm run smoke -- --livecheck up [--tls] --ops`, `.env`'den yalnız 13 adı okur: `ALERT_SMTP_HOST`, `ALERT_SMTP_PORT`, `ALERT_SMTP_USER`, `ALERT_SMTP_PASS`, `ALERT_SMTP_FROM`, `ALERT_EMAIL_TO`, `LIVECHECK_HEARTBEAT_URL`, `BACKUP_S3_*` (beş ad) ve `BACKUP_AGE_RECIPIENT`. Biri eksik ya da boşsa hiçbir şey kalkmadan adlar basılır.
  - **Nabız:** `LIVECHECK_HEARTBEAT_URL` ikinci bir Healthchecks denetimidir; yığına `HEARTBEAT_URL` adıyla geçer. Üretimin `HEARTBEAT_URL`'i livecheck'e hiç gitmez, livecheck üretimin denetimini beslemez.
  - **Uyarı konusu (#124):** livecheck'in uyarıları üretimle aynı alıcıya gider ama konu `SpendGate alert [livecheck]: <koşul>`'dur. Etiket `docker-compose.livecheck.yml`'de sabittir (`ALERT_SUBJECT_TAG: livecheck`); başka değer API'yi açılışta durdurur. Varsayılan compose bu adı geçirmez; üretimin konusu etiketsiz kalır.
  - **Nesne:** livecheck'in `ops`'u aynı kovaya `livecheck/backup.tar.age` adıyla yazar. Ad `docker-compose.livecheck.yml`'de sabittir (#124'teki desen); varsayılan compose `BACKUP_S3_OBJECT_KEY`'i hiç geçirmez, üretim her zaman `spendgate/backup.tar.age`'e yazar ve üretimin "current" sürümü livecheck'ten etkilenmez (inceleme Ö1). `ops` adı hâlâ okuduğu için kendi `docker-compose.override.yml`'niz ya da `docker compose run -e BACKUP_S3_OBJECT_KEY=…` üretimi başka nesneye yöneltebilir; üretimde bu ikisinde ad verilmez (#126). Livecheck nesnesi de kovanın 30 günlük compliance kilidine girer; kova alanı kullanır. Geri dönüşü `RESTORE_OFFSITE_BACKUPS=$(mktemp -d) bash scripts/restore-offsite.sh --identity <dosya> --key livecheck/backup.tar.age` ile sınanır. Livecheck'in `OFFSITE-SHA256SUMS`'ı kendi `backups` hacmindedir; makinedeki `backups/ops/OFFSITE-SHA256SUMS` üretimindir ve o satırı taşımaz, boş klasör verilmezse 2. adım "no line" ile durur. `--tls --ops` ile `ops` ancak `root.crt` dışa aktarıldıktan sonra kalkar. `--ops` olmadan livecheck `ALERT_CHANNEL=disabled` ve `BACKUP_OFFSITE=disabled` ile kalkar, `.env` okumaz.
- Yük: `read -rs LOAD_PASSWORD && export LOAD_PASSWORD`, sonra `npm run load:xml -- --origin <APP_ORIGIN> [--email <adres>] [--count 60] [--per-minute 25]` (varsayılan e-posta livecheck'in yer tutucu FINANCE hesabıdır). FINANCE bu koşuya özel departman, OPERATOR ve 2026-11 zarfını kurar; OPERATOR her seferinde yeni ETTN ve fatura numarasıyla e-Fatura XML'i yükleyip SUBMIT eder. `--tls` ile ayrıca `NODE_EXTRA_CA_CERTS=var/livecheck/root.crt` verilir. Şifre yalnız ortamdan okunur ve basılmaz. Dakikada 30 ve üstü istek atılmadan 2 koduyla reddedilir (#110).

## Kapıda açıklanamayan süre ya da zaman aşımı (AC23B.9, #138, ADR-0018 §1)

Tam kapıda (`npm run check`, pre-commit) bir test dosyası dakikalarca sürer ya da `Test timed out` / `Hook timed out` ile düşer ve tek başına koşunca yeşildir. Kod aramadan önce makinenin o pencerede uyuyup uyumadığına bakılır:

1. Koşunun başlangıç ve bitiş saati alınır (Bash/CI çıktısının zaman damgaları ya da commit çağrısının saati). `pmset` yerel saatle yazar.
2. `pmset -g log | grep -E "^<YYYY-MM-DD> <SS>:" | grep -E '^\S+ \S+ \S+ (Sleep|Wake|DarkWake) '` ile o saatin uyku ve uyanma olayları süzülür (ikinci süzgeç olay sütununa bakar; `PreventUserIdleSystemSleep` gibi assertion satırlarını eler). `Entering Sleep state due to 'Clamshell Sleep' … <n> secs` ve ardından gelen `DarkWake`/`Wake` aranır.
3. Uyku penceresi koşunun içindeyse neden budur: vitest süresi duvar saatiyle sayar; süreç uyanınca birikmiş süre o anda koşan testi ya da kancayı zaman aşımına düşürür ve dosyanın süresi uyku süresini içerir (#138: `budget.test.ts` 557999 ms, uyku 559 s).
4. Uyku yoksa başka neden aranır: aynı veritabanında eşzamanlı bir vitest (#128) ya da ağır bir arka plan işi.

Önlem: kapı koşarken kapak kapatılmaz. `caffeinate -i` kapak uykusunu önlemez. Otomatik tespit fikri: #148.

## e-Fatura imza kökleri (ADR-0016 §10, AC23.8)

Sabitlenmiş KamuSM kökleri ve alt kökleri `src/server/einvoice/signature/roots/` altındadır. Özetleri (dosya baytlarının SHA-256'sı) aynı klasördeki `ROOTS.sha256`'dadır; satır biçimi `shasum -a 256` çıktısıdır, yolsuz dosya adıyla. `npm run check` içindeki `scripts/check-trust-roots.mjs` üç durumda düşer: listede olmayan bir dosya, özeti tutmayan bir dosya ya da bu klasörde test kökü. API açılışta aynı listeyi denetler; tutmazsa açılmaz. Liste yalnız PR ile değişir.

KamuSM yeni bir kök ya da Mali Mühür/NES alt kökü yayımladığında:

1. Sertifika `https://sertifikalar.kamusm.gov.tr`'den bir `mktemp -d` klasörüne indirilir. `openssl x509 -in <dosya> -noout -subject -issuer -dates -fingerprint -sha256` ile konu, veren ve tarihler okunur. Alt kökün vereni listede bir kök olmalıdır.
2. Dosya `roots/`'a `cp` ile kopyalanır. `ROOTS.sha256`'ya `roots/` klasörü içinde alınan `shasum -a 256 <dosya>` satırı eklenir. Bayt kopyası dosya yazım kuralının kayıtlı istisnasıdır; PR gövdesinde kaynak adresi ve özetle anılır.
3. `npm run check` yeşil olmalıdır. PR birleşip imaj yeniden derlenince yeni kök geçerli olur.

Süresi dolan kök ya da alt kök listeden **çıkarılmaz**: doğrulama zamanı imza anıdır ve eski faturaların imzası o ana göre geçerlidir. Örneğin Mali Mühür ESHS S2 2026-12-07'de doldu. İptal listesi (CRL/OCSP) denetlenmez. KamuSM bir kökü ele geçirilmiş ilan ederse o dosya PR ile çıkarılır; o köke zincirlenen yeni belgeler UNTRUSTED olur, eski satırların kayıtlı durumu değişmez.

**Test kökü.** `tests/fixtures/einvoice/signing/test-root.pem` yalnız `SIGNATURE_TEST_ROOT_FILE` ile eklenir. Bu ad yalnız `docker-compose.smoke.yml` ve `docker-compose.livecheck.yml`'de sabittir. Dosyanın özeti `test-root.sha256` ile tutmazsa API açılmaz. Üretimde etkin olduğu `/healthz` `signature:"test-root"`, açılış logu `signature: test root enabled` ve `signature_test_root` uyarısıyla görünür; kapatma adımı yukarıdaki koşul tablosundadır.

## Test PKI'sini yenileme (ADR-0016 §9)

`tests/einvoice-test-pki.test.ts`, `tests/fixtures/einvoice/signing/` altındaki bir sertifikanın bitişine bir yıldan az kalınca `check`'i düşürür. Smoke, `load:xml` ve E2E "şimdi" ile imzaladığından süresi dolan bir test sertifikası bütün kapıyı birden kırmızıya çevirir; test bunu bir yıl önceden yakalar. Bugünkü bitiş: tümü 2046-01-01.

1. Scratchpad'de ya da `mktemp -d` ile açılan klasörde 13 sertifikanın hepsi yeniden üretilir. Konu, veren, `basicConstraints` ve `keyUsage` aynı kalır: yapı `tests/fixtures/einvoice/SOURCE.md` "İmza doğrulaması"nda, bugünkü değerler `openssl x509 -in <dosya> -noout -subject -issuer -ext basicConstraints,keyUsage` çıktısında. Geçerlilik en az 10 yıldır. İki yaprak anahtarı (`test-leaf-rsa.key`, `test-leaf-ec.key`) yeniden kullanılabilir; kök ve ara CA anahtarları üretimden sonra atılır, repoya girmez. Örnek, kök ve ondan bir yaprak:

   ```sh
   openssl req -x509 -newkey rsa:2048 -nodes -keyout root.key -out test-root.pem \
     -subj "/C=TR/O=SpendGate Test/CN=SpendGate Test Root - NOT FOR PRODUCTION" \
     -not_before 20460101000000Z -not_after 20660101000000Z \
     -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign"
   openssl req -new -key test-leaf-rsa.key -subj "/C=TR/CN=SpendGate Test Tedarikçi A.Ş./serialNumber=9000000001" -utf8 \
     | openssl x509 -req -CA test-root.pem -CAkey root.key -out test-leaf-rsa.pem \
       -not_before 20460101000000Z -not_after 20660101000000Z \
       -extfile <(printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,nonRepudiation\n')
   ```

2. Üretilen dosyaların özeti klasörde `shasum -a 256 *.pem *.key > SHA256SUMS` ile alınır. Dosyalar `signing/`'e `cp` ile kopyalanır ve `shasum -a 256 -c` ile denetlenir. Bu bayt kopyası, dosya yazım kuralının kayıtlı istisnasıdır (N-notu); PR gövdesinde anılır.
3. `src/server/einvoice/signature/test-root.sha256`, `shasum -a 256 tests/fixtures/einvoice/signing/test-root.pem` çıktısının özetiyle güncellenir (PEM dosyasının baytları). `src/server/einvoice/signature/test-certs.sha256` de yeniden yazılır: `signing/` altındaki her `.pem` için bir satır, `<sertifika DER SHA-256> <SubjectPublicKeyInfo DER SHA-256>  <dosya adı>`. `scripts/check-trust-roots.mjs` bu listeyi fixture'lardan yeniden hesaplar; eksik, fazla ya da farklı satır `check`'i düşürür. Liste, hiçbir test sertifikasının (hangi kodlamayla ya da aynı anahtarla yeniden düzenlenmiş olursa olsun) sabit kök klasörüne girmediğini hem `check`'te hem API açılışında denetlemek için kullanılır.
4. SOURCE.md'deki bitiş listesi (`- \`<dosya>\` bitiş <YYYY-MM-DD>`) yeni tarihlerle güncellenir. Ardından `npm run check` ve `npm run test:e2e` yeşil olmalıdır; smoke CI'da koşar.

## İmaj digest'i güncelleme

- **MinIO ve `mc` (CI smoke):** `docker buildx imagetools inspect cgr.dev/chainguard/minio:latest` ve `docker buildx imagetools inspect cgr.dev/chainguard/minio-client:latest` ile yeni digest alınır. `docker-compose.smoke.yml`'deki digest PR ile değiştirilir ve smoke yeşil olmalıdır. Eski digest çekilemez olursa CI smoke açıkça kırmızı olur.
- **Mailpit (`docker-compose.yml`, AC23B.12):** sürüm ve çok mimarili index digest'iyle sabittir. Yeni sürümün digest'i `docker buildx imagetools inspect axllent/mailpit:<sürüm>` çıktısındaki üst `Digest`'tir (MediaType `oci.image.index`). PR ile değiştirilir; `tests/tls-config.test.ts` her birleşik yapılandırmada aynı değeri arar. Üretimdeki kap merge sonrasında yenilenir.
- **`postgres` ve `node` (`Dockerfile`, `ops` aşaması):** digest değişince eksik kütüphane denetlenir:

  ```sh
  docker build --target ops -t spendgate-ops:probe .
  docker run --rm --entrypoint "" spendgate-ops:probe sh -c 'ldd /usr/local/bin/node | grep "not found"'
  ```

  Çıktı boş olmalıdır. Değilse eksik kütüphane aynı node digest'inden kopyalanır (bugünkü örnek: `libatomic.so.1`).

## Yerel ağdan HTTPS: `tls` profili (ADR-0014)

Vekil (Caddy) yalnız TLS sonlandırır; arayüzü yine API sunar. Yalnız vekilin 80 ve 443 portları ağa açılır; API, PostgreSQL ve Mailpit loopback'te kalır.

Kurulumun `.env`'ine (ana makine adı **küçük harf**; `APP_ORIGIN` birebir karşılaştırılır):

```sh
SPENDGATE_TLS_HOST=sunucu.local
SPENDGATE_APP_ORIGIN=https://sunucu.local
SPENDGATE_TRUST_PROXY=true
```

Üç satır birlikte yazılır: `SPENDGATE_TLS_HOST` doluyken `SPENDGATE_TRUST_PROXY=true` değilse API açılmaz (ADR-0019 §3). `tls` profili bırakılırsa `SPENDGATE_TLS_HOST` ve `SPENDGATE_TRUST_PROXY` boşaltılır, `SPENDGATE_APP_ORIGIN` geri alınır.

Sonra `docker compose --profile tls up -d`. Önce 80 ve 443'ün boş olduğu denetlenir (`nc -z 127.0.0.1 80`, `nc -z 127.0.0.1 443`; ikisi de 1 dönmeli).

Sertifika yerel sertifika makamındandır:

- Kök sertifika ikinci cihaza elle kurulur: `docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt ./root.crt`. iPhone'da profil kurulur, sonra Ayarlar → Genel → Hakkında → Sertifika Güven Ayarları'nda tam güven açılır.
- Kökün ve aranın **özel anahtarı** yalnız `caddy_data` hacmindedir. Kopyalanmaz, git'e ve düz yedeğe girmez; hiçbir servis bu hacmi bağlamaz.
- **`root.crt`:** `ops`'un saatlik sertifika denetimi (yedekten bağımsız) kökü `var/compose/tls/root.crt`'den okur (salt okunur) ve `.env`'de `CERT_CHECK_URL=https://sunucu.local` ister. Kurulumda ve kök her değiştiğinde: `docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt ./var/compose/tls/root.crt`. Dosya yoksa sonuç `FAIL`'dir ve `certificate` uyarısı gider. `CERT_CHECK_URL` boşsa denetim "yapılandırılmamış"tır, uyarı üretmez.
- **`caddy_data` kaybı:** Caddy yeni kök üretir. Kök yukarıdaki komutla yeniden dışa aktarılır, `var/compose/tls/root.crt`'ye ve bütün cihazlara yeniden kurulur. Eski kökle denetim `FAIL` verir; yeni kök yerleşince `ops` en geç bir saat içinde `OK` yazar.
- Ömürler: kök 3600 gün, ara 7 gün, yaprak 12 saat. Ara ve yaprak kendiliğinden yenilenir.

Denetim: `npm run cert:check -- --url https://sunucu.local --ca ./root.crt` (aynı makinede `--address 127.0.0.1` eklenebilir). Kökün kalan günü 30 ve altındaysa `WARN` (çıkış 1); zincir doğrulanmıyorsa `FAIL` (çıkış 2). Aynı denetimi `ops` saatte bir yapar; `WARN` ve `FAIL` `certificate` uyarısıdır ("Uyarılar ve dış nabız").

Sınırlar:

- `TRUST_PROXY=true` iken API `127.0.0.1`'den de yayınlıdır. Aynı makinedeki, vekile uğramayan bir istek `X-Forwarded-For`'u kendisi yazabilir. Ağdan gelen istek için bu yol yoktur.
- Docker çalışma zamanının port yönlendirmesi istemci adresini ağ geçidine çeviriyorsa, ağdaki bütün istemciler tek rate-limit sayacını paylaşır.

Canlı kontrol yığını: `npm run smoke -- --livecheck up --tls [--host <ad>] [--port N] [--mail-port N]`. FINANCE şifresi her kalkışta rastgele üretilir ve yalnız terminale basılır. `root.crt` `var/livecheck/`'e çıkarılır. `--livecheck logs --tls` API ve vekil loglarını basar. `--livecheck down` CA'yı da siler; ikinci cihazdaki profil kaldırılır.
