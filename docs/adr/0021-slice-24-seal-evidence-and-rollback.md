# ADR 0021 — Dilim 24: Mühür Tatbikatının Kanıt Sınırları, Geri Dönüşün İki Yolu ve Kalan Issue'lar

- Durum: Accepted
- Tarih: 2026-12-22

## Bağlam

Dilim 24 keşfi (`docs/discovery/slice-24.md`) ROADMAP metninin karşılamadığı dört olgu buldu:

- G24.1 yedeğindeki `RESERVED` belgenin token'ı 2026-12-11 02:49 +03'te doldu. AC24.2'nin "hâlâ onaylanabilir" ifadesi gerçek saatle sağlanamaz.
- `npm run check` ve `npm run test:e2e` testleri kendi veritabanını boşaltır; smoke kendi boş yığınını kurar. Üçü "yükseltilmiş ortamın" kendisinde koşamaz.
- RUNBOOK'ta makine ayarı, fiziksel cihaz, gerçek depo anahtarı ya da geçmiş bir olay isteyen komutlar vardır. Tatbikat bunları koşamaz.
- AC24.5 geri dönüşü tek yol sayar: yükseltme öncesi yedek. Üretim `cb167d7`'dedir (Dilim 23C, 32 migration) ve `v3.0.0`'a kadar yeni migration yoktur. O geçişte yedeğe dönmek gereksiz veri kaybı olurdu.

ADR-0001..0020 bu belgede açıkça değiştirilenler dışında aynen geçerlidir. Değişenler: ADR-0017 (§5 ve §6 ile), ADR-0020 §3 (§6 ile), `docs/ROADMAP.md`'deki AC24.2, AC24.3, AC24.5 ve AC24.6 metinleri (yamayı ürün sahibi uygular).

## Karar

1. **AC24.2 sabit saatle kanıtlanır.** Yedekten gelen veri elle değiştirilmez. Uygulama kodu, `createApp`'in `now` parametresiyle token'ın süresi dolmadan önceki bir ana sabitlenir ve `RESERVED` belgeyi eski linkiyle onaylar. Ayrı bir kopyada gerçek saatle aynı link `410` verir ve belge `EXPIRED` olur. Yedekteki `EXPIRED` belge yeniden sunulur. Bu, konteyner imajını değil kodu kanıtlar.
2. **AC24.3'ün kapıları ayrı kopyada koşar.** `check` ve `test:e2e`, yükseltilmiş veritabanının adı `_test` ile biten kopyasında ardışık koşar. Smoke kendi boş yığınında kalır.
3. **AC24.6 kayıtlı istisna kabul eder.** RUNBOOK'taki her komut tatbikatın, adı ve satırı verilen başka bir betiğin ya da bir istisnanındır.
   - İstisna gerekçe ve son gerçek koşunun git'teki kanıtını taşır; kanıt yoksa `KANIT YOK` yazılır.
   - Kurulum, yükseltme, geri dönüş ve restore bölümlerinde istisna yoktur. Dış yedekten geri dönüş yerel bir S3 hedefi, stok `age` ve o koşuda üretilen anahtarla koşar; yalnız gerçek B2 kovası ve gerçek özel anahtar istisnadır.
   - `pmset` teşhis tarifi istisnadır (#151): geçmiş bir uyku kaydını okur, tatbikat onu üretemez.
   - Veritabanına giden her komut hedefini adıyla verir. Hedefsiz `backup` ve `db:check` geliştirme veritabanına gider. Kapsama testi bunu ve haritada olmayan komutu `check`'te düşürür.
4. **Geri dönüşün iki yolu vardır; şema hiçbirinde geri alınmaz.** Yolu, eski commit'te koşan `db:check` belirler; bu, eski imajın açılış kapısıyla aynı denetimdir.
   - **(a) Kapı geçiyorsa:** yükseltme yeni migration uygulamamıştır. Eski commit ve eski imaj aynı veritabanında açılır. Yedek açılmaz, sonradan yazılan veri kalır.
   - **(b) `unknown in database` diyorsa:** yükseltme öncesi yedeğe dönülür. Yedek ayrı bir veritabanına ve klasöre açılır, manifeste karşı doğrulanır, sonra adlar değiştirilir (ADR-0007 §10 korunur). Yükseltilmiş veritabanı ve depo silinmez, ama yükseltmeden sonra yazılan veri çalışan sistemde yoktur.
   - Başka bir sonuçta geri dönüş başlamaz.
   - İki yol da tatbikatta koşar: (a) `cb167d7` → `v3.0.0` → `cb167d7`, (b) `v2.0.0` → `v3.0.0` → `v2.0.0`.
   - Çalışan commit `var/compose/commit.txt`'e yazılır. Depo klasörünün HEAD'i çalışan sürümü göstermez.
5. **#140 nedeni belirsiz olarak kapandı.** Olaydan sonra 2026-12-22 20:59 +03 anına kadar açıklanamayan yeni duruş yoktur. `spendgate-postgres-1`: created 2026-12-19T15:16:51Z, started 2026-12-21T10:01:03Z, restarts 0. Tekrarlarsa #140 yeniden açılır (ürün sahibi kararı).
6. **#159 ve #168 v3 sonrasına kalır.** ADR-0017 §6 listesine eklenirler; ADR-0020 §3 ile 55 olan liste 57 issue olur. ADR-0020 §3'ün "#159 Dilim 24'ten önce" ifadesi bu maddeyle değişir. Ürün sahibi kararıdır (2026-12-22).

## Reddedilen alternatifler

- **Token'ın `expires_at` değerini SQL ile uzatmak:** kanıtlanan veri artık yedekteki veri olmazdı.
- **Her geri dönüşte yedeğe dönmek:** yeni migration yokken sonradan yazılan veriyi nedensiz kaybettirir.
- **Yolu sürüm numarasından ya da `git diff`'ten seçmek:** yükseltme migration'dan önce düşmüş olabilir. Doğru cevap veritabanındadır.
- **Git worktree:** `npm ci`'nin `prepare` adımı gerçek deponun `core.hooksPath` ayarına yazar. Tatbikat klon kullanır.
- **v2 imajını üretim etiketiyle yükleyip etiketi geri almak:** etiket bir an yanlış imajı gösterirdi.

## Sonuçlar

- `npm run seal:drill` CI'da koşmaz; kaynak yedek ve imaj repo dışındadır. Korumaları, karşılaştırma mantığı ve RUNBOOK kapsama testi `check` içindedir.
- Yol (a) yalnız şemanın aynı kaldığını kanıtlar. Yeni kodun yazdığı veriyi eski kodun okuyabildiği her sürüm geçişinde ayrıca değerlendirilir; `cb167d7` → `v3.0.0` için tatbikat gösterir.
- Yol (a)'nın eski imajı tatbikatta `cb167d7`'den derlenir; üretimin çalışan imajı kullanılmaz.
- Dilim 24'ün canlı kontrolü livecheck yığınında değil tatbikat yığınında yapılır; gerekçesi discovery dosyasındadır.
- RUNBOOK blokları elle yapıştırılınca da ilk hatada durur; kapsama testi ve ayrı bir davranış testi bunu `check` içinde denetler.
- #151 bu dilimle kapanır.
