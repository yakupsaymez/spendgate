# ADR 0015 — Zamanlanmış, Şifreli, Makine Dışı Yedek ve Uyarılar

- Durum: Proposed (taslak; Dilim 22 C3. Sayılar C5b, C6b ve C9 ölçümleriyle tamamlanır)
- Tarih: 2026-12-17
- Kabul: — (plan rev. 2 ve ekleri E1–E5 ürün sahibince onaylandı: `docs/discovery/slice-22.md`, "Ürün sahibi kararları")

## Bağlam

Yedek bugün elle alınıyor ve uygulamanın sessiz olmasını şart koşuyor (ADR-0007 §9). Dump ile manifest ayrı işlemlerde okunuyordu; dosya arşivi canlı depodan `tar` ile alınıp `find` sayımıyla karşılaştırılıyordu. Yük altında ölçüldü (2026-12-17, 10 koşu, koşu sırasında 820 yükleme): **10/10** koşu "file archive has N files, store has N+k" ile düştü. Yedek makinenin dışına çıkmıyor, şifreli değil ve zamanlanmamış. Arızadan haber veren bir kanal da yok: e-posta teslimi düşerse, sertifika biterse ya da yedek durursa kimse bilmez. Dilim 22 (AC22.1–AC22.9) bunları birlikte ele alır.

ADR-0001..0014 bu belgede açıkça değiştirilenler dışında aynen geçerlidir. ADR-0007 §9 (§1 ile), ADR-0013 §3 (§2 ve §8 ile) ve ADR-0014 §9 (§7 ile) kısmen değişir. `/healthz` sözleşmesi (ADR-0007 §5) yalnız sabit değerli alanlarla genişler (§6).

## Karar

