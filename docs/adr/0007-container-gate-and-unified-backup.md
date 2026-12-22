# ADR 0007 — Konteyner Paketleme, Açılış Kapısı ve Birleşik Yedek/Restore

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0008 §3)
- Durum: Kısmen değiştirildi (ADR-0013 §6)
- Durum: Kısmen değiştirildi (ADR-0014 §1)
- Durum: Kısmen değiştirildi (ADR-0015 §1)
- Durum: Kısmen değiştirildi (ADR-0019 §6)
- Tarih: 2026-12-08

## Bağlam

Dilim 12 (AC12.1–AC12.4) v2.0.0'ı mühürler. Bu dilime kadar durum şuydu:

- Uygulama yalnız dev modunda çalışıyordu. Production'da derlenmiş arayüzü (`dist/`) sunan bir şey yoktu, `/healthz` yoktu.
- ADR-0006 karar 1'deki açılış kapısı kodda yoktu.
- drizzle-orm 0.45.4 bir migration'ı yalnız `when > max(created_at)` olduğunda uygular ve hash'leri hiç karşılaştırmaz (`pg-core/dialect.js`). Bu yüzden iki durum sessizce atlanıyordu:
  - arada kalmış bir migration,
  - uygulandıktan sonra değiştirilmiş bir dosya.
- Gün 18 yedeği PDF/görsel deposunu kapsamıyordu.

ADR-0001..0006 aynen geçerlidir.

## Karar

1. **Açılış kapısı (AC12.4):**
   - Saf sınıflama `src/domain/migration-gate.ts`'te. Kabuk `src/db/migration-gate.ts`; journal'ı ve `.sql` dosyalarının hash'ini drizzle ile birebir okur (ham dosyanın sha256'sı).
   - Her journal girdisi `created_at = when` olan bir kayıtla eşleşmeli ve hash'i aynı olmalı. Durumlar:
     - `PENDING`: kayıt yok, `when` en yeni kayıttan büyük; `db:migrate` uygular.
     - `GAP`: kayıt yok, `when` en yeni kayıttan küçük veya eşit. `db:migrate` bunu **uygulamaz**; çözüm yeni bir migration.
     - `MODIFIED`: kayıt var ama hash farklı (ADR-0006 karar 4).
     - `UNKNOWN`: DB'de olup journal'da olmayan kayıt. DB bu sürümden ileride demektir. Eski bir imaja geri dönüşte yeni şemada sessizce çalışmamak için bu durumda da açılış durur.
   - Herhangi biri varsa süreç, adları journal'daki tag'lerden gelen bir mesajla `exit 1` yapar.
   - Boş DB (drizzle tablosu yok) çökmez; her migration eksik sayılır.
   - `npm run db:check` aynı kapıyı tek başına çalıştırır. E2E sunucusu migrate'ten sonra bunu ayrıca çağırır.
2. **İşçi:** SLA/outbox işçisi API süreci içinde kalır (ADR-0005). Bu yüzden kapı tek bir yerde çalışır: `src/server/index.ts`, `serve()` ve işçiden önce. İşçiyi ayrı sürece taşımak ayrı bir ADR gerektirir.
   - `WORKER_ENABLED=false` (varsayılan `true`) işçiyi kapatır. Restore tatbikatı bununla açılır; restore edilmiş veriden e-posta gitmez, süre aşımı çalışmaz.
3. **Production env:** `NODE_ENV=production` iken `SMTP_HOST` ve `APP_ORIGIN`'e ek olarak `DATABASE_URL` ve `FILE_STORAGE_DIR` zorunludur. Eksik değişkenlerin hepsi tek mesajda adıyla verilir; localhost varsayılanlarına sessizce düşülmez.
4. **Arayüz sunumu:**
   - Production'da API, `UI_DIST_DIR`'den (varsayılan `dist`) arayüzü kendisi sunar. API önekine girmeyen ve dosya gibi görünmeyen GET istekleri (`/`, `/approve/<token>`) `index.html` alır.
   - Eksik asset'ler, kodlanmış traversal denemeleri ve bilinmeyen API yolları 404 döner.
   - `UI_DIST_DIR=""` yalnız-API modudur.
   - API önekleri yan etkisiz `src/contracts/api-prefixes.ts`'te tutulur. Eşleşme yol parçası sınırındadır: `path === p || path.startsWith(p + "/")`. `vite.config.ts` dev proxy'sini aynı listeden üretir ve DB istemcisi yükleyen hiçbir modülü import etmez.
5. **`GET /healthz`:** Oturum gerektirmez. Kontroller `SELECT 1` ve depo kökünün okunabilir/yazılabilir bir dizin olmasıdır; her biri en fazla 2 sn sürer. Sonuç 200 `{status:"ok"}` ya da 503 `{status:"unavailable", db, storage}`.
6. **İmaj ve compose:**
   - Çok aşamalı `Dockerfile` (`node:26-slim`). Runtime'da yalnız `dist/`, `dist-server/` (`vite.server.config.ts` SSR paketi), `drizzle/` ve production bağımlılıkları bulunur; süreç `node` kullanıcısıyla çalışır.
   - `.dockerignore` `.env`, `var/`, `backups/` ve gizli değerleri dışarıda bırakır.
   - Derleme config'leri (`vite.config.ts`, `vite.server.config.ts`) `tests/` ve `e2e/` altından import edemez; bu klasörler build context'inde yoktur. Vitest ayarları `vitest.config.ts`'te durur. Kural `scripts/check-boundaries.mjs`'tedir.
   - Compose sırası `postgres:18` → `migrate` (tek seferlik) → `api` (tek replika, `init: true`) → `mailpit`.
   - `postgres:18` imajının `VOLUME`'u `/var/lib/postgresql`'dir (`PGDATA=/var/lib/postgresql/18/docker`); adlandırılmış hacim buraya bağlanır.
   - Bütün portlar yalnız loopback'e açılır ve dev ile E2E ile çakışmaz: HTTP `127.0.0.1:3200`, PG `127.0.0.1:5433`, Mailpit `127.0.0.1:8125`. `APP_ORIGIN` yayınlanan HTTP portundan üretilir.
   - Healthcheck `node` ile yazılır; slim imajda curl yoktur.
   - Dosya deposu `./var/compose/storage` bind mount'udur, böylece yedek makineden arşivlenebilir.
