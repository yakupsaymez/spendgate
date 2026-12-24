# ADR 0023 — Ürünün Adı Savak Olur: Katmanlar, Sürümler ve Geri Dönüş

- Durum: Accepted
- Tarih: 2026-12-24
- Kabul: 2026-12-24, ürün sahibi (hazırlık PR'ı planı; eleştirmen notları dahil)

## Bağlam

Savak yalnız tasarım dilinin değil, ürünün adıdır. Eski ad arayüzde, e-postada, belgelerde, imajda, ortam
değişkenlerinde, veritabanında ve yedek nesnesinde geçer. Bunların riski aynı değildir: bir yazıyı değiştirmek
geri alınır, compose proje adını değiştirmek üretimi boş hacimle açar. Bu yüzden ad tek adımda değişmez.

ADR-0001..0021 burada açıkça değiştirilen dışında geçerlidir. Kısmen değişen: ADR-0015 §4 (§4 ile).

## Karar

1. **Ad dört katmanda, ayrı dilimlerde değişir.**

   | Katman | Ne değişir | Dilim |
   |---|---|---|
   | 1 | Arayüz | 25 |
   | 1 | Onay e-postası ve uyarı | 27 |
   | 2 | Belgeler | 44 |
   | 3 | İmaj, compose, `SPENDGATE_*` değişkenleri, betikler, testler, kilitli dosyalar | 45 |
   | 4 | Veritabanı, depo yolu, yedek nesnesi, e-posta `Message-ID` | 46 |

   Bir katman kendi diliminden önce değişmez. Belgeler 44'e kadar eski adı taşır; `docs/DESIGN.md` baştan
   yazıldığı için yeni adla gelir.
2. **Arayüzde ad 25'te her yerde birlikte değişir.** Eski üst çubuk da yeni adı yazar. Adın geçtiği yerler:
   sözlükteki uygulama adı, adı iki parçaya bölen logo bileşeni, ticari fatura uyarısı, "kendi adresinden açın"
   cümlesi ve sayfa başlığı. Uyarının iki satırlık yeni metni 27'dedir (AC16.4).
3. **Değişmeyenler.** `docs/archive/`, kabul edilmiş ADR'ler, `docs/discovery/`, `~/spendgate-arsiv` ve CI'daki
   beş iş adı (`check`, `adr-gate`, `smoke`, `product-sync`, `oddities`) eski hâliyle kalır.
4. **Eski yedekler eski adla kalır ve geri yüklenebilir.** 46'da yeni yedek nesnesi yeni adla yazılır; eski
   nesneler yeniden adlandırılmaz ve silinmez. Geri yükleme iki adı da bilir. O güne kadar üretimin nesne adı
   ADR-0015 §4'teki gibidir.
5. **Ortam değişkeninde geçiş süresi vardır.** 45'te eski ve yeni değişken adı birlikte kabul edilir; eski
   adlar 46'da kalkar.
6. **E-posta ve uyarı adı 27'de değişir.** Onay e-postasının konusu ve göndereni ile uyarı konusu Savak yazar.
   Canlı kontrol etiketi (`[livecheck]`) yerinde kalır.
7. **Sürümler ve mühürler.** Savak'ın ilk sürümü v4.0.0'dır.

   | Sürüm | Mühür | Geri dönüş |
   |---|---|---|
   | v4.0.0 | Dilim 42B | ADR-0021 §4; yolu `db:check` belirler |
   | v4.1 | 43'ün son adımı; 43 büyürse 43B | Yedekten (ADR-0021 §4b) |
   | v4.2 | 45'in son adımı; 45 büyürse 45B | Eski imajla (ADR-0021 §4a) |
   | v4.3 | 46'nın son adımı; 46 büyürse 46B | Yedekten |

   - Her mühürde üç şey yapılır: sürüm yazıları, bir önceki sürümden yükseltme ve geri dönüş provası, etiket.
   - 45 üretimin hacim, veritabanı ve yedek adlarını değiştirmez; v4.2'nin eski imajla dönebilmesi buna bağlıdır.
   - Üretim Savak'a v4.0.0 mührüyle geçer. Üretim yalnız ürün sahibinin açık komutuyla yükselir.
   - 43 uzun süre takılırsa ürün sahibine sorulur: 45 öne alınabilir, o zaman v4.1 numarası 45'in olur. Aynı
     mühürde 43 ile 45 birlikte bulunmaz. Sıra değişirse sürüm numarasını ürün sahibi verir.
8. **Acil düzeltme ayrı daldan çıkar.** Üretim v3.0.0'dayken düzeltme gerekirse `v3.0.0` etiketinden
   `hotfix/3.0.x` dalı açılır, düzeltme `v3.0.1` etiketiyle çıkar ve `main`'e de işlenir. Bu dala da PR ile
   girilir, çünkü CI kapıları PR'da koşar. **Yalnız metin:** `main-branch-lock` ruleset'i yalnız varsayılan dalı
   korur; bu dalda beş iş koşar ama yeşili beklemek zorunlu tutulmaz.
9. **v3.0.0'ın imajı ve yedeği arşivlenir.** v3.0.0 imajı ve v3.0.0 şemalı bir yedek, 25 birleşmeden
   `~/spendgate-arsiv` altına alınır. Komutları ürün sahibi çalıştırır; 23:30–01:00 arasında çalıştırılmaz (gece
   yedeği 00:00'dadır). v4.0.0'ın yükseltme ve geri dönüş provası bunları kullanır.
10. **Yalnız eski adı anan ADR maddeleri kendi diliminde `Durum:` satırı alır.** Kararları değişmez, andıkları
    ad değişir.

    | Dilim | ADR maddesi |
    |---|---|
    | 45 | ADR-0005 §11, ADR-0007 §8, ADR-0018 §3, ADR-0019 §3 |
    | 46 | ADR-0004 §6, ADR-0005 §2, ADR-0006 §3 ve §4, ADR-0007 §10, ADR-0013 §4 |

    ADR-0008 §12 ve ADR-0021 §5 geçmişte olanı kaydeder; satır almaz.

## Reddedilen alternatifler

- **Adı tek dilimde değiştirmek:** arayüz yazısı ile veritabanı adı aynı PR'a girer; biri geri alınınca öteki de
  geri alınır.
- **Eski değişken adlarını 45'te hemen kaldırmak:** eski imaj yeni adları tanımaz; v4.2'den eski imajla dönülemez.
- **Eski yedekleri yeniden adlandırmak:** kova nesne kilidi altındadır; eski sürümler kilitliyken değiştirilemez ve
  geri yükleme kaydı bozulur.
- **Üretime 38'de geçmek:** telefon düzeni ve temizlik bitmeden, mühürsüz bir sürümle yükselmek demektir.

## Sonuçlar

- 25 ile 46 arasında ürün iki adı birlikte taşır: ekranda Savak, komutlarda ve dosya adlarında eski ad. Bu
  beklenir.
- Uyarı konusuna bağlı posta kuralları 27'de kırılır; ürün sahibi önceden bilir.
- `main` ile üretim arasındaki fark v4.0.0'a kadar birikir. Bu sürede `main`'den üretime yükseltme yapılmaz; acil
  yol §8'dir.
- 46 kendi ADR'sini ister; geri dönüş yolunun gerekçesini o ADR yazar.
