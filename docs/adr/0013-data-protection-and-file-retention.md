# ADR 0013 — Veri Koruma: Maskeleme, Log, Saklama ve Dosya Temizliği

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0014 §5)
- Durum: Kısmen değiştirildi (ADR-0015 §2, §8)
- Tarih: 2026-12-16
- Kabul: 2026-12-16, ürün sahibi (`docs/discovery/slice-20.md`, "Ürün sahibi kararları"; plan rev. 3 onayı, rev. 1 bulguları 1–13 ve rev. 2 bulguları 1–17 dahil)

## Bağlam

Tedarikçi gerçek kişiyse kimliği 11 haneli TCKN'dir ve şu ana kadar her listede, defterde, CSV'de ve onaycı ekranında tam görünüyordu. Üç log satırı ham hatayı basıyordu; PostgreSQL hatasının `detail`'i satırın değerlerini, SMTP reddi alıcı adresini taşıyabilir. Atılmış (`DISCARDED`) ve ayrıştırılamamış (`PARSE_FAILED`) belgelerin dosyası sonsuza kadar duruyordu. İçerik adresli depoda (ADR-0004, Dilim 9) yüklemesi sonradan reddedilen dosyalar da sahipsiz kalıyordu (#26). Bir dosyayı birden çok satır gösterebildiği için satır silmek dosya silmek demek değildir. Dilim 20 (AC20.1–AC20.8) bunları birlikte ele alır.

ADR-0001..0012 bu belgede açıkça değiştirilenler dışında aynen geçerlidir. ADR-0007 §9'daki yedek manifesti §6 ile kısmen değişir.

## Karar

1. **Yalnız ekleme alan tablolar süresiz tutulur.** `audit_events` (düzeltme öncesi/sonrası değerleri, `supplier_tax_id` dahil), `admin_events` (e-posta anlık görüntüleri), `outbox_messages` (alıcı, `last_error`) ve `ledger_entries` silinmez ve anonimleştirilmez (ADR-0002 §5, ADR-0012 §1). Bu tabloların saklama süresi ve anonimleştirme sorusu açıktır, `docs/DATA.md`'de "hukukçuya sorulacak" olarak durur (#99 parkta).
2. **TCKN sunucuda maskelenir.**
   - Saf `maskTaxId` 11 haneyi `123******45` yapar; 10 haneli VKN'ye dokunmaz.
   - Maskeli: Masa listesi, zarf kayıtları, defter sayfası, defter CSV'si, onaycı yanıtı (başlık ve e-Fatura düz metin önizlemesi aynı yanıttan çizilir) ve onaycıya giden düzeltme geçmişi.
   - Tam değer yalnız `GET /documents/:id`'dedir. Bu rota yalnız oturumla açılır: oturumsuz istek, onay token'ı taşısa da 401 alır.
   - Liste yanıtları ortak bir Zod şemasından geçer (`^(\d{10}|\d{3}\*{6}\d{2})$`); maskesiz TCKN bu şemayı geçemez.
   - **Sınır:** onaycı F4 ile ham dosyayı indirir ve dosyada TCKN tamdır. Bu bilinçli kabul edilir.
3. **Saklama ve temizlik iki ayrı komuttur, varsayılanı kuru koşudur.**
   - `npm run retention:mark [-- --apply]` ve `npm run retention:clean [-- --apply]`; production paketinde `node dist-server/file-retention.mjs <mark|clean> [--apply]`.
   - Kuru koşu hiçbir şey yazmaz ya da silmez; yalnız sayıları ve belge kimliklerini ya da depo anahtarlarını basar.
   - Komut `loadEnv`'i okumaz; yalnız `DATABASE_URL`, `FILE_STORAGE_DIR`, `DISCARDED_RETENTION_DAYS` (varsayılan 90) ve `FILE_CLEANUP_GRACE_HOURS` (varsayılan 24) okunur, ikisi de 0 ya da daha büyük tam sayıdır.
   - Production'da elle çalıştırılır (`docs/RUNBOOK.md`). İşçiye bağlanmaz; zamanlama Dilim 22'de ayrıca kararlaştırılır.
   - **Temizlik yedek alınırken çalıştırılmaz:** manifestten sonra silinen bir dosya, yedeğin dosya sayısı denetimini düşürür.
4. **Geliştirici verisinde yalnız kuru koşu.** `--apply`, veritabanının adı `spendgate_dev` ise ya da depo kökünün gerçek yolu (`realpath`, sembolik bağ ve `..` çözülmüş) `var/storage/spendgate_dev`'in gerçek yoluna eşitse reddedilir ve komut 2 koduyla çıkar. Veritabanına bağlanılmaz, depoya dokunulmaz. Restore betiğinin isim korumasıyla (ADR-0007 §10) aynı yaklaşımdır.
5. **Saklama işi yalnız işaretler.**
   - Uygun satır: `file_storage_key` dolu, `file_purged_at` boş, durumu `DISCARDED` ya da `QUARANTINED` + `PARSE_FAILED`.
   - Süre, satırı oraya getiren audit olayından başlar: `DISCARDED` için en son `DISCARDED` olayı, `PARSE_FAILED` için `QUARANTINED` olayı. `now − başlangıç ≥ gün` ise satır işaretlenir.
   - **Fail-safe:** başlangıç olayı olmayan satır hiçbir zaman işaretlenmez ve raporda "olaysız" diye ayrıca sayılır.
   - `--apply`'da her satır kendi transaction'ında `FOR UPDATE` ile yeniden okunur; `file_purged_at = now` yazılır ve aktörü NULL (SYSTEM) olan `FILE_PURGE_MARKED` audit olayı eklenir. Dosyaya dokunulmaz.
   - DB CHECK `documents_file_purge_allowed`: `file_purged_at` yalnız dosyası olan `DISCARDED` ya da `QUARANTINED`/`PARSE_FAILED` satırda dolu olabilir. Başka hiçbir durum (`UPLOADED`, `EXTRACTED`, `RESERVED`, `EXPIRED`, `POSTED`, `REJECTED`, `REVERSED`, öbür karantina sebepleri) işaretlenemez. Migration `0027`'dir ve tek adımlıdır (boş geçilebilir yeni sütun, yeni enum değeri, yeni CHECK).
