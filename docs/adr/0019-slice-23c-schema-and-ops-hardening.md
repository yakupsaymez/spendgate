# ADR 0019 — Dilim 23C: Bozuk `run.json`, Yedek Kabı, TLS Vekil Güveni, XML Red Logu ve `TRUNCATE` Reddi

- Durum: Accepted
- Tarih: 2026-12-22

## Bağlam

ADR-0017 §1 Dilim 23C'yi (şema ve işletim) `v3.0.0` mühründen önceye koyar. Keşif (`docs/discovery/slice-23c.md`) şu açıkları ölçtü:

- **`run.json` (#132):** `ops` boş dosyayı "hiç koşmadı" sayıyor, geçersiz JSON'da turu düşürüyordu; yapılandırma hatası yolunda süreç çıkıyordu (ADR-0015 §3 E3'e aykırı). Okunamayan bir `lastAttemptAt` yedeği sessizce durduruyordu. İzleme bozuk dosyayı `unknown` sayıyordu; `stale_backup` hiç açılmayabilirdi.
- **Yedek kabı (#130):** iki geri dönüş yolu da kabı yalnız adlarıyla denetliyordu; doğru adı taşıyan bir bağ girdisi geçiyordu (ADR-0015 §4, bilinen sınır).
- **TLS vekili (#108):** `SPENDGATE_TLS_HOST` verilip `SPENDGATE_TRUST_PROXY` unutulursa bütün istemciler vekilin adresiyle tek rate-limit sayacını paylaşıyordu. API ana makine adını görmediği için bunu fark edemiyordu.
- **XML reddi (#73):** red sebebi ayrıştırıcıda vardı, yanıtta ve logda kayboluyordu. 5 MiB sınırını aşan XML ayrıştırıcıya hiç ulaşmıyordu.
- **`TRUNCATE` (#99):** yalnız-ekleme tetikleyicileri satır düzeyindeydi; `TRUNCATE` onları çalıştırmaz.

ADR-0001..0018 bu belgede açıkça değiştirilenler dışında aynen geçerlidir. Kısmen değişenler: ADR-0015 §3 ve §5 (§1 ile), ADR-0015 §4 (§2 ile), ADR-0014 §4 (§3 ile), ADR-0017 §6 (§5 ile) ve ADR-0007 §9 (§6 ile). ADR-0010 §2, §4 ve §5'in kabul ve red kuralları değişmez; §4 yalnız log ekler. ADR-0002 §5 ve ADR-0012 §1'in yalnız-ekleme kuralı değişmez; §6 onu `TRUNCATE`'e karşı da uygular.

## Karar

1. **Bozuk `run.json` hemen uyarır, `ops` onu kendisi onarır (AC23C.3, #132).**
   - **Tanım tektir** (`src/contracts/ops-run-state.ts`); `ops` ve izleme aynı tanımı kullanır. Bozuk içerik: geçersiz JSON, boş dosya, nesne olmayan değer (`null` dahil), bilinmeyen `status` ya da dolu olup tarihe çevrilemeyen `lastAttemptAt`, `lastSuccessAt`, `startedAt`, `corruptAt`; boş metin de bozuktur. Olmayan ya da `null` tarih, tanınmayan ek alan ve ileri tarihli geçerli tarih bozuk değildir. Dosyanın olmaması "hiç koşmadı"dır.
   - **`ops`:** `ops.state_corrupt` loglar (yalnız sabit `reason`; içerik yok), son başarıyı düşürür, kayda `corruptAt` yazar ve yedeği hemen alır. Koşular `corruptAt`'i taşır. Okuma hatasını (EACCES, EIO) da bozuk sayar; yoksa yedek ya durur ya sessizce sıfırlanır.
   - **İzleme:** bozuk içerikte `stale_backup` yaş sınırı beklenmeden açılır. Okuma hatası ise `unknown`'dur (ADR-0015 §5): API'nin kendi izin sorunu olabilir, kaydın bozukluğunu kanıtlamaz.
   - **2 saat kuralı:** koşul, bozukluktan sonra başarılı bir yedek alınmış **ve** `corruptAt`'ten beri 2 saat geçmiş olana kadar açık kalır. `running` kaydı onu ertelemez. İzleme turlarının arası en çok 1 saattir (`MONITOR_INTERVAL_MS`); `ops` dosyayı 60 saniyede onarsa da bu pencerede en az bir tur koşulu görür. Son başarı bozuklukta silindiği için "sonra" denetimi saat karşılaştırması yapmaz.
   - **Temizlik:** `ops` her turda önce 1 dakikadan fazla ileri tarihli `corruptAt`'i `now`'a çeker, sonra koşul kapandıysa alanı siler. Kaydın öbür alanları korunur.
   - **Nabız:** koşul açıkken izleme nabız atmaz. Kaydı `corruptAt` taşıyan koşu başarılı olsa da `ops` nabız atmaz; yoksa bozukluktan önceki sağlıklı `health.json` kesintiyi delerdi. Bedeli: nabız en az 2 saat kesilir ve Healthchecks DOWN verebilir.
   - **1 saatlik döngü sınırı:** süreç, bozukluk yüzünden başlattığı son koşunun zamanını bellekte tutar. 1 saat dolmadan yine bozuk okursa koşmaz, dosyaya yazmaz, yeniden loglamaz. Gerekçe: her koşu kovaya 30 gün silinemeyen bir sürüm yükler (ADR-0015 §4).
   - **Yazılamayan `run.json`:** kayıt koşudan önce yazıldığı için yedek ve yükleme başlamaz; süreç yaşar, tur `ops.tour` loglar.
   - **Yapılandırma hatası (ADR-0015 §3 E3):** kaydı okuma ve yazma da süreci düşürmez. Bozuk dosyada `config_error` ile birlikte `corruptAt` yazılır.
   - **Kabul edilen sınırlar (ürün sahibi, 2026-12-22):**
     - (1) `run.json` koşu sürerken bozulursa koşu sonundaki yazma onu bellekteki doğru kayıtla düzeltir. Arada izleme turu olmazsa uyarı gitmez. Veri kaybı yoktur.
     - (2) Yapılandırma hatası sürerken `ops` turu koşmaz, bu yüzden ileri tarihli `corruptAt` çekilmez. Hata düzelip `ops` yeniden başlayınca ilk tur düzeltir.
   - **Bilinen sınır:** API ya da uyarı SMTP'si 2 saatlik pencerenin tamamında kapalıysa ve yedek başarılıysa e-posta gitmez. Makine onarımdan sonraki 2 saatin tamamında uyursa ya da saat 2 saatten fazla ileri atlarsa ve yedek başarılıysa da e-posta gitmez; `ops.state_corrupt` logda kalır.
2. **Yedek kabında yalnız düz dosya girdisi kabul edilir (AC23C.5, #130).** `scripts/restore-offsite.sh` ve `decryptBackup` (`src/db/offsite.ts`), `tar -x`'ten önce iki denetim yapar: ad kümesi tam beş addır; `LC_ALL=C tar -tvf` tam beş satır verir ve her satır `-` ile başlar. Sembolik bağ, sabit bağ, dizin ve fazla girdi reddedilir; hedefte dosya kalmaz. ADR-0015 §4'teki "bilinen sınır (#130)" kapanır.
3. **TLS ana makine adı varken vekile güvenilmiyorsa API açılmaz (AC23C.6, #108).** Compose `SPENDGATE_TLS_HOST`'u `api`'ye de geçirir. Değer doluyken `TRUST_PROXY` `true` değilse `loadEnv` açılışı reddeder; mesaj `SPENDGATE_TLS_HOST` ile `SPENDGATE_TRUST_PROXY=true`'yu adıyla söyler. Bu, ADR-0014 §4'e bir mekanizma ekler; istemci IP'si kuralı (en sağdaki `X-Forwarded-For`) değişmez. TLS'siz kurulumda değer boştur ve denetim devreye girmez.
4. **Reddedilen e-Fatura XML'inin sebebi loglanır (AC23C.7, #73).** `warn` düzeyinde `einvoice.rejected` satırı yalnız `requestId`, `status` ve sabit bir sebep adı taşır.
   - 413 (`TOO_LARGE`) yükleme denetiminde (`src/server/upload-intake.ts`) verilir: 5 MiB'ı aşan XML adayı ayrıştırıcıya ulaşmaz.
   - 415 sebeplerini (`DOCTYPE`, `TOO_MANY_NODES`, `NOT_UBL_INVOICE` …) güvenli ayrıştırıcı verir.
   - Dosya adı, içerik ve ham XML değeri yazılmaz (ADR-0013 §8); satır üretilmez (ADR-0010 §5).
   - XML adayı olmayan dosyanın reddi bu satırı yazmaz. 10 MiB üstü dosya türü okunmadan reddedildiği için, XML olsa da sebebi loglanmaz.
   - AC23C.7'nin `docs/ROADMAP.md` metni buna göre yeniden yazılır (patch ürün sahibince uygulanır).
5. **Dokuz issue v3 sonrasına kalır.** ADR-0017 §6 listesine #148, #149, #150, #152, #153, #154, #155, #156 ve #158 eklenir. ADR-0018 §2 ile 40 olan liste 49 issue olur. Ürün sahibi kararıdır (2026-12-22).
6. **Yalnız-ekleme tabloları `TRUNCATE`'i de reddeder ve yedek bu tetikleyicileri ister (AC23C.1, #99).**
   - `0031` migration'ı `ledger_entries`, `audit_events` ve `admin_events` için `BEFORE TRUNCATE … FOR EACH STATEMENT` tetikleyicisi ekler. Tetikleyici boş tabloda ve üst tablodan gelen `CASCADE`'de de reddeder.
   - **ADR-0007 §9 değişikliği:** yedek, dökümün içindekiler listesinde bu üç tetikleyiciyi de arar (`REQUIRED_TOC`, `src/db/backup-snapshot.ts`). Biri yoksa `dump is missing` ile düşer. Adlar `<tablo>_no_truncate`'tir; `<tablo>_append_only` ile başlayan bir ad, eksik satır düzeyi tetikleyiciyi gizlerdi.
   - Yan etki: yeni kod, 0031 uygulanmamış veritabanının yedeğini reddeder. O yedek `pg_dump` ile ya da eski kodla alınır.
   - Test temizliği (`tests/db-guard.ts`) tek işlemde veritabanı adının `_test` ile bittiğini denetler, `SET LOCAL session_replication_role = replica` ile tetikleyicileri yalnız o işlemde atlar. Katalog değişmez; bu yol `src/` ve `drizzle/` içinde yoktur.

## Reddedilen alternatifler

- **Onarımda yedeği 2 saat bekletmek:** uyarı penceresi için yedeksiz süreyi uzatırdı. Bozuk olan yalnız durum kaydıdır, veritabanı değil; yedeği geciktirmenin yararı yoktur. Bekleyen yedek değil, uyarı koşuludur.
- **`health.json`'a bağlı işaret (izleme bozukluğu görünce `ops`'un `corruptAt`'i silmesi):** `ops`'un onarımını API'nin ayakta olmasına bağlardı ve iki süreç arasında yeni bir sözleşme açardı. Sabit süre bağ istemez.
- **Vekil güvenini TLS adından türetmek:** etkin compose profili enterpolasyonda görünmez, türetme ancak ana makine adından olur. Ölçüldü: `${TLSH:+true}` operatörün açık `false`'unu sessizce ezer ve `tls` profili kapalıyken de vekile güvenir; `${TP:-${TLSH:+true}}` açık `false`'ta deliği bırakır. Açılışta red hatayı görünür kılar.
- **Yalnız ayrıştırıcının reddini loglamak:** ayrıştırıcının `TOO_LARGE` sebebi yükleme yolundan ulaşılamaz; aynı sınır daha önce yükleme denetiminde uygulanır. 413 hiç loglanmazdı.
- **Testlerde tetikleyiciyi kalıcı kapatmak:** testler üretimden farklı bir şemada koşar ve reddi kanıtlayamazdı. Katalog değişikliği tablo kilidi ister. İşlemle sınırlı ayar ise hatada kendiliğinden geri döner.

## Sonuçlar

- `SPENDGATE_TLS_HOST` dolu olup `SPENDGATE_TRUST_PROXY=true` olmayan mevcut bir kurulum yükseltmeden sonra açılmaz. RUNBOOK yükseltme öncesi denetimi yazar.
- Yükseltme öncesi yedek yeni kodla alınamaz (§6); RUNBOOK'un yükseltme notundadır.
- Bozuk ve yazılamayan `run.json`'da `ops.state_corrupt` ve `ops.tour` her turda loglanır; giderme adımı RUNBOOK'tadır.
- Testler `session_replication_role` için superuser ister; yerel `spendgate_test` kullanıcısı ve CI'ın `postgres:18` kullanıcısı bunu karşılar.
- #73, #99, #108, #130 ve #132 bu dilimle kapanır. Aynı dilimin #92 (`approval_tokens(reservation_id)` indeksi) ve #125 (ileri tarihli `running` kaydı) düzeltmeleri yeni karar içermez.