7. **LLM adaptörü (ADR-0002 §8):** Seçim yalnız `env.ts`'te yapılır.
   - Production'da `ANTHROPIC_API_KEY` ve `ANTHROPIC_MODEL` zorunludur; `LLM_ADAPTER=fake` reddedilir. Production'da `FakeLLMAdapter` hiçbir yoldan açılamaz.
   - Fake adaptör test'te (anahtar ve model boşken) ya da dev'de yalnız açık `LLM_ADAPTER=fake` seçimiyle çalışır.
   - Restore tatbikatının production paketi hiçbir şey çıkarmaz; ona kullanılmayan bir yer tutucu anahtar verilir.
8. **Production seed:** `dist-server/seed.mjs` (`src/db/seed-production.ts`) yalnız boş `users` tablosuna tek bir FINANCE hesabı açar. E-posta ve şifre `SPENDGATE_ADMIN_EMAIL` / `SPENDGATE_ADMIN_PASSWORD`'den gelir (en az 12 karakter). Kullanıcı varsa reddeder. Bilinen şifreli demo hesap production'da yoktur.
9. **Yedek (Gün 18 betiği genişletildi):** `scripts/backup.sh` şu sırayla çalışır:
   1. `pg_dump -Fc` (drizzle şeması dahil; compose için `PG_DUMP_CMD` ile imajın PostgreSQL 18 istemcisi)
   2. `manifest.json`: tek bir REPEATABLE READ anlık görüntüde, `sessions` hariç tablo başına satır sayısı, zarf başına `SUM(ledger_entries.amount_minor)`, her `file_storage_key` + `file_sha256`. Kaynak depodaki eksik ya da bozuk dosyalar aşağıdaki INCOMPLETE kuralıyla kaydedilir.
   3. `files.tar.gz` (`.tmp` hariç, dosya sayısı doğrulanır)
   4. `git bundle`
   5. gh dışa aktarımları
   6. `SHA256SUMS` (manifest dahil)
   - Yedek, uygulama sessizken alınmalıdır. Dump ile manifest arasındaki bir yazma tatbikatı geçirmez, düşürür.
   - Kaynak depoda kayıtlı bir dosya eksik ya da bozuksa yedek reddedilmez: `db.dump`, manifest ve arşiv yine yazılır. Bozuk anahtarlar `manifest.json` içindeki `incomplete` alanına ve `INCOMPLETE` dosyasına işlenir; bu dosya da `SHA256SUMS`'a dahildir. Betik 3 koduyla çıkar. Restore tatbikatı INCOMPLETE bir yedeği reddeder.
   - Şifreler komut satırından geçmez. Betikler şifreli URL'yi reddeder; şifreyi `PGPASSWORD`'dan, yoksa `.env`'deki `POSTGRES_PASSWORD`'dan alır (`scripts/pg-env.sh`). Seed şifresi compose `seed` servisine `.env`'den interpolasyonla gelir.
10. **Restore:** Hedef her zaman ayrıdır: `spendgate_restore_drill` + `var/storage/restore_drill` ya da fixture modunda `spendgate_*drill*_test`. `spendgate_dev` hiçbir koşulda hedef olamaz; betikteki isim korumaları bunu reddeder.
   - Adımlar:
     1. `shasum -c`
     2. `pg_restore --no-owner --no-acl`
     3. arşivin açılması
     4. hedefin manifest'e karşı doğrulanması (eksik blob, hash farkı, satır sayısı, defter toplamı)
     5. AC12.4 kapısı
     6. derlenmiş paketin `NODE_ENV=production` ve `WORKER_ENABLED=false` ile açılıp `/healthz` 200 vermesi
   - Canlı kaynakla karşılaştırma yalnız ek bir seçenektir (`--source-url`).
11. **Satır sonu:** `.gitattributes` `drizzle/**/*.sql` ve `drizzle/meta/*.json` için `eol=lf` zorlar. Hash ham bayttan hesaplanır; bir CRLF checkout kapıda tüm migration'ları `MODIFIED` gösterirdi.

## Reddedilenler

- **Açılışta otomatik migrate:** ADR-0006'da reddedildi.
- **Yalnız drizzle kuralını taklit etmek:** arada kalan ve değiştirilmiş migration'ları kaçırır.
- **`UNKNOWN` için yalnız uyarı:** eski kod yeni şemada sessizce çalışır.
- **Arayüz için ayrı statik sunucu ya da nginx:** tek süreç ve tek port, `APP_ORIGIN` ile Origin kontrolünü basit tutar.
- **Restore'u canlı kaynakla karşılaştırmak:** kaynak yedekten sonra değişmiş olabilir. Ölçüt, yedeğin kendi kaydettiği manifest'tir.
- **`spendgate_dev`'e restore:** hiçbir koşulda yapılmaz.