6. **Temizlik işi yalnız siler, tek koruması dosya kilididir.**
   - Yalnız `ab/<sha256>` biçimindeki dosyalara bakılır; `.tmp/` ve biçim dışı her şey atlanır ve sayılır.
   - Bir dosya, `file_purged_at IS NULL` olan hiçbir satır onu göstermiyorsa ve `FILE_CLEANUP_GRACE_HOURS`'tan eskiyse silinir. Bekleme süresi yarışa karşı koruma değildir (var olan dosyaya `put` yazmaz, mtime'ı yenilemez); yalnız politikadır.
   - Kilit anahtarı ve kilidin alınması tek fonksiyondadır (`lockStoredFile`, `pg_advisory_xact_lock(hashtextextended('doc_sha:<sha>', 0))`). Temizlik her dosya için bu kilidi alır, referansı kilit altında denetler ve dosyayı kilit altında siler.
   - Yükleme dosyayı artık aynı kilidin altında yazar: dosya, satırı ekleyen transaction'da, kilitten ve canlı sahip denetiminden sonra yazılır ve kilit satırın COMMIT'ine kadar tutulur. `documents` satırı yazan beş yolun (LLM başarılı ya da karantina, LLM `PARSE_FAILED`, XML başarılı ya da karantina, XML `PARSE_FAILED`, XML desteklenmeyen içerik) hepsi aynı iki transaction'dan geçer. LLM çağrısı transaction dışında kalır.
   - **ADR-0007 §9 değişikliği:** yedek manifestinin dosya kümesi yalnız `file_purged_at IS NULL` satırların anahtarlarıdır. İşaretli satırın dosyası "beklenen eksik"tir; yedek `INCOMPLETE` olmaz, restore doğrulaması düşmez. İşaretsiz satırın dosyası eksikse ADR-0007 §9 aynen işler (`INCOMPLETE`, çıkış 3).
7. **İşaretli dosya önizlenmez.** `GET /documents/:id/file`, işaretli satır için dosya henüz silinmemiş olsa da `410 FILE_PURGED` döner. Belge ayrıntısındaki `file` nesnesi `purged: true` taşır. Arayüz dosyayı istemez ve gün sayısı vermeyen boş durumu gösterir ("Saklama süresi dolduğu için dosya kaldırıldı ya da kaldırılmak üzere. Aynı dosyayı yeniden yükleyebilirsiniz."). Aynı dosya F2/AC9.4 kuralıyla yeniden yüklenebilir. Restore sonrası da 410 döner.
8. **Loglarda kişisel veri ve gizli değer yoktur.** Hata log'a yalnız sınıf adı ve kısa bir `code` ile yazılır (`describeError`; `cause` zinciri de aynı biçimde). Mesaj ve `detail` hiçbir zaman yazılmaz. Mesajı bilinçli olarak güvenli kurulan hatalar (`SafeMessageError`, örneğin migration kapısının adlı raporu) olduğu gibi basılır. İstek logu yoktur. Bu kural `src/server/index.ts`, `src/server/worker.ts`, `src/server/document-store.ts`, saklama komutu ve uygulamanın hata işleyicisinde (`app.onError`; hiçbir rotanın yakalamadığı hata, yanıt 500 kalır) uygulanır. Hono'nun varsayılan işleyicisi hatayı tümüyle basar; Drizzle'ın hata mesajı sorgu parametrelerini taşır. Test, API'yi ayrı süreç olarak çalıştırır ve stdout/stderr'ini bütün akış boyunca tarar.

## Sonuçlar

- TCKN yalnız belge ayrıntısında ve ham dosyada tam görünür (AC20.1).
- Bilinen TCKN, e-posta ve ham token, yükleme → karantina → sunma → onay → ters kayıt akışında hiçbir log satırına düşmez (AC20.2).
- Atılmış belgenin dosyası, işaretlendikten sonra temizlik çalışınca gerçekten silinir; paylaşılan dosya silinmez (AC20.4–AC20.6).
- Yedek ve restore işaretli satırlarla uyumludur (AC20.7). Önizleme 410 ve açıklayıcı boş durum verir (AC20.8).
- Bilinen sınırlar: işler zamanlanmamıştır (Dilim 22); yalnız ekleme alan tablolar süresizdir (§1); onaycının indirdiği ham dosyada TCKN tamdır (§2).
