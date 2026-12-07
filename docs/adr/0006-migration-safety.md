# ADR 0006 — Migration Güvenliği: Açılış Kapısı ve Dev Kopya Provası

- Durum: Accepted
- Tarih: 2026-12-08

## Bağlam

Dilim 11 canlı kontrolünde `db:migrate` adımı atlandı ve `spendgate_dev` eksik şemayla kaldı. API ve işçi, hedef veritabanında uygulanmamış migration olup olmadığını denetlemeden açılıyor. Dilim 12 konteyner dağıtımında aynı boşluk fark edilmeden çalışan bir ortama taşınabilir. ADR-0004 değişmez; bu ADR, Dilim 12'ye eklenen AC12.4'ü ve canlı kontrol öncesi prova kuralını kayda geçirir.

## Karar

1. **Açılış kapısı (AC12.4):** API sunucusu ve işçi migration uygulamaz. Açılışta `drizzle/meta/_journal.json` ile `DATABASE_URL` hedef veritabanındaki `drizzle.__drizzle_migrations` kayıtlarını karşılaştırır; eksik migration varsa adlarını yazan bir hatayla süreç durur. Uygulama Dilim 12'dedir.
2. **Migration'ı açık bir adım uygular:** yerelde `npm run db:migrate`, konteynerde API'den önce çalışan ayrı bir adım (AC12.1). Böylece AC12.1 ile AC12.4 çelişmez.
3. **Dev kopya provası:** Şema değiştiren dilimde canlı kontrol listesinden önce ajan `pg_dump` ile `spendgate_dev_copy` oluşturur, migration'ı kopyada dener, `spendgate_dev`'e uygular, son migration kaydını raporlar ve kopyayı siler. `spendgate_dev` hiçbir koşulda DROP/RESET edilmez.
4. **Uygulanmış migration değişmez:** `spendgate_dev`'e uygulanmış bir migration commit edilmemiş olsa da değiştirilmez; düzeltme yeni migration ile yapılır. Drizzle uygulanmış dosyayı yeniden koşmaz, değişiklik dev şemasını sessizce kaydırır. Kopyadaki provada yeniden üretmek serbesttir.
5. **`/slice-merge` adım 7 aynen kalır:** merge sonrası yedek + `db:migrate`, provadan sonra idempotent olarak değişiklik yapmaz.

## Reddedilen alternatifler

- **Açılışta otomatik migrate:** Geri alınamaz DDL'yi her süreç açılışına bağlar; çok süreçli açılışta yarış doğurur ve eksik adımı görünmez kılar.
- **Yalnız uyarı loglamak:** AC12.4'ün "sessizce açılmaz" şartıyla çelişir; log gözden kaçar.
- **Doğrudan `spendgate_dev` üzerinde denemek:** Hatalı ama başarılı bir backfill dev verisini geri dönüşsüz değiştirir; kopya bunu önce gösterir.
- **`createdb -T spendgate_dev` şablon kopyası:** Kaynakta açık bağlantı varsa (çalışan dev sunucusu) başarısız olur; `pg_dump` bağlantıları kesmeden alınır.