1. **Tek anlık görüntüden yedek (K22.1, AC22.1).**
   - Sıra: ops kilidi (§2) → `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY` → `pg_export_snapshot()` → `pg_dump --snapshot=<id>` → aynı işlemde manifest → manifestin blob listesinden arşiv (`tar -T`) → COMMIT → kilit bırakılır. Uygulama yazmaya devam edebilir.
   - **ADR-0007 §9 değişikliği:** "Yedek, uygulama sessizken alınmalıdır" kuralı kalkar. `find` ile depo sayımı kalkar; denetim "arşiv kümesi = manifest kümesi eksi `incomplete`" olur ve arşiv geri listelenerek kanıtlanır. Anlık görüntüden sonra yüklenen dosyanın satırı dump'ta, anahtarı listede yoktur; arşive hiç girmez.
   - Kod: `src/db/backup-snapshot.ts` (`takeBackup`). `scripts/backup.sh` arayüzünü korur ve (a)–(c) adımlarını ona devreder; git bundle ve `gh` dışa aktarımı yalnız elle koşuda kalır.
   - Ölçüm (2026-12-17, aynı yük): yeni yol **0/10** düştü. 977 yükleme altında her koşu `pg_restore` + arşiv + manifest doğrulamasıyla 0 farkla geçti. Kapıdaki kanıt deterministiktir: `tests/backup-snapshot.test.ts` anlık görüntüden sonra bir belge, bir defter satırı ve bir dosya commit'ler; üçü de yedekte yoktur ve geri yükleme 0 farkla doğrulanır. `--snapshot` kaldırıldığında test 9 farkla düşer.
   - Çıkış kodları: 0 tam; 3 `INCOMPLETE` (ADR-0007 §9'daki gibi); 5 kilit zaman aşımı; diğerleri başarısız.
2. **Yedek ile `retention:clean` birbirini dışlar: bir danışma kilidi.**
   - Oturum düzeyinde `pg_try_advisory_lock(hashtextextended('spendgate:backup-clean', 0))`, koşu boyunca tek ayrılmış bağlantıda tutulur (`src/db/ops-lock.ts`).
   - `clean`, kuru ya da `--apply`, kilidi alamazsa hiçbir şey silmeden **4** koduyla çıkar.
   - Yedek, kilit doluyken `BACKUP_LOCK_WAIT_SEC` (varsayılan 600, 0–86400) boyunca 5 saniyede bir dener; süre dolarsa hiçbir şey yazmadan **5** koduyla çıkar. Koşu başarısızdır ve yükleme yapılmaz.
   - Yedeğin anlık görüntü işlemi kilidin kendi bağlantısında koşar: bağlantı düşerse kilit de işlem de gider ve koşu düşer.
   - Kilit bağlantısının ömür sınırı yoktur (`max_lifetime: null`; postgres.js varsayılanı bağlantıyı 30–60 dakikada yeniler). `takeBackup`'ta anlık görüntü işleminin ilk sorgusu `pg_backend_pid()`'i kilidi alan pid ile karşılaştırır. Kilit alındıktan sonra bağlantı koptuysa, `BEGIN`'den hemen önce kopmuş olsa bile, koşu anlık görüntü almadan düşer; kilitsiz yeni bağlantıda yedek alınmaz (inceleme 6, D-a).
   - postgres.js sessizce yeniden bağlanır ve yeni bağlantı kilidi tutmaz. Bu yüzden `clean` her silmeden önce kilidi alan `pg_backend_pid()` ile karşılaştırır; eşleşmezse durur.
   - **ADR-0013 §3 değişikliği:** "Temizlik yedek alınırken çalıştırılmaz" metin olmaktan çıkar, mekanizma olur.
3. **Zamanlayıcı: compose'da `ops` servisi.** Ayrıntılar C5'te yazılır: imaj, `isDue` (60 sn tur, telafi koşusu, saat sıçraması), adım sırası, `ops_state` dosyaları.
   - **İleri tarihli kayıt (inceleme D-b, B6):** `now`'dan 1 dakikadan fazla ileri tarihli son başarı ve son deneme `isDue`'da yok sayılır; koşu beklemeden yapılır. Eşik `health.json`'daki kuralla (§5, C8b) aynı sabittir (`FUTURE_TOLERANCE_MS`, `src/domain/backup-policy.ts`). Yalnız son başarıyı yok saymak yetmez: o koşunun denemesi de ileri tarihlidir ve saat yetişene kadar koşuyu durdurur.
   - **Yapılandırma hatasında yeniden başlatma döngüsü yoktur (E3):** `ops` eksik adları bir kez loglar, `ops_state/run.json`'a `config_error` yazar ve yedek almadan bekler. Çıkmaz; `restart: unless-stopped` döngüye girmez. İzleme `/healthz`'te `offsite:"invalid"` gösterir; bayat yedek koşulu (§5) sonunda uyarır.
4. **Şifreleme ve makine dışı depo (AC22.2–AC22.5, AC22.9).** C5 ve C5b'de yazılır. Kararlaşmış olanlar:
   - Araç: age (X25519). Uygulamada `age-encryption` 0.3.1 (tam sabit), çözme tatbikatında stok `age -d`. Sunucuda yalnız alıcı (genel anahtar) durur.
   - Depo: Backblaze B2, AB bölgesi, S3 uyumlu arayüz, `@aws-sdk/client-s3` 3.1192.0 (tam sabit). Tek nesne anahtarı ve sürümleme: en son başarılı yedek her zaman "current" sürümdür. Yalnız 0 koduyla biten ve doğrulanmış yedek yüklenir; `INCOMPLETE` yüklenmez.
   - Kilit: kovanın varsayılan saklaması, governance, 30 gün (K2, B15). PUT kilit başlığı göndermez. Yaşam döngüsünde yalnız `daysFromHidingToDeleting=30`.
   - Sunucu anahtarı: `listFiles` + `writeFiles`, tek kova. `deleteFiles`, `writeFileRetentions`, `writeBucketRetentions`, `bypassGovernance` yoktur.
   - **Sınır (K2):** sunucu anahtarı gizleyebilir ve üstüne yazabilir; önceki sürümler Lock süresince korunur. Bayat yedek uyarısı (26 saat) 30 günlük pencerenin çok içindedir. K22.2 deneylerinin sonucu C5b'de buraya yazılır.
   - **Nesne adı (inceleme 3, Ö1):** `ops` adı `BACKUP_S3_OBJECT_KEY`'den okur, boşsa üretimin adı `spendgate/backup.tar.age`. Varsayılan compose bu adı hiç geçirmez: üretimde ad her zaman varsayılandır ve `.env`'den değiştirilemez. Ad yalnız `docker-compose.livecheck.yml`'de sabittir (`ALERT_SUBJECT_TAG` ile aynı desen). Ad eğik çizgiyle ayrılmış parçalardır (harf, rakam, `.`, `_`, `-`; boş ya da `.` ile başlayan parça yok); geçersiz ad yapılandırma hatasıdır (§3). Geri dönüş tarafı adı `RESTORE_S3_OBJECT_KEY`'den okur (`restore-check`); `scripts/restore-offsite.sh --key <ad>` onu ayarlar, varsayılanı üretimin adıdır ve kabuktan miras alınmaz.
   - **Canlı kontrol öneki:** `npm run smoke -- --livecheck up --ops` aynı kovaya `livecheck/backup.tar.age` adıyla yazar. Ad `docker-compose.livecheck.yml`'de sabittir; `.env`'den hiçbir yığına geçmez, bu yüzden ne üretim livecheck nesnesine ne livecheck üretimin nesnesine yazar. Nabız da ayrıdır: `.env`'deki `LIVECHECK_HEARTBEAT_URL` yığına `HEARTBEAT_URL` adıyla geçer, üretimin `HEARTBEAT_URL`'i geçmez. Livecheck nesnesi de kovanın 30 günlük governance kilidine girer; kova alanı kullanır, üretim nesnesini etkilemez.
   - **Varsayılan yığınla çakışma (#106):** iki yığın imaj etiketi, hacim, ağ ve konteyner adı paylaşmaz (hepsi proje adını taşır); yalnız makine portlarında çakışır (API 3200; `--tls` ile Mailpit 8125 ve 80/443). Her `--livecheck up`, birleşik yapılandırmanın yayınlayacağı bir port doluysa hiçbir şey kaldırmadan durur. Koruma proje düzeyinde değildir: üretim açıkken canlı kontrol başka portla kalkabilir. **Sınırlar (inceleme D-c):** 80/443 değiştirilemez; doluysa mesaj port önermez, o portu kullananın kapatılmasını ister. Yoklama yalnız `127.0.0.1`'e bağlanır; yalnız LAN adresine ya da IPv6'ya bağlı dinleyici kaçar ve compose eskisi gibi bağlama hatasıyla düşer. Koruma kendi projesini ayırmaz: açık bir canlı kontrolü yeniden `up` etmek reddedilir, önce `down`.
   - Yerel özet: `backups/ops/OFFSITE-SHA256SUMS` (`shasum -c` uyumlu; K1: AC22.4'teki "yerel SHA256SUMS" budur). `scripts/restore-offsite.sh` varsayılan olarak burayı okur.
   - **İki tür yerel düz yedek (inceleme 2(a)):** `ops` yalnız `backups/ops/`'a yazar (varsayılan compose'da `./backups/ops:/app/backups`). Elle alınmış yedekler (`backups/<stamp>`) `ops`'un görüş alanında değildir ve hiçbir zaman budanmaz.
   - **Başarı ölçütü (inceleme 2(b), AC22.9):** her koşu, yedek dizini yazıldıysa yanına atomik olarak `<stamp>.result.json` (`{status: "ok"|"failed", offsite: "configured"|"disabled"}`) yazar. Yalnız `status:"ok"` kaydı olan kopya başarılıdır: tam, doğrulanmış ve dış yedek kapalı değilse yüklenmiş. Kaydı olmayan ya da okunamayan dizin başarısız sayılır ama sayıya girer.
   - **Budama kuralı:** son `BACKUP_LOCAL_KEEP` kopya ve en son başarılı yedek her zaman kalır. Budama her biten koşuda, yükleme düştüğünde de koşar; böylece yüklenmemiş kopyalar da `BACKUP_LOCAL_KEEP` ile sınırlanır. C5'teki "dış depo düşükken yerel kopyalar silinmez" kuralının yerini bu alır. Budanan kopyanın `<stamp>.result.json` ve `<stamp>.offsite.json` kayıtları dizinden önce silinir (inceleme 7).
   - **Bilinen sınır (inceleme D-b):** `selectLocalPrune` kopyaları damgaya göre sıralar. Saat ileriyken alınmış başarılı bir kopya, saat düzelince "en son başarılı" sayılmaya devam eder; `BACKUP_LOCAL_KEEP` küçükse (0–1) ya da en az o kadar ileri tarihli kopya varsa yeni başarılı kopyalar kendi koşularının sonunda budanabilir. Kural değiştirilmedi; RUNBOOK böyle bir kopyanın saat düzeltildikten sonra elle silinmesini yazar.
   - **Yarım kap (inceleme 7):** şifreli kap `backups/ops/.<stamp>.tar.age` yalnız yükleme süresince durur. Süreç bu arada öldüyse `ops` sonraki açılışında bu adı taşıyan bütün dosyaları siler; açılışta uçuşta koşu yoktur.
   - **Bilinen sınır (inceleme 8):** yüklemeden sonraki doğrulama (sürüm listesi, boyut) düşerse, PUT edilen nesne yine "current" kalır ve koşu `upload_failed` olur. Bu nesne yerelde doğrulanmış tam bir yedektir; geri dönüşte kullanılabilir. Yerel kaydı `failed` olduğu için en son başarılı yedek sayılmaz. O koşu yerelde `<stamp>.offsite.json` ve `OFFSITE-SHA256SUMS` satırı yazmaz; bu yüzden makine yerindeyken "current" sürümü indiren `restore-offsite.sh` 2. adımda "no line" ile durur. Çıkış: `--version-id` ile önceki sürüm seçilir ya da `RESTORE_OFFSITE_BACKUPS` boş bir klasöre verilip yalnız meta veri denetimine güvenilir (RUNBOOK).
   - **Özel anahtar (AC22.3, K4, E1):** USB'de durur; ikinci kopyası ve B2 geri yükleme anahtarı Apple Passwords'ta (iCloud Anahtar Zinciri) durur. Bu, sunucu olan Mac'in anahtar zincirine de eşitlenir. **Bilinen sınır:** AC22.3 taraması depo, `backups/`, `var/`, konteyner dosya sistemleri, ortam değişkenleri ve hacimleri kapsar; anahtar zincirini ve `/Volumes`'u kapsamaz. Şifreleme depo tarafını korur, makinenin ele geçirilmesini değil.
   - **Bilinen sınır (`secret-scan`):** makinedeki ağaç taranırken her derinlikte `node_modules` ve `.git` adlı dizinler atlanır; bunlar depo içeriği değildir ve paket test vektörleri yanlış alarm üretir. Sembolik bağlar izlenmez. Konteyner dosya sistemleri ve hacimler (`docker export`, salt okunur `tar`) bu atlama olmadan taranır. Kod: `scripts/secret-scan.mjs` (`npm run secret-scan`; çıkış 0 temiz, 1 bulgu, 2 tarama düştü).
5. **Uyarılar (AC22.6) ve dış nabız (AC22.7, AC22.8).** C6'da yazılır. Kararlaşmış eşikler:

   | Koşul | Değer | Değiştirilebilir mi |
   |---|---|---|
   | Bayat yedek | 26 saat | Evet: `BACKUP_MAX_AGE_HOURS` (1–720) |
   | Üst üste hatalı işçi turu | 3 | Evet: `MONITOR_WORKER_FAILED_TOURS` (1–100) |
   | Outbox | ADR-0011 §1 ölü mektup sayısı > 0 | Hayır |
   | Sertifika | kök ≤ 30 gün WARN; zincir geçersiz, süre dolmuş ya da CA eksik FAIL | Hayır (ADR-0014 §9) |

   - İzleme turu 5 dk (`MONITOR_INTERVAL_MS`); uyarı SMTP yoklaması 60 dk (`ALERT_SMTP_PROBE_MS`) ve hata halinde geri çekilmeli. Bastırma durumu yalnız gönderim başarılı olunca yazılır. Teslim ilkesi "en az bir kez"dir: gönderimden sonra `alerts.json` yazılamazsa sonraki tur aynı uyarıyı yeniden gönderir (inceleme D-e).
   - **İleri tarihli son başarı (inceleme D-b):** bayat yedek koşulunda 1 dakikadan fazla ileri tarihli son başarı yok sayılır; saat, hiç başarı yokmuş gibi izlemenin açılışından sayılır (§3 ile aynı sabit).
   - **Nabız yalnız aktif koşul yokken atılır (K3).** Bedeli: alarm kırmızıyken makine çökerse ayrı haber gelmez. Koşul gecikmeden kapatılır; her koşulun kapatma adımı RUNBOOK'tadır (E4). Ölü onay e-postası koşulu 72 saate kadar açık kalabilir.
   - Uyarı ayrı gönderici ayarıyla gider (`ALERT_SMTP_*`); onay e-postaları ayarı (`SMTP_*`) değişmez.
   - **Production açılışı (E3):** `ALERT_SMTP_HOST`, `ALERT_SMTP_FROM`, `ALERT_EMAIL_TO` ya da açık `ALERT_CHANNEL=disabled`. Production paketini açan her yer bunu alır: `scripts/restore-drill.sh` (`healthz_on`), `ops` içindeki `restore-check`, smoke, livecheck, varsayılan compose.
6. **`/healthz` yalnız sabit değerlerle genişler.** `heartbeat: configured|none`, `alerts: configured|disabled`, `offsite: configured|disabled|invalid|unknown`. URL, adres ya da anahtar yazılmaz; `HEARTBEAT_URL` gizli değerdir ve hiç loglanmaz.
7. **Sertifika denetimi production paketine girer** (ADR-0014 §9'a ek): `dist-server/cert-check.mjs`. `ops` onu yedekten bağımsız olarak her 60 sn'lik turunda, son denetimden 1 saat geçtiyse koşar (inceleme 5). Kayıt yoksa, okunamıyorsa ya da ileri tarihliyse (saat geri sıçradıysa, B6) hemen koşar. Saf karar `isCertCheckDue`'dadır (`src/domain/backup-policy.ts`), tur tarafı `src/db/ops-cert.ts`'tedir. Sonuç `ops_state/cert.json`'a yazılır ve izleme onu §5'teki koşula bağlar. Düzeltilen sertifikada koşul en geç bir saat ve bir izleme turu içinde kapanır. Yedek koşusu sertifikayı denetlemez. `/healthz`'e sertifika girmez (ADR-0014 §9 aynen).
   - **Bilinen sınır (inceleme 4):** `ops` sertifika için `FAIL` yazdıktan sonra izleme bunu bir sonraki turunda (en çok 5 dk) görene kadar, başarılı bir koşu ≤ 15 dk eski sağlıklı kayıtla (§5, C8b) bir kez nabız atabilir. Alarm en çok bir izleme turu gecikir.
8. **Saklama zamanlaması (ürün sahibi kararı, 2026-12-17).**
   - Zamanlanmış koşu yalnız `retention:mark --apply` çalıştırır. `clean` kuru koşar; sayıları yalnız JSON log satırına (`msg:"ops.retention"`) yazılır, e-posta gitmez. Silme elle kalır; RUNBOOK haftada bir, o günün yedeği yüklendikten sonra önerir. Otomatik silme #120'de park edildi.
   - Saklama adımı yalnız yedek **ve** yükleme başarılıysa koşar.
   - `mark` hatası yedeği düşürmez, loga yazılır ve AC22.6 anlamında arıza sayılmaz (AC'nin dört koşulu kapalı listedir).
   - **ADR-0013 §3 değişikliği:** "Production'da elle çalıştırılır" kuralı `mark` için kalkar; `clean --apply` elle kalır.
9. **SMTP aktarımı şifreli olmak zorundadır (PRODUCT S16).** C4'te yazılır: 465'te `secure`, loopback dışındaki diğer sunucularda `requireTLS: true`; `SMTP_ALLOW_PLAINTEXT=true` yalnız kimlik bilgisi yokken kabul edilir. İki gönderici de aynı kuraldan geçer.

## Reddedilenler

- **Uygulama sessizken yedek (ADR-0007 §9'un eski hali):** zamanlanmış koşu sessizliği garanti edemez; yük altında 10/10 düştü.
- **`find` sayımını yeniden denemek:** yarış kalkmaz, yalnız seyrekleşir.
- **Kilidi işlem düzeyinde (`pg_advisory_xact_lock`) almak:** `clean` her dosya için ayrı işlem açar; kilit koşu boyunca tutulmalıdır.
- **launchd ile makinede zamanlama:** `backup.sh` git ve gh ister, konteynerdeki depo ve veritabanı adlı hacimlerdedir; yedek GitHub'a bağlı kalırdı.
- **Yedeği B2'de günlük ayrı anahtarlara yazıp budamayı sunucuya vermek:** sunucu anahtarı silme yetkisi isterdi.

## Sonuçlar

- `npm run backup` arayüzü ve çıkış kodları (5 eklendi) aynı kalır; tatbikat (`npm run drill:restore`) değişmeden geçer.
- `retention:clean` bir yedek koşarken 4 koduyla reddeder; RUNBOOK bunu yazar.
- Yeni çıkış kodları 4 ve 5, yeni ortam değişkeni `BACKUP_LOCK_WAIT_SEC`.
