# ADR 0026 — Dilim 26: Okuma Modelleri ve Canlı Kontrol Örnekleri

- Durum: Accepted
- Tarih: 2026-12-26

## Bağlam

Savak sayfaları (Dilim 27–33) bugünkü yanıtlarda olmayan alanlar ister ve ADR-0024 §4 açık işlerin Masa'da
kesilmemesini söyler. Dilim 26 ikisini sunucuya koyar; ekran değişmez. Keşif (`docs/discovery/slice-26.md`)
ADR-0024'ün söylemediği yerleri çıkardı: hangi durum kapanmış sayılır, "bu ay" nereden başlar, mükerrerde hangi
belge gösterilir, karar saati nerede durur, okunmuş PDF örneği üretime sızmadan nasıl oluşur.

ADR-0001..0025 geçerlidir. Bu ADR hiçbirini değiştirmez, ADR-0024 §4'ü ayrıntılandırır.

## Karar

1. **Her durum ya açıktır ya kapanmıştır.** POSTED, REJECTED, REVERSED ve DISCARDED kapanmıştır; öteki beşi
   açıktır. EXPIRED açıktır, çünkü yeniden sunulabilir. Sınıf tek tablodadır (`src/contracts/desk.ts`); sınıfı
   seçilmemiş yeni bir durum derlenmez. Kapanmış belgenin kapanış anı son adımın (karar, ters kayıt ya da elden
   çıkarma) anıdır; karar zamanı ve kararı veren rol, ters kayıttan sonra da ilk kararınkidir. Kaynağı yazılmamış
   değer boş döner, tahmin edilmez.
2. **Kapandı'nın penceresi ay ile haftanın erken olanından başlar.** Masa bütün açık belgeleri, pencerede
   kapananların tamamını ve en son yüklenen 200 kapanmış belgeyi listeler. Pencere, Europe/Istanbul'a göre bu ayın
   başı ile bu haftanın pazartesisinden hangisi erkense oradan başlar ve kapanış anına bakar. Daha eski kapanmış
   belge yalnız kimliğiyle açılır. `GET /documents`'ın 200 sınırı kalır.
3. **Mükerrerde kayıtlı belge, çakışılan anahtardan bulunur.** Anahtarı belgenin son QUARANTINED olayı söyler;
   "son", olayın `id` sırasıdır. Anahtarı tutan yaşayan belge, yoksa o anahtarı taşıyan ve kapıdan geçmiş son
   kapanmış belge gösterilir. Bu, çakışılan belgenin kendisi olmayabilir, çünkü olay sahibin kimliğini yazmaz. Anahtarı yazılmamış eski olayda yalnız D1 aranır. Belge bulunamazsa alan boştur; başka
   anahtara geçilmez.
4. **Onay yanıtı rolü, dönemi ve o ana kadarki zamanları taşır.** `GET` yanıtında onaycının rolü, bütçe dönemi,
   sunuluş ve kapıdan geçiş vardır. Karar zamanı yalnız approve/reject yanıtındadır ve rezervasyonun kapandığı anla
   aynı değerdir. Departman kimliği ve kullanıcı e-postası taşınmaz. SUBMITTED olayı alıcıların rollerini yazar,
   adres yazmaz; eski olaylara alan eklenmez. Masa, onaydaki belgede onaycı başına yeniden gönderim sayısını (ilk
   gönderim sayılmaz) ve onaycının linki olup olmadığını verir.
5. **Canlı kontrol örnekleri gerçek yollardan yazılır ve dört engelle üretimin dışında kalır.** `--samples` adımı,
   PDF'ten okunmuş sayılan değerleri `persistExtraction`'a doğrudan verir; doğrulama, mükerrer denetimi, dosya deposu
   ve bütçe kilitleri üretimdekilerdir, sahte adaptör yoktur. Engeller: (a) adım hiçbir imajda yoktur, makinede
   derlenip bağlanır; (b) servisi yalnız `docker-compose.livecheck.yml`'dedir; (c) compose projesi
   `spendgate-livecheck` değilse veritabanına bağlanmadan durur; (d) veritabanı boş canlı kontrol kurulumu değilse
   (tek hesap `finance@livecheck.local`, sıfır departman, sıfır belge) yazmadan durur. Üretim ile canlı kontrolün
   veritabanı aynı adı taşıdığı için ada bakılmaz.

## Reddedilen alternatifler

- **Canlı kontrolde `FakeLLMAdapter`'ı açmak:** üretim imajında sahte adaptöre giden bir yol açar (ADR-0007 §7,
  PRODUCT Q5).
- **Eski SUBMITTED olaylarında alıcıyı tahmin etmek ya da boş liste döndürmek:** olay geçmişi yalnız ekleme alır;
  boş liste "kimseye gitmedi" diye okunur.
- **Karar zamanını `GET` yanıtına da koymak:** karar verilmiş link 410 alır; alan orada hiç dolmaz.
- **Anahtar tutmayınca başka anahtarla aramak:** belgenin çakışmadığı bir belgeyi sebep gibi gösterir.

## Sonuçlar

- Masa yanıtı açık iş sayısıyla büyür. Süresi canlı kontrolde ölçülür (AC26.9).
- Pencere sorgusu `audit_events`'i olay türü ve tarihle tarar; bunu kapsayan indeks yoktur ve ayrı bir migration
  ister (#182).
- Savak'a geçmemiş Masa, 200'den çok belgede eskisinden uzun bir liste gösterir.
