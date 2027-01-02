# Dilim 29 — Keşif, Ön Koşul Kanıtı ve Plan

Dal: `slice/29-masa-1-liste`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2027-01-02'de `c4b24c7` üzerinde, yalnız dosya okuyarak yapıldı; komut ve test koşulmadı. Satır numaraları bu commit içindir. AC metinleri `docs/ROADMAP.md` "Dilim 29" bölümündedir.

Bugün Masa sekmeli liste ve hep açık sağ bölmedir (`desk.tsx:209-247`). Bu dilim onu Sizde, Başkasında ve Kapandı bölümleri, gruplar ve yerinde açılan satırla değiştirir. Sunma, elden çıkarma ve onay linki satırın içine girer. Tasarım kaynağı depo dışındadır, veri sayılır; stilleri kopyalanmaz, token'larla yeniden yazılır.

## 1. Ön koşullar

- **G29.1** KARŞILANDI: eleştirmenin geçici kararıyla; ürün sahibi henüz onaylamadı: kural 27 uygulanır; bu aydan (ve bu haftadan) önce kapanan belge listede ve aramada yoktur, yalnız adresiyle ya da "Kayıtlı belgeyi aç" bağıyla açılır (ADR-0026 §2); aranıp bulunamaması ürün sahibine açık soru olarak kalır. Tasarımcının cevabı dosyalarda yok. `notlar.md` kural 27 ve `docs/DESIGN.md:210` yalnız "Bu aydan önce kapanan belge Masa'da yoktur, aramada da çıkmaz" der. A18 "Daha eskiler yalnız Bütçe defterinde" der, ama defterde ret ve elden çıkarma yoktur.
- **G29.2** KARŞILANDI: klasörde `notlar.md`, `satirlar-29.md`, 14 levha ve 7 stil dosyası var. Koşuyu açan program `SHA256SUMS` içindeki 23 dosyanın özetini doğruladı. Tuval sürümü `1798131838-10bd` = `docs/DESIGN.md:9`.
- **K29.1** KARŞILANDI: migration, şema, sunucu ve sözleşme değişikliği yok. Satır alanları Masa yanıtındadır (`src/contracts/desk.ts:142-178`), para birimi (`:158`), departmanın arşivi (`:162`), kayıtlı belge (`:172`) ve ulaşmayan e-postanın alıcısı (`:87-91`) dahil. Dönem kapanışı `GET /envelopes` ile her oturuma açıktır (`src/server/budget.ts:39`, `src/server/budget-store.ts:61-78`). Sebep, imza ayrıntısı, olaylar ve Masa yanıtında olmayan eski belge `GET /documents/:id`'den gelir (`src/server/document-read.ts:77-112`). PDF'te tedarikçi adı saklanmaz; başlık fatura no, yoksa dosya adıdır (Dilim 43).
- **K29.2** KARŞILANDI: eleştirmenin geçici kararıyla; ürün sahibi henüz onaylamadı: "Belgeyi aç" bugünkü `DocPane`'i (`pane.tsx`) tam ekran açar; adres `?doc=<id>&open=1`. Düzeltme (30, 33) ve Belge sayfası (32) gelene kadar çalışan yollar kaybolmaz.
- **K29.3** KARŞILANDI: eleştirmenin geçici kararıyla; ürün sahibi henüz onaylamadı: §5 tablosundaki "Öneri" sütunu (tasarımın sözleri; okunamayan e-Fatura'da düzeltilmiş e-Fatura isteme cümlesi). Karşılaştırma tablosu §5'tedir.
- **K29.4** KARŞILANDI: satır bütçesi ve ön bölme planı §6'dadır.

## 2. Bulgular

- **Eski kapanmış belgeler gelir.** Sunucu açık belgelere ve penceredeki (ayın ve haftanın erken başlayanı) kapanmışlara ek olarak en son yüklenen 200 kapanmış belgeyi gönderir (`src/server/desk-closing.ts:48-59`; PRODUCT I4). Palet gelen bütün satırları arar (`desk-palette.tsx:28`). Süzme istemcide, tek yardımcıyla yapılır.
- **Kimlikle açma eksik.** `desk.tsx:55,69` belgeyi yalnız gelen satırlarda bulur, `DocPane` satır ister (`pane.tsx:47`). "Aynı dosya" yanıtı canlı belgenin kimliğini döner (`src/contracts/errors.ts:52`), POSTED da canlıdır (`src/contracts/documents.ts:17`); o belge pencerenin ve son 200'ün dışında olabilir. ADR-0026 §2 ve `src/contracts/desk.ts:181-185` "yalnız kimliğiyle açılır" der. Bağın bugünkü sözü "Mevcut belgeyi aç"tır (`i18n/tr/documents.ts:10`), okunu bileşen yazar (`upload-form.tsx:153`); AC29.16 ve levha "Kayıtlı belgeyi aç" der.
- **Belge yanıtında departman yalnız `fields` içindedir** (`document-read.ts:35,109`). Alanı saklanmamış belgede departman bilinmez.
- **Mükerrerde kayıtlı belge boş olabilir** (ADR-0026 §3, `src/server/desk-registered.ts:49-50`).
- **Ulaşan e-postanın adresi her zaman kesin değildir.** `resendTargets.recipient` departmanın bugünkü adresidir, linkin gittiği adres değil (`src/server/desk-delivery.ts:97-99`). `deliveryFailures.recipient` linkin gerçekten gittiği adrestir (`:19`).
- **Arşiv işareti iki yerde düşer (#164):** düzeltme listesi (`pane.tsx:61`) ve Geçmiş (`screens/audit-trail.tsx:66`).
- **Ağ kesikken mutasyonlar sıraya girer.** `useSubmit`, `useDiscard` ve `useResend` (`queries/documents.ts:56-65, 85-90, 97-116, 122-145`) varsayılan "online" ayarındadır; `session.tsx:49-50` mutasyona ayar vermez. Kitaplık çevrimdışı isteği bekletir, ağ dönünce kendisi yollar (`query-core` `queryClient.ts:113-116`). Onaycı kararında aynı sorun kapatılmıştır (`queries/budget.ts:123-126`, testi `e2e/approver-decision.spec.ts:192-205`).
- **Sorgularda iki ayrı tuzak.** Varsayılan ayar çevrimdışı yenilemeyi bekletir, hata vermez. `networkMode: "always"` ise "bağlantı dönünce yenile"yi sessizce kapatır (`query-core` `queryClient.ts:1115-1117`). Masa ve belge sorgusuna ikisi birlikte verilir: `networkMode: "always"` ve `refetchOnReconnect: true`.
- **Liste veri varken kaybolur.** `desk.tsx:210-212` yenileme hata verince listeyi kaldırır.
- **Sunma hatası listeyi hemen yeniler** (`queries/documents.ts:114`). Yanıtsızlık cümlesi bu yenilemeyle kapanırsa operatör onu göremez. Cümleyi yalnız operatör kapatır (§4).
- **Arşivi ön denetim bilmez.** `precheck` arşive bakmaz (`src/domain/budget.ts:102`, `src/server/desk-store.ts:176-178`), `stopOf` da yalnız ona bakar (`desk-model.ts:129-135`). Sunulabilirlik iki yerde ayrı hesaplanır: `desk.tsx:114-115` (S tuşu `desk-keys.ts:73` ve palet `desk-palette.tsx:45`) ve `pane.tsx:89-90, 177`. Arşivli belgede ikisi de sunmayı açık bırakır; sunucu 409 verir.
- **Dövizli belge tam ekranda da ₺ yazar.** `Amount` hep `formatMinor` çağırır (`ui/marks.tsx:35-37`, `format/money.ts:42`). Yerleri: başlık (`pane.tsx:153-155`), kalemler ve toplamlar (`lines-table.tsx:100,181`), e-Fatura görüntüleyicisi (`einvoice-preview.tsx:101-115`), kapalı gelen kontrol tablosu (`gate-checks.tsx:78-80`) ve elden çıkarma penceresi (`confirm.tsx:15`, P6'ya kadar). Onaycı, sunulmuş ve düzeltilebilir belgeler hep TRY'dir (`schema-documents.ts:141-145`, `document-correct.ts:69`).
- **Süresi dolan belgenin son anı ve sunuluş anı Masa yanıtında yoktur.** `deadlines` yalnız açık ayırmaya bakar (`desk-store.ts:45-53`). "Onay süresi 16.12 09:40'ta doldu." cümlesinin anı belge yanıtındaki son `EXPIRED` olayından okunur (`src/server/sla-store.ts:83-85`).
- **Türkçede saatin eki değişir** ("09:40'ta", "15:15'te", "16:38'deki"). `countSuffix` (`i18n/tr/approval.ts:5`) yalnız "9'u" biçimini bilir.
- **Örnek dosyalar.** USD PDF `fatura-usd.pdf` (`src/server/llm/extractor.ts:89`); USD e-Fatura `parite-usd` varyantı (`tests/fixtures/einvoice/synthetic.ts:266`). `para-birimi-uyusmaz` (`:122`) uygun değildir: belgenin birimi TRY saklanır (`src/server/einvoice/map.ts:82-99`).
- **`desk-model.ts` silinemez.** `budget.tsx:15` `moveSelection` ve `settleSelection` alır; `desk-keys.ts:4` dönem yardımcıları alır. `i18n/tr/desk.ts:3` `TabKey` alır; sekmeyle birlikte sözlük de değişir. Yeni model ayrı dosyadadır.
- **`delivery.css` silinemez.** Yeniden gönderme penceresi (`.rs-*`) ve `DeliveryNotice` onu kullanır; içe aktarımı bugün `desk-bar.tsx:1`'dedir.
- **Koruma testleri kırılır.** `tests/savak-layer.test.ts:40-46` Savak stil dosyalarının tam listesini tutar; `50-66` her seçicide `.sv-` başlangıcı, `91-101` yalnız 768 ve 1200 eşiği ve ham px yokluğu ister. `tests/old-screens.test.ts:18-37` Masa'da `formatMoment`'i yasaklar, `formatInstant`'ı zorunlu kılar.
- **e2e etkisi.** Testlerin çoğu `e2e/support/ui.ts` yardımcılarından geçer. `e2e/savak.spec.ts:33-92` "Savak katmanı atılınca Masa aynı kalır" ve "atılan katman sayısı 3" der; ikisi de bozulur, dosya 350 satırdır, satır eklenmez. `palette.spec.ts` "3" tuşu ve sekmeyi, `i18n.spec.ts:20-42` eski şeridi, `auth.spec.ts:11-33` kimlik yazısı ve çıkış düğmesini bekler. `approval-resend.spec.ts:92-100, 115-117` `?dl` süzgecini ve `a.row`'u, kalanı üst bandı kullanır. `desk.spec.ts` ve `duplicates.spec.ts:21-23` eski satırı ve eski mükerrer notunu bekler.
- **Sekmeler ve `?tab`:** `desk-model.ts:5-18`, `desk-bar.tsx:58-73`, `desk.tsx:56-60`, `keys/keymap.ts:72`, `desk-palette.tsx:94-101`. `?dl=1` süzgeci (`desk-bar.tsx:89-101`) yerine "E-posta ulaşmadı" grubu gelir.
- **Tuşlar.** Satır `button` olursa `keymap.ts:43,74` içindeki `onControl` S, E, Enter ve ⌫ tuşlarını yutar; satır düğmesi dışarıda bırakılır.
- **Bugünkü teyit ve link.** Onay linki üst banttır (`link-band.tsx`), teyitler orta penceredir (`confirm.tsx`). Acil eşiği 6 saattir (`desk-model.ts:137`), yenisi 12. Satır tutarı hep ₺ yazar (`desk-list.tsx:113`). Arayüzde "onay bağlantısı" sözü yok (L151 bugün tutuyor, testle sabitlenir).
- **Bu dilimde düzelmeyen komşu hata:** yükleme ve düzeltme isteği de ağ kesikken sıraya girer (`queries/documents.ts:67-83`). Yüklemenin yanıtsız hâli 31'in (AC31.7), düzeltmeninki 30 ve 33'ündür; issue olarak açılır.

## 3. Ekran taslakları (ADR-0022 §11)

### 3.1 1200 px ve üstü: iki sütun
Levhalar: `Main`, `MasaAySecili`, `MasaKapandi`, `MasaDuzeltilemeyen`, `MasaDurumButcesiz`
```
+ Savak  <sayfalar>   Fatura dönemi: [Tüm dönemler v]   [Ara ⌘K]   [hesap v] +
| Sizde 10  Sunulacak 4 · <tutar>  [Belge yükle]  | Başkasında               |
| v E-posta ulaşmadı 1                            | > Onayda 3               |
|   Aydın Gıda  BT · FTR-12  4.200,00 ₺           |   Kaya Ltd  9 sa 05 dk   |  <- 12 saatten az
|                            17 sa 45 dk kaldı    |             kaldı        |
| > Süresi doldu 2                                |                          |
| > Karantina 2                                   | Kapandı [Bugün|Hafta|Ay] |
| > Düzeltilemeyenler 1                           | v Deftere işlendi 2      |
| > Kapıdan geçti 3                               |   Lodos A.Ş. bugün 15:42 |
| > Sunulamayanlar 1                              | v Reddedildi 1           |
|                                                 | Kayıtlar silinmez.       |
+------------------- 2 birim ---------------------+-------- 1 birim ---------+
```
İlk boş olmayan Sizde grubu açık gelir, ötekiler kapalı. Seçicinin sözleri "Bugün / Bu hafta / Bu ay"dır.

### 3.2 768–1199 px: tek sütun
Levha: `Masa1024`
```
+ Savak   Dönem [v]   [Ara]   [hesap v]  +
| Sizde 10              [Belge yükle]    |
| v E-posta ulaşmadı 1                   |
|   Aydın Gıda              4.200,00 ₺   |
|   BT · FTR-12       3 sa 10 dk kaldı   |  <- departman ve fatura no hep görünür
| > Süresi doldu 2 ...                   |
| Başkasında                             |
| > Onayda 3                             |
| Kapandı [Bugün|Bu hafta|Bu ay]         |
| v Deftere işlendi 2                    |
+----------------------------------------+  dokunulan her şey >= 40 px
```

### 3.3 Açılan satır: teyit, onay linki, ulaşmayan e-posta, mükerrer
Levhalar: `Main` (açılan satır, teyit), `MasaDiger` (onay linki, e-posta, imza, dosya), `MasaDuzeltilemeyen` (mükerrer), `MasaDurum6` (uzun ad ve tutar), `MasaDurum7` (İngilizce), `MasaDurum8` (klavye odağı)
```
| Aydın Gıda   BT · FTR-12      4.200,00 ₺                 |  krem zemin, solda 3px çizgi
|   Geçerse  [işlenen|bekleyen|bu belge|   ]  <x> kalır    |
|   [Onaya sun...]  [Elden çıkar...]           Belgeyi aç  |
|   --- teyit ---                                          |
|   Onaya sunulsun mu? Tutar ayrılır. Onay e-postası       |
|   departman onaycısına gider. Geri çekilemez.            |
|   [Onaya sun]  [Vazgeç]                                  |
|   --- yanıt gelmezse ---                                 |
|   * Sunucudan yanıt gelmedi; belge sunulmuş olabilir.    |
|     Listeyi yenileyin.                                   |
|   [Listeyi yenile]  [Vazgeç]                             |
|   --- sunulunca ---                                      |
|   Onaya sunuldu.                                         |
|   Asıl onaycı · <e-posta>                                |
|   [ <onay linki> ]                   [Linki kopyala]     |
|   Yalnız bir kez gösterilir; kopyalamadan kapatılamaz.   |
|   [Kapat]  (kopyalanana kadar kapalı)                    |
|   --- e-posta ulaşmadıysa ---                            |
|   * Asıl onaycıya ulaşmadı: alıcı adresi reddedildi.     |
|   * Yedek onaycıya ulaşmadı: zaman aşımı.                |
|   Asıl onaycı · <e-posta>                                |
|   Yedek onaycı · <e-posta>                  Belgeyi aç   |
|   --- kayıtlı belgesi reddedilmiş mükerrer ---           |
|   Mükerrer                                               |
|   Kayıtlı belge reddedildi.                              |
|   Bu belgeyi elden çıkarıp dosyayı yeniden yükleyin.     |
|   [Elden çıkar...]                          Belgeyi aç   |
```
Satırda yapılamayan iş (Düzelt, Karşılaştır, Yeniden gönder) için ilk öğe "Belgeyi aç"tır. [Elden çıkar...] yalnız elden çıkarılabilen belgede çizilir (`canDiscard`).

### 3.4 Bağlantı kesildi
Levha: `MasaDurum4`. Uyarı Sizde başlığının altında, listenin üstündedir; liste yerinde kalır.
```
| Sizde 10   Sunulacak 4 · <tutar>     [Belge yükle] (kapalı)     |
| * Bağlantı kesildi. Görünen, 16:38'deki durum.  [Yeniden dene]  |
| v Kapıdan geçti 3                                               |
|   Delta Bilişim   BT · DBS-458   64.200,00 ₺                    |
|   * Bağlantı yokken sunulamaz.                                  |
|   [Onaya sun...] (kapalı)  [Elden çıkar...] (kapalı)            |
```
Boş, yükleniyor ve alınamadı (`MasaDurum1`, `2`, `3`) aynı yerde tek satırdır (§4).

### 3.5 Tam ekran belge
Levhası yok (Belge sayfası Dilim 32'dir); bağ "Belgeyi aç" `Main` levhasındadır. K29.2.
```
+ bugünkü üst şerit (Frame) ------------------------------+
| < Masa                               belge 3/9   < >    |  <- satırlarda yoksa sayaç çizilmez
| <başlık>                                     <durum>    |
| bugünkü DocPane: alanlar, kontroller, bütçe, e-posta    |
| [Onaya sun] [Yeniden gönder...] [Elden çıkar]           |
+---------------------------------------------------------+
 kimlikle açılamayınca:  Bu belge Masa'da yok.          (404)
                         Belge alınamadı. [Yeniden dene] (bağlantı, 500)
```

## 4. Davranış kararları

**Gösterilen küme.** `desk-range.ts` içinde tek yardımcı: açık belgeler + kapanış günü (İstanbul) bu ayda ya da pazartesi başlayan bu haftada olan kapanmışlar. Liste, palet, dönem menüsü ve bütün sayılar bunu kullanır. Örnek: 2027-01-02'de, 31 Aralık'ta kapanan belge "Bu hafta"da vardır, "Bu ay"da yoktur. Kapanış anı yazılmamış belge (`closedAt` boş) hiçbir aralıkta yoktur, kimliğiyle açılır.

**Gruplar.** Sizde: E-posta ulaşmadı, Süresi doldu, Karantina, Düzeltilemeyenler, Kapıdan geçti, Sunulamayanlar. Başkasında: Onayda (son süresi en yakın üstte). Kapandı: Deftere işlendi, Ters kayıt, Reddedildi, Elden çıkarıldı (en yeni kapanış üstte). `UPLOADED` satırı saklanmaz (`document-store.ts:176`); gelirse düşürülmez, Sizde'nin son grubunda durur.
- **Karantina** (yalnız elle düzeltilebilen): PDF ve görselde hesap tutmayan; PDF ve görselde anahtarı VKN + fatura no olan ve kayıtlı belgesi canlı mükerrer; PDF ve görselde kayıtlı belgesi bulunamayan mükerrer (`canCorrect` izin verir).
- **Düzeltilemeyenler**: okunamayan (sebebi yazılmamış karantina dahil), imza, desteklenmeyen içerik; e-Fatura'da hesap tutmayan ve her mükerrer (kayıtlı belgesi bulunamayan dahil); aynı dosya; kayıtlı belgesi reddedilmiş, elden çıkarılmış ya da ters kayıtlı mükerrer.
- Her satır tam bir gruptadır, hiçbir satır düşmez.
- Grup içi sıra: E-posta ulaşmadı ve Onayda'da son süresi en yakın üstte; Kapandı'da en yeni kapanış üstte; Sizde'nin öteki gruplarında en yeni yüklenen üstte (bu grupların süresi yoktur; Masa yanıtının bugünkü sırası ve levhadaki gibi).
- Grup kutusunda 5 satır görünür ("9 belgenin 5'i görünüyor; kaydırın."); açılan satır kutudan çıkar ve bütün durur. Kapalı Onayda grubu 12 saatten az kalanları yine gösterir. Kapandı grupları yalnız "Bugün" aralığında açık gelir.

**Satırın sağındaki zaman.**

| Satır | Yazan |
|---|---|
| Onayda, E-posta ulaşmadı | kalan süre: "5 sa 12 dk kaldı" / "5 h 12 min left" (`expiresAt`) |
| Sizde'nin öteki grupları | yüklenme anı (`createdAt`), `formatMoment` |
| Kapandı, bugün kapanan | "bugün 15:42" / "today 15:42" (`closedAt`) |
| Kapandı, ötekiler | `closedAt`, `formatMoment` |

"Bugün" İstanbul günüdür. Süresi dolanda levha sunuluş anını yazar; Masa yanıtında yoktur, yüklenme anı yazar (sapma listesinde).

**Ulaşmayan onay e-postası (AC29.8).** Kapalı satırda levhanın sözü "Yeniden gönder"dir. Açılan satırda ulaşmayan her rol için bir kırmızı noktalı cümle (asıl önce), altında alıcı satırları durur: "Asıl onaycı · <adres>". Ulaşmayanın adresi `deliveryFailures.recipient`'tan, ulaşan öteki onaycınınki `resendTargets.recipient`'tan (yalnız linki varsa) gelir. Onayda satırında da aynı alıcı satırları vardır. Sunmadan sonra departmanın onaycı adresi değişmişse ulaşan onaycıda yeni adres yazar; eski adres Masa yanıtında yoktur (sapma listesinde). Ham SMTP metni yazılmaz.

| Sınıf | TR: "Asıl onaycıya ulaşmadı: …" / "Yedek onaycıya ulaşmadı: …" | EN: "Not delivered to the primary approver: …" / "… backup approver: …" |
|---|---|---|
| RECIPIENT_REJECTED | alıcı adresi reddedildi. | recipient address rejected. |
| TIMEOUT | zaman aşımı. | timed out. |
| CONNECTION | sunucuya bağlanılamadı. | could not reach the mail server. |
| AUTH | kimlik doğrulama reddedildi. | authentication refused. |
| OTHER | bilinmeyen hata. | unknown error. |

**Açık satırda yapılacak iş (tek kural; geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı).** Kapalı satır levhanın sözünü yazar. Satırın işi bu dilimde satırda yapılamıyorsa, açılan satırda düğmelerin yerinde ilk öğe "Belgeyi aç" bağıdır ve iş tam ekranda yapılır; yeni düğme ve açıklama cümlesi eklenmez, çalışmayan düğme çizilmez.
- "Düzelt" ve "Karşılaştır" (Karantina): "Belgeyi aç" → bugünkü düzeltme formu (30'a kadar).
- "Yeniden gönder" (E-posta ulaşmadı) ve Onayda: "Belgeyi aç" → "Yeniden gönder…" düğmesi (30'a kadar).
- "Yeniden yükle" (okunamayan PDF ve görsel): açılan satır "okunur bir kopya gerekir" der; kopya Sizde başlığındaki "Belge yükle" ya da U ile yüklenir, eski belge elden çıkarılana kadar listede kalır. Satırdaki düğme 31'dedir.
- "Tedarikçiden isteyin" ve "Elden çıkar": tek çıkış Elden çıkar'dır.

P2a–P5 arasında sunma ve elden çıkarma da aynı bağla tam ekrandan yapılır; P6 düğmelerini satıra getirir, "Belgeyi aç" kalır.

**Engeller.** Öncelik: departman arşivli > dönem kapalı > bütçe girilmemiş > bütçe yetmiyor. Kapıdan geçmiş belge dört engelde de Sunulamayanlar'dadır. Süresi dolmuş belge yalnız departman arşivliyse Sunulamayanlar'a gider; öteki üç engelde Süresi doldu'da kalır ve sunma kapalıdır. Sıradaki iş engelli süresi dolmuşu atlar. Sıra: E-posta ulaşmadı, Süresi doldu, Karantina, Düzeltilemeyenler, Kapıdan geçti; dönem süzgecine uyar ve döner.

**"Sunulabilir mi" tek yardımcıdan gelir.** `desk-groups.ts`:
- `blockOf(row)`: yukarıdaki dört engelden ilki ya da `null`. Grubu da bu belirler. Arşiv `row.departmentArchived`'dan, öteki üçü `precheck`'ten okunur.
- `submitStateOf(row, { stale, status })`: `none` (durumu ya da tutarı sunmaya uygun değil), `stopped` ve nedeni (dört engel ya da `OFFLINE`), `ready`. `stale`, listenin son yenilemesinin düştüğünü söyler; `OFFLINE` en düşük önceliktedir ve grubu değiştirmez. `status` tam ekranda belgenin taze durumudur.
- Kullananlar: satır, S tuşu, palet ve tam ekran. Başka yerde `canSubmit` ya da ön denetimle hesap yapılmaz; `stopOf` P4'te silinir. P6'da teyidi açan tek işlev de (`askSubmit`) aynı yardımcıya sorar; `ready` değilse hiçbir yol teyit başlatamaz.
- Tam ekranda sunma düğmesi ve engel cümlesi `pane.tsx:176-183`'ten `precheck.tsx` içindeki `SubmitPart`'a taşınır; `pane.tsx` kısalır. Dönem kapalıyken bugünkü kapalı düğme durur; arşivlide düğme çizilmez, "Sunulamaz: departman arşivli" yazar ve bütçe hesabı gösterilmez.

**Engel cümleleri (levhadan).** Kapalı satırda: "Departman arşivli" / "Dönem kapalı" / "Aralık bütçesi girilmedi" / "Bütçede <tutar> eksik". Açık satırda arşivli: "Finans departmanı geri alırsa sunulur; yoksa elden çıkarın." Bütçesi yetmeyen: "Bütçeyi Finans belirler; yer açılınca sunulur." Bütçesi girilmemiş (geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı): "Departmanın Aralık bütçesi girilmedi. Bütçeyi Finans girer; girilince sunulur." Levha departman adını ekle yazar ("…'nin"); ad serbest metindir, sabit ek yanlış olur, ad da satırda zaten yazılıdır. İngilizcesi levhadaki gibidir. Ay, belgenin ayıdır.

**Kimlikle açma (`?doc`; ADR-0026 §2).**
- Belge gösterilen kümedeyse satırı açılır; grubu açılır, gerekirse dönem ve aralık geçici genişler. `open=1` ise tam ekran açılır.
- Satırlarda var ama üç Kapandı aralığının dışındaysa doğrudan tam ekran açılır.
- **Satırlarda yoksa** (taze Masa yanıtından sonra) belge `GET /documents/:id` ile okunur ve tam ekran açılır. `DocPane`'in istediği satır, belge yanıtından ve departman listesinden tek yardımcıda kurulur: `row-of-document.ts`. Departman listesi arşivlileri de taşır (`src/server/documents.ts:65-76`). Vergi no maskelenir (`domain/tax-id.ts`), dönem `periodOf` ile fatura tarihinden gelir; yanıtta olmayan alanlar boştur (kapanış, kontrol, kayıtlı belge, ön denetim, alıcılar). Alanı saklanmamış belgede departman bilinmez, "—" yazar. Sunucu değişmez. Sayaç ve ‹ › çizilmez; "← Masa" listeye döner.
- Okunan belge açık durumdaysa (liste eskimiş) Masa bir kez yenilenir; satırı gelene kadar belge salt okunur, eylem düğmesi çizilmez.
- Belge bulunamazsa (404) "Bu belge Masa'da yok." / "This document is not on the Desk." yazar. Adresteki kimliğin biçimi bozuksa istek gitmez, aynı cümle yazar. 404 yeniden denenmez.
- Bağlantı hatasında ve 500'de "Belge alınamadı." / "The document could not be loaded." ve "Yeniden dene" çıkar.

**Tam ekran.** Eski Frame ve `.app[data-detail]`, `.split` dışında; `screens.css` değişmez. "Onaya sun" ve "Elden çıkar" (P6'dan sonra) tam ekranı kapatır, satırı açar, yerinde teyidi başlatır; tek teyit uygulaması kalır. "Yeniden gönder…" tam ekrandaki bugünkü penceredir; başarınca tam ekran kapanır, link satırda gösterilir (P6'ya kadar bugünkü bantta). Eski belge 32'ye kadar `formatInstant` kullanır. Belge verisi varken yenilemesi düşerse belge ekranda kalır. Düzeltme listesi ve Geçmiş de departmanı "(arşivli)" ile yazar (#164).

**Para birimi (AC29.14).** Tutar tek yardımcıdan geçer: `format/money.ts` içinde `formatAmount(minor, currency, lang)`. Birim TRY ya da boşsa bugünkü `formatMinor` sonucunu verir; değilse TR "1.250,00 USD", EN "1,250.00 USD". `Amount` isteğe bağlı `currency` alır, verilmezse çıktısı bugünküyle aynıdır; TL belge ve onaycı ekranları değişmez. Satırda `row.currency`, tam ekranda `doc.currency` verilir: başlık tutarı, kalemler, toplamlar, kontrol tablosu, e-Fatura görüntüleyicisi, elden çıkarma penceresi. Birim belgenin saklanan birimidir; yalnız bir satırı yabancı olan e-Fatura'da sebep yazar, tutar belgenin biriminde kalır. Dövizli belgenin bulunduğu grupta (Düzeltilemeyenler ve Elden çıkarıldı) toplam yazılmaz; "Sunulacak" toplamına dövizli belge giremez.

**Saatler (DESIGN §11.1).** Yeni Savak parçalarında anlar `formatMoment` ile yazılır (`format/time.ts:42`): TR bu yıl kısa (`17.12 11:02`), EN yıllı (`2026-12-17 11:02`). Aynı İstanbul gününü `sameDayClock(instant, now)` söyler: aynı günse "15:42", değilse `null`. Kapandı satırı ve bağlantı cümlesi onu kullanır.
- Saatin Türkçe eki tek yardımcıdadır: `clockSuffix` (`i18n/tr/suffix.ts`). Okunan son sayıya bakar: dakika 0 değilse dakika, 0 ise saat. Örnek: 16:38'de, 09:40'ta, 16:30'da, 15:15'te, 16:03'te, 17:00'de, 00:00'da.
- "Onay süresi 16.12 09:40'ta doldu.": an, belge yanıtındaki son `EXPIRED` olayının anıdır (geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı). Sistem dolmayı sonradan fark ettiyse son karar anından biraz geç olabilir. Kayıt yoksa cümle saatsizdir: "Onay süresi doldu."

**Hâller ve parçaları.**
- Boş (`MasaDurum1`, P2b): "Sizde bekleyen belge yok. Yeni belge yükleyin."; "Onayda belge yok."; "Bugün kapanan belge yok.", "Bu hafta kapanan belge yok.", "Bu ay kapanan belge yok.".
- Yükleniyor (`MasaDurum2`, P2b): "Belgeler yükleniyor…".
- Alınamadı, veri hiç yok (`MasaDurum3`, P2b): "Belgeler alınamadı." ve "Yeniden dene". Kimlikle açılan belgede P2a.
- Bağlantı kesildi, veri var ve yenileme düştü (`MasaDurum4`, P2b): aşağıdaki başlık.
- Yanıt gelmedi (P6): aşağıdaki başlık.

**Bağlantı kesildi (`MasaDurum4.dc.html:25`, `532-533`).**
- Söz levhadan birebirdir. TR: "Bağlantı kesildi. Görünen, 16:38'deki durum." EN: "Connection lost. Showing the state at 16:38." Düğme "Yeniden dene" / "Try again"dır, mürekkeptir. "Listeyi yenile" burada yazmaz; yalnız sunma ve elden çıkarmanın yanıtsız hâlindedir.
- Saat son başarılı Masa yanıtının anıdır (`dataUpdatedAt`), İstanbul saatiyle yazılır. Düşen yenileme onu değiştirmez. Yanıt başka bir gündense tarih de yazar: "Görünen, 01.01 16:38'deki durum." / "Showing the state at 2027-01-01 16:38." (levhada çizilmemiş ek).
- Eski liste kalır, satırlar açılıp okunur. Satırdaki, tam ekrandaki, S, ⌫ ve paletteki sunma ve elden çıkarma kapanır; "Belge yükle", U ve paletteki karşılığı da kapanır (levha `yukK`). Nedenler: "Bağlantı yokken sunulamaz." / "Bağlantı yokken elden çıkarılamaz.". Uyarı tam ekranın üstünde de durur.
- Masa ve belge sorgusu `networkMode: "always"` ve `refetchOnReconnect: true` alır: kesinti hemen hata olur, bağlantı dönünce liste kendiliğinden yenilenir ve uyarı kalkar. `GET /envelopes` sorgusu değişmez, Bütçe de onu kullanır.
- Yenileme hangi nedenle düşerse düşsün (500 dahil) aynı hâl görünür; levhada ikinci bir hâl yoktur (sapma listesine girer).

**Üst şerit ve dönem.** P2b'de `desk-bar.tsx` silinirken `period-picker.tsx`'in temel hâli ("Tüm dönemler" ve aylar) yeni şeritle birlikte gelir; fareyle dönem seçme hiç kaybolmaz. Kapalı ay bilgisi, tarihsiz iş satırı ve Shift+D'nin yeni sırası P3'te eklenir. "Sıradaki iş" düğmesi levhada yoktur; N ve palet kalır.

**Yükleme formu.** Sizde başlığındaki "Belge yükle" düğmesi, bugünkü `UploadForm`, U tuşu, Esc ve dışarı basınca kapanma `desk-upload.tsx`'e geçer. Form 31'e kadar bugünkü açılır kutudur. "Aynı dosya" bağının sözü "Kayıtlı belgeyi aç" / "Open the recorded document" olur, `upload-form.tsx:153`'teki ok kalkar; basınca form kapanır ve belge "Kimlikle açma" kuralıyla açılır.

**Onay linki ve kilit.** Durum `desk.tsx`'te belge kimliğiyle durur: `{docId, linkler, kopyalananlar}`. Satır Sizde'den kapalı Onayda grubuna geçince, liste yenilenince ya da yenileme düşünce link ve açık satır kalır. Her link kopyalanmadan şunlar çalışmaz: satırı kapatmak, başka satır ya da grup açıp kapamak, dönem ve aralık, palet ve "Ara", "Çıkış yap", "Belgeyi aç", yeni yükleme, Sun, Elden çıkar, adres değişimi. Yedekli sunmada iki link de kopyalanınca açılır. Her link rolü ve adresiyle yazılır. Dil serbesttir. Odak "Linki kopyala"ya gider. Pano kapalıysa elle kopyalama da açar.

**Hiçbir istek sıraya girmez.** `useSubmit`, `useDiscard` ve `useResend` `networkMode: "always"` alır. Ağ yokken istek bekletilmez, hemen düşer; bağlantı dönünce kendiliğinden gitmez. Yeniden gönderme penceresi 30'a kadar bugünkü hata cümlesini yazar.

**Yanıt gelmezse** (`NETWORK` ya da `UNEXPECTED`; onaycının `isUnanswered` işlevi `api-error.ts`'e taşınır ve ortak kullanılır). Ana düğme "Listeyi yenile", öteki "Vazgeç"; ikisi de açıktır. Başka hatada (409 gibi) teyit açık kalır ve sözlükteki hata cümlesi yazar.
- Cümle belge kimliğiyle `desk.tsx`'te durur. Onu yalnız operatör kapatır: "Listeyi yenile" ya da "Vazgeç". Kendiliğinden gelen yenileme listeyi tazeler, cümleyi kapatmaz; belge başka gruba geçtiyse satırı orada açık durur.
- "Listeyi yenile" hem Masa'yı hem belgeyi yeniler. Yenileme de düşerse cümle ve düğmeler kalır, üstte "Bağlantı kesildi" görünür. "Bağlantı kesildi" hâli açık teyidi kapatmaz.
- Sunma: "Sunucudan yanıt gelmedi; belge sunulmuş olabilir. Listeyi yenileyin." Yenileme sonunda belge onaydaysa link gösterilmez: "Belge sunuldu; onay linki bir daha gösterilmez. Gerekirse "Yeniden gönder…" yenisini üretir." Değilse teyit kapanır, belge yerinde kalır, yeniden denenebilir.
- Elden çıkarma (kendi cümlesi; geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı): "Sunucudan yanıt gelmedi; belge elden çıkarılmış olabilir. Listeyi yenileyin." / "No answer from the server; the document may have been discarded. Refresh the list." Levhanın ortak dalı (`Main.dc.html:414`) burada "belge sunulmuş olabilir" yazar; yanlıştır, alınmaz (sapma listesine girer). Yenileme sonunda belge elden çıkarılmışsa "Elden çıkarıldı; belge Kapandı'da duruyor." yazar; değilse teyit kapanır, yeniden denenebilir.

**Bütçe çubuğu.** Çubuk, kalan ve eksik yalnız `precheck`'ten gelir (`contracts/desk.ts:67-74`). Satırlar yalnız onay bekleyenlerin döküm listesinde kullanılır, toplamları hesaba girmez. Bütçe 0 ise çubuk yerine "Aralık bütçesi 0,00." (DESIGN §8.6). Arşivli, dönemi kapalı ve bütçesiz belgede çubuk yok. Genişlik yüzde sınıflarıyladır; arduvaz parçanın anlamı yanında yazar.

**Klavye.** J/K ve oklar satırlar arasında açmadan gezer; Enter açar ve kapar; S ve ⌫ teyidi başlatır; N sıradaki iş; U yükleme; Shift+D dönem seçicinin sırası. 1–5, `?tab`, sekme palet satırları ve yardım satırı kalkar. "Gruba git" 38'dedir.

**Satırın öteki kuralları.** Satırda yalnız eylem adı; imza geçerliyse yazılmaz, sorun ve "TEST KÖKÜ" yazar; "Ticari fatura" iki satır uyarı; arşivli departmanın yanında "(arşivli)".

## 5. K29.3: karantina sözleri

| Durum | Bugün | Levha | Öneri (TR / EN) |
|---|---|---|---|
| PDF/görsel okunamadı | "AI bu belgeden alan okuyamadı. Düzeltilemez; …okunaklı bir kopyasını yükleyin." (`labels.ts:28`) | "Elle düzeltilmez; okunur bir kopya gerekir." (ve örneğe özel cümleler) | levhanın genel cümlesi / "Cannot be corrected by hand; a readable copy is needed." Örneğe özel cümle yok (verisi yok) |
| e-Fatura okunamadı | "…alanları okunamadı. Düzeltilemez; …XML isteyin." (`documents.ts:91-92`); satırda "Okunamadı · yeniden yükleyin" | "Dosyanın yapısı bozuk; alanları alınamadı." / "Tedarikçiden yeni belge isteyin." | "e-Fatura'nın alanları okunamadı. Tedarikçiden düzeltilmiş e-Fatura isteyin." / "The fields of this e-Invoice could not be read. Ask the supplier for a corrected e-Invoice." |
| e-Fatura hesap tutmuyor | "…burada yalnız departman değişir." | "e-Fatura'da değer düzeltilemez; tedarikçiden düzeltilmiş belge isteyin." | levha / "Values cannot be corrected on an e-Invoice; ask the supplier for a corrected document." Departman 33'e kadar tam ekranda değişir (ADR-0024 §5) |
| Desteklenmeyen içerik | "…kabul kurallarına uymuyor…" ve ham kodlar | "Savak bu faturayı işleyemiyor." ve neden adları | levha / "Savak cannot process this invoice." ve aşağıdaki adlar |
| İmza: değişmiş | "İmzadan sonra … özet ya da imza değeri tutmuyor." | "İmzadan sonra belgenin içeriği değişmiş. Tedarikçiden belgenin aslını isteyin." | levha / "The document changed after it was signed. Ask the supplier for the original." |
| İmza: SHA-1 | "…algoritmayla (SHA-1)…" | "İmza artık kabul edilmeyen bir yöntemle (SHA-1) atılmış; içeriğin değiştiği anlamına gelmez. Tedarikçiden SHA-256 ile imzalı yeni belge isteyin." | levha / "Signed with a method that is no longer accepted (SHA-1); it does not mean the content changed. Ask the supplier for a new document signed with SHA-256." |
| İmza: biçim | "İmza GİB profiline uymuyor…" | "İmza GİB biçimine uymuyor. Tedarikçiden yeniden düzenlenmiş belge isteyin." | levha / "The signature does not follow the GİB format. Ask the supplier for a reissued document." |
| İmza: kök | "…KamuSM köklerine bağlanmıyor…" | "İmza sağlam, ama sertifika KamuSM köküne bağlanmıyor ya da imza anında geçerli değildi. Tedarikçiden geçerli sertifikayla imzalı belge isteyin." | levha / "The signature is intact, but the certificate does not chain to KamuSM or was not valid when signed. Ask the supplier for a document signed with a valid certificate." |
| İmza: yok | "Bu XML imzasız…" | "Belgede imza yok. Tedarikçiden imzalı aslını isteyin." | levha / "The document is not signed. Ask the supplier for the signed original." |
| Mükerrer: VKN ve fatura no, kayıtlı belge canlı | uzun cümle | "Aynı VKN ve fatura no kayıtlı." | levha / "The same tax ID and invoice no are on record." |
| Mükerrer: ETTN, kayıtlı belge canlı | uzun cümle | "Aynı ETTN kayıtlı." | levha / "The same ETTN is on record." |
| Mükerrer: aynı dosya, kayıtlı belge canlı | uzun cümle | "Aynı dosya kayıtlı bir belgede. Bu belge yalnız elden çıkarılır." | levha / "The same file belongs to a recorded document. This one can only be discarded." |
| Mükerrer: kayıtlı belge REJECTED | uzun cümle | "Kayıtlı belge reddedildi." + "Bu belgeyi elden çıkarıp dosyayı yeniden yükleyin." | levha / "The recorded document was rejected." + "Discard this document and upload the file again." |
| Mükerrer: kayıtlı belge DISCARDED | uzun cümle | "Kayıtlı belge elden çıkarıldı." + aynı ikinci cümle | levha / "The recorded document was discarded." + aynı ikinci cümle |
| Mükerrer: kayıtlı belge REVERSED | uzun cümle | "Kayıtlı belgenin ters kaydı yapıldı." + aynı ikinci cümle | levha / "The recorded document was reversed." + aynı ikinci cümle |
| Mükerrer: kayıtlı belge bulunamadı | uzun cümle | çizilmemiş | "Kayıtlı belge bulunamadı." / "The recorded document could not be found."; e-Fatura'da ardından "Bu belge yalnız elden çıkarılır." / "This document can only be discarded." (geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı) |

Mükerrer cümlesi tek saf işlevden gelir (`desk-groups.ts` `duplicateNoteOf`): önce `registeredDocument.status` (reddedilmiş, elden çıkarılmış, ters kayıtlı), sonra `registeredDocument.key` (FILE, ETTN, D1). Levhadaki yan yana karşılaştırma tablosu ("Kayıtlı belge", satırdaki "Kayıtlı belgeyi aç") ve "Kaydedildi; hâlâ mükerrer." 30'dadır (AC30.1), sapma listesine yazılır. Engeli kalkmış ya da aynı dosyalı PDF'te tam ekrandaki bugünkü düzeltme formu 30'a kadar durur; satırda önerilmez.

İmza cümlelerinin beşine de "İptal durumu denetlenmedi." / "Revocation was not checked." eklenir. Tam ekrandaki eski notlar aynı sözlükten okur; tam ekranda kimlikle açılan kapanmış belgede karantina notu yoktur.

Neden adları (`domain/einvoice-gate.ts:12-25`; değer yanında yazar): Fatura tipi / Invoice type · Senaryo / Scenario · Para birimi / Currency · Vergi türü / Tax type · KDV oranı / VAT rate · Tevkifat kodu belirsiz / Ambiguous withholding code · Tevkifat kodu satırla tutmuyor / Withholding code does not match the line · Ek masraf / Extra charge · Kuruştan küçük tutar / Amount below one kuruş · Satırın vergisi belirsiz / Ambiguous line tax · Alıcı şirketimiz değil / Buyer is not our company · Şirketin vergi numarası tanımlı değil / Company tax number is not set.

Son iki nedenin değeri vergi numarasıdır, virgülle birkaç tane olabilir (`einvoice-gate.ts:105-113`). 11 haneli her numara maskeli yazılır (`domain/tax-id.ts`); 10 haneli VKN açık kalır. Değer kesilmişse (`length` dolu) yarım kalan son parça yazılmaz. Neden adları satırda ve tam ekranda aynıdır. Ham kod yalnız tam ekranda kalır: desteklenmeyen e-Fatura'da adın yanında, okunamayan e-Fatura'da bugünkü hata kodu olarak (`quarantine-note.tsx:55-56`); satırda hiç görünmez.

## 6. K29.4: dosyalar ve satır bütçesi

Bugün: `desk.tsx` 268, `desk-model.ts` 208, `pane.tsx` 287, `correction.tsx` 225, `lines-table.tsx` 200 satır. Yeni ve yeniden yazılan her dosya en çok 300 satırdır (sınır 350). Yollar, yazılmadıysa `src/client/screens/desk/` altındadır.

| Dosya | İş | Parça |
|---|---|---|
| `desk-groups.ts` (yeni) | bölüm, grup, sıra, acil, sıradaki iş, `blockOf`, `submitStateOf` (P1); `duplicateNoteOf` (P5) (saf) | P1, P5 |
| `desk-range.ts` (yeni) | gösterilen küme, aralık, dönem, kapalı ay, tarihsiz sayısı (saf) | P1, P3 |
| `i18n/tr/suffix.ts` (yeni) | `clockSuffix` | P1 |
| `format/money.ts` | kısa tutar, kısa yüzde (P1); `formatAmount` (P2a) | P1, P2a |
| `format/time.ts` | `sameDayClock` | P2a |
| `desk-model.ts` (küçülür) | `moveSelection`, `settleSelection` ve hâlâ kullanılanlar | P2a'da sekme ve eski grup kodu, P4'te `stopOf` silinir |
| `desk.tsx`, `use-open-doc.ts` (yeni), `row-of-document.ts` (yeni, saf) | sayfa; kimlikle açma; belge yanıtından satır | P2a |
| `desk-group.tsx`, `desk-row.tsx`, `row-detail.tsx`, `desk-full.tsx` (yeni) | gruplar, satır, açılan satır (ulaşmayan e-posta ve alıcılar dahil), tam ekran ve kimlikle açılamayan belgenin iki hâli | P2a |
| `pane.tsx:61`, `screens/audit-trail.tsx:66` | departman adı `departmentLabel` ile (#164); net satır eklenmez | P2a |
| `desk-bar.tsx` | P2a'da sekmeleri ve `?dl` süzgecini bırakır; P2b'de silinir | P2a, P2b |
| `desk-strip.tsx`, `desk-states.tsx` (yeni) | şerit, hesap menüsü, dört durum | P2b |
| `period-picker.tsx` (yeni) | temel hâl P2b; kapalı ay bilgisi P3 | P2b, P3 |
| `queries/documents.ts` | P2a: `useDocument` 404'te yeniden denemez; P2b: `useDesk`, `useDocument` (`always`, `refetchOnReconnect: true`); P6: üç mutasyona `always` | P2a, P2b, P6 |
| `desk-upload.tsx` (yeni) | `desk-bar.tsx:44-54, 105-116`'nın yeni yeri | P2b |
| `upload-form.tsx` | yalnız "Kayıtlı belgeyi aç" bağı: söz, ok, adres | P2b |
| `closed-picker.tsx` (yeni) | Kapandı seçicisi | P3 |
| `row-reasons.tsx`, `budget-bar.tsx` (yeni) | engel sözleri, çubuk | P4 (`row-reasons` P5'te de) |
| `desk.tsx`, `pane.tsx`, `precheck.tsx`, `desk-keys.ts`, `desk-palette.tsx`, `desk-layers.tsx` | sunulabilirlik tek yardımcıdan; `SubmitPart` `precheck.tsx`'e | P4 |
| `ui/marks.tsx`, `screens/lines-table.tsx`, `screens/gate-checks.tsx`, `screens/preview/einvoice-preview.tsx`, `einvoice.tsx`, `pane.tsx`, `confirm.tsx` | para birimi | P5 |
| `row-actions.tsx`, `link-block.tsx`, `use-link-lock.ts` (yeni) | teyit, link, kilit, yanıt gelmemesi | P6 |
| `api-error.ts`, `approver/decision.tsx`, `approver/approval-page.tsx` | `isUnanswered` ortak yere taşınır; onaycının davranışı değişmez | P6 |
| `desk.css`, `desk-row.css` (yeni) | Savak katmanı | P2a |
| `budget-bar.css` (yeni) | yüzde sınıfları `.sv-pct-0`…`.sv-pct-100` | P4 |

`pane.tsx`'e net satır eklenmez. P4'te sunma düğmesi ve engel cümlesi (`pane.tsx:89-90, 176-183`) `SubmitPart`'a taşınır. P5'te kalemler bölümü (`pane.tsx:250-260`) `lines-table.tsx` içindeki `StoredLines`'a taşınır, para birimi oradan geçer; `LinesTable` dışa aktarılmaz olur.

Silinenler: `desk-list.tsx` (P2a), `desk-bar.tsx` (P2b; `delivery.css` içe aktarımı `delivery.tsx`'e taşınır), `link-band.tsx` ve `confirm.tsx` (P6; `BandLink` tipi `link-block.tsx`'e). `delivery.css` kalır; yalnız ölü `.dl-*` ve `.lb-*` kuralları silinir.

Testlerin dosya adları: `tests/client-desk-groups.test.ts`, `tests/client-desk-range.test.ts`, `tests/clock-suffix.test.ts`, `tests/client-money-short.test.ts` (yeni, P1), `tests/client-row-of-document.test.ts` (yeni, P2a). `tests/client-desk-model.test.ts` kalır; silinen dışa aktarımların testleri aynı parçada silinir, `stopOf`'un hâlleri P4'te `client-desk-groups`'ta karşılanmış olur.

## 7. Kapsam ve yasaklar

**Kapsam:** üç bölüm, gruplar, yerinde açılan satır, 5 satırlık kutu; ulaşmayan e-postanın rolü, adresi ve nedeni; eski belgenin kimlikle açılması; Kapandı ve dönem seçicileri, tarihsiz satırı; dört engel ve bütçe çubuğu; karantina ve mükerrer sözleri; satırda ve tam ekranda yabancı para; satır içinde sunma, elden çıkarma, onay linki; ağ kesikken sıraya girmeyen sunma, elden çıkarma ve yeniden gönderme; sekmelerin ve 1–5'in kalkması; geçici kararlar `docs/DESIGN.md`'ye "geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı" diye.

**`docs/PRODUCT.md` değişiklikleri (davranışla aynı parçada):**
- **O5** (P2a): "süzülebilir" yerine "kendi grubunda görünür"; AC18.1'in yeni metni.
- **I4** (P2a), iki ayrı cümle. Sunucunun gönderdiği: bugünkü metin (açık işlerin hepsi, bu ay ya da bu hafta kapananların tamamı, en son yüklenen 200 kapanmış belge). Ekranın gösterdiği: Masa ve araması açık işleri ve yalnız bu ay ya da bu hafta kapananları gösterir. Daha eski kapanmış belge, Masa yanıtında olsun olmasın, yalnız kimliğiyle ve tam ekran açılır; belge bulunamazsa "Bu belge Masa'da yok." yazar.
- **Q6** (P5): XML'de sebep listesi neden adları ve değerleridir; audit'teki ham kod yalnız tam ekranda kalır. PDF'te sebebin kaynağı değişmez. Alanı saklanmamış belgedeki "Belgenin alanları kaydedilmedi." cümlesi tam ekranda kalır, satırda yazmaz. Dövizli tutar kendi birimindedir.
- Masa'yı anlatan öteki satırlar (I3 boş durum dahil) davranışı değişen parçada okunur ve gerekiyorsa düzeltilir.

ADR değişmez: ADR-0026 §2 (eski belge kimliğiyle açılır) ve §3 (kayıtlı belge boş olabilir) aynen uygulanır; ADR-0020 §2 yalnız PDF sebebinin kaynağını bağlar. ROADMAP yaması gerekmez.

**Yasaklar:** satırda düzeltme, "Kaydet ve onaya sun", mükerrer karşılaştırma, satırda yeniden gönderme, ayrılma sorusu (30). Yeni yükleme formu ve satırdaki "Yeniden yükle" düğmesi (31), Belge sayfası (32), yeni palet ve yardım (38), telefon düzeni (39). Sunucu, şema, sözleşme, migration yok; gerekirse DUR ve SOR. `screens.css`, kilitli dosyalar, üretim yığını, `.env`, 3200 ve 5433'e dokunulmaz. JSX'te stil, ham renk ya da boşluk yok.

## 8. Plan

P1 saf model ve biçimler · P2a liste, ulaşmayan e-posta, tam ekran ve kimlikle açma · P2b şerit, dönem seçicinin temeli, hesap menüsü, yükleme düğmesi, dört durum · P3 Kapandı, kapalı ay, tarihsiz · P4 dört engel, tek sunulabilirlik yardımcısı ve bütçe çubuğu · P5 karantina ve mükerrer sözleri, para birimi · P6 satırda sunma, elden çıkarma, link, sıraya girmeyen istek · P7 genişlik, İngilizce, belgeler.

Her parça testini önce yazar; sonunda `npm run check`, ardından `npm run test:e2e` yeşildir; ikisi aynı anda koşmaz. P2a–P5 arasında sunma, elden çıkarma ve link bugünkü pencere ve bantla çalışır (tam ekrandan ve klavyeden); hiçbir yol ara parçada kaybolmaz.

## 9. Testler

**Birim:**
- P1'de 350 satır sınırı için aşağıdaki `client-desk-groups` maddesinin engel ve `submitStateOf` testleri `tests/client-desk-submit.test.ts`'e ayrıldı; ortak satır üreticisi `tests/desk-group-rows.ts`'tedir.
- `client-desk-groups`: gruplar, sıra, sıradaki iş, 12 saat; dört engel × kapıdan geçmiş ve süresi dolmuş = 8 hâl; kayıtlı belgesi bulunamayan mükerrer PDF'te Karantina, e-Fatura'da Düzeltilemeyenler; **her satır tam bir gruptadır**: dokuz durum × beş sebep ve boş × iki kaynak × kayıtlı belge (boş; üç anahtar × yedi durum) × dört engel ve engelsiz birleşimlerinde satır düşmez, yinelenmez. `submitStateOf`: arşivli belge ön denetimi OK iken de `stopped`, arşiv öteki üç engelden önce gelir, `stale` yalnız engelsiz belgede `OFFLINE` verir ve grubu değiştirmez, onaydaki ve kapanmış belge `none`. P5'te `duplicateNoteOf`: her anahtar × durum ve boş, TR ve EN.
- `client-desk-range` (geçen ay kapanan yok; 2027-01-02'de 31 Aralık'ta kapanan "Bu hafta"da var, "Bu ay"da yok; `closedAt` boş; kapalı ay; tarihsiz sayısı).
- `clock-suffix` (16:38, 09:40, 15:15, 11:20, 16:30, 16:03, 16:00, 17:00, 00:00).
- `client-time`: `sameDayClock`, İstanbul günü; gece yarısının iki yanı (UTC günü aynı, İstanbul günü farklı ve tersi).
- `client-row-of-document`: alanlı, alansız (departman "—"), arşivli departman, 11 haneli numara maskeli.
- `client-money-short` (kalan aşağı, eksik yukarı, EN biçimler, tekil); `client-money` (`formatAmount`: TRY ve boş = bugünkü `formatMinor`, USD TR ve EN); `client-keymap` (satır düğmesinde S/E/⌫, 1–5 boş); sözlükte "onay bağlantısı" yok.

**Koruma testleri:** `savak-layer.test.ts` listesine `desk/desk.css`, `desk/desk-row.css` (P2a), `desk/budget-bar.css` (P4) tek tek girer. `old-screens.test.ts` `MOVED` listesine `formatMoment` kullanan üç dosya tek tek girer: `desk/desk-row.tsx`, `desk/row-detail.tsx` (P2a), `desk/desk-states.tsx` (P2b). Klasör izni verilmez; `formatInstant` zorunluluğu ve öteki denetimler aynen kalır. `tax-id-mask.test.ts` P2a ve P5'te koşar; yeni maskeleme yeri onun saydığı bir listeye girecekse aynı parçada eklenir.

**e2e, yeni:**
- `desk-list` (P2a): 5 satır, açılan satır; karantina satırı "Belgeyi aç" ile düzeltme formuna, "E-posta ulaşmadı" satırı "Belgeyi aç" ile "Yeniden gönder…"e ulaşır; bugün kapananda "bugün SS:DD"; arşivli departman satırda, düzeltme listesinde ve Geçmiş'te işaretlidir.
- `desk-undelivered` (P2a): yalnız asıl, yalnız yedek, ikisi birden; her birinde rol, adres ve neden ekranda görülür, ulaşan onaycı için "ulaşmadı" yazmaz. `failApprovalEmail` (`e2e/support/db.ts:95`) isteğe bağlı hata metni alır. Beş sınıfın cümlesi TR ve EN, `GET /desk` yanıtı değiştirilerek denenir.
- `desk-by-id` (P2a): onaylı belge `GET /desk` yanıtından çıkarılır; adresle tam ekran açılır, sayaç ve eylem yoktur. Var olmayan kimlikte "Bu belge Masa'da yok." yazar. `GET /documents/:id` koparılınca "Belge alınamadı." ve "Yeniden dene"; engel kalkınca belge açılır. TR ve EN.
- `desk-upload` (P2b): U, düğme, Esc, dışarı basınca kapanma; aynı dosya yeniden yüklenir, `GET /desk` yanıtından çıkarılan onaylı belge "Kayıtlı belgeyi aç" ile açılır.
- `desk-states` (P2b): dört durum, TR ve EN; şeritten fareyle dönem seçme. Bağlantı kesildi: tarayıcı İstanbul dışı bir saat diliminde açılır, sayfanın saati İstanbul 16:38'e sabitlenir, liste yüklenir, saat 16:41 yapılır, `context.setOffline(true)` ve pencereye dönüş. Beklenen: liste yerinde, "Bağlantı kesildi. Görünen, 16:38'deki durum." / "Connection lost. Showing the state at 16:38.", "Yeniden dene", "Belge yükle" kapalı, "Listeyi yenile" yok. Saat ertesi güne alınınca cümlede tarih de yazar. Bağlantı dönünce uyarı kendiliğinden kalkar. Ayrıca yalnız `GET /desk` koparılır; engel kalkınca "Yeniden dene" listeyi getirir.
- `desk-closed` (P3), `desk-widths` (P7).
- `desk-blocked` (P4): dört engel. Arşivli belge (`archiveDepartment`, `e2e/support/db.ts:50`) bütçesi yeterli bir departmandadır. S teyit açmaz; palette sunma komutu yoktur; tam ekranda sunma düğmesi yoktur ve nedeni yazar; orada S de çalışmaz. P6'da dördüncü yol eklenir: satırda sunma düğmesi açık değildir, adresle açılan tam ekrandan da teyit başlamaz. `POST …/submit` sayısı 0'dır. Arşivsiz eş belgede aynı yolların hepsi teyidi açar. Kapıdan geçmiş ve süresi dolmuş arşivli belge ayrı denenir.
- `desk-currency` (P5): USD PDF `fatura-usd.pdf` ve USD e-Fatura `parite-usd`; açık satır ve tam ekran; TR ve EN.
- `desk-duplicate` (P5): canlı D1; kayıtlı belge gerçekten reddedilir, elden çıkarılır ve ters kaydı yapılır (üç ayrı belge), grup Düzeltilemeyenler olur ve iki cümle yazar; aynı dosya, ETTN ve bulunamayan kayıtlı belge `GET /desk` yanıtı değiştirilerek denenir; TR ve EN.
- `desk-no-answer` (P6): sunma ve elden çıkarma, ikisi de iki yolla.
  - **Ağ yok:** teyit açıkken `context.setOffline(true)`, ana düğmeye basılır. Yanıtsızlık cümlesi çıkar, "Vazgeç" açıktır. `context.setOffline(false)`; taze `GET /desk` yanıtı beklenir. İstek sayısı 1'dir, belge veritabanında eski durumundadır, cümle hâlâ durur. "Listeyi yenile" teyidi kapatır ve yeniden denenebilir.
  - **Yanıt kopuk:** istek sunucuya ulaşır, yanıtı atılır. Kendiliğinden yenilenen liste cümleyi kapatmaz; "Listeyi yenile"den sonra "Belge sunuldu; …" ya da "Elden çıkarıldı; …" yazar.
  - **Yeniden gönderme:** ağ yokken pencere hata yazar, bağlantı dönünce istek gitmez.

**e2e, yeniden yazılan:** `desk`, `palette` (P2a). `approval-resend` iki adımda: `?dl` süzgeci ve `a.row` bölümü (`:92-100, 115-117`) P2a'da gruba ve satıra göre; bant bölümü (`:26-42, 76-87, 111-113, 132`) P6'da satırdaki linke göre. Arada bant bölümü değişmeden yeşildir.

**e2e, güncellenen:** `support/ui.ts` (`openDocument` `open=1` ile tam ekran açar), `savak` (katman sayısı ve "aynı kalır" denetimi tam ekran belgede; satır eklenmez), `old-screens` (tam ekrandaki eski belge) P2a'da; `i18n`, `auth`, `first-run` (boş Masa iki dilde, PRODUCT I3), `upload-preview` P2b'de; `quarantine-notes` (317 satır; `uploadXml` `e2e/support/einvoice-docs.ts`'e taşınır), `duplicates` P5'te; seçicisi kırılan öteki dosyalar kırıldıkları parçada. `approver-decision` değişmeden yeşil kalır.

## 10. Bitti ölçütü

- Satırların kanıtı: L8, L11, L19, L20, L26, L50, L98, L151, L154, L158, L159, L162, L164, L197, L198, L200, L210, L211, L219, L233; kısmi L221, L224.
- TR ve EN; ham anahtar ve konsolda iç içe eleman uyarısı yok.
- 14 levhanın her biriyle yan yana görüntü ve sapma listesi. Listede en az şunlar vardır: süresi dolan satırda sunuluş yerine yüklenme anı; e-postası ulaşan onaycıda departmanın bugünkü adresi; mükerrerde yan yana karşılaştırma tablosunun ve satırdaki "Kayıtlı belgeyi aç"ın 30'a kalması; kayıtlı belgesi bulunamayan mükerrerin cümlesi; kimlikle açılamayan belgenin iki hâli ve alanı saklanmamış eski belgede "—" departman; elden çıkarmanın yanıtsız cümlesi; satırdan "Belgeyi aç"a giden işler; bağlantı kesildi cümlesinde başka günün tarihi ve 500'de de aynı hâl; bütçesi girilmemiş cümlesinde departman adının yazılmaması; okunamayan e-Fatura'nın cümlesi; kısa tutar bine yuvarlanınca 1.000'e ulaşırsa levhadaki "1000 bin" yerine "1 milyon" (milyonda da "1 milyar") yazılması.
- Ana JS parçasının önceki ve sonraki boyutu (L185).
- Sapma listesine ölçülmeyen eski parçalar numarasıyla yazılır, "geçti" denmez: tam ekran belge (32), yükleme formunun kalanı (31), yeniden gönderme penceresi (30), palet (38).

Bu dilimde gerçek telefon maddesi yok. Canlı kontrol, kayıt, gönderme, PR ve birleştirme programındır. Geri dönüş: dal birleşmeden eski Masa `main`'dedir.

## Eleştirmenin plana eklediği düzeltmeler

Planla çelişirse bunlar geçerlidir.

- ÖNCEKİ BULGULAR: altısı da planda giderildi. Eski belge kimliğiyle GET /documents/:id üzerinden açılıyor (§4, desk-by-id). Mükerrerin bütün hâllerinin sözü var (§5). Bulunamayan kayıtlı belgenin grubu yazıldı. AC29.8'in sözü, adres kaynağı ve testi var. Satırın zamanı tabloyla tanımlı. Dönem seçicinin temeli P2b'de geliyor. Aşağıdakiler nottur, planı geri çevirmez.
- P1 başlamadan (keşif dosyası): G29.1, K29.2 ve K29.3 satırlarındaki "eleştirmenin önerisi bekleniyor" sözü "KARŞILANDI: eleştirmenin geçici kararıyla; ürün sahibi henüz onaylamadı: <seçim>" olarak yazılır. §4 ve §5'teki öteki "bekleniyor" sözleri de bu incelemedeki seçimlerle kapatılır.
- P2a, açık satırda belge yanıtı beklenirken ya da düşünce ne görüneceği yazılmamış. Sebep listesi, imza ayrıntısı ve sürenin dolduğu an GET /documents/:id'den gelir. İstenen: satır Masa yanıtındaki bilgiyle hemen açılır; eksik kısmın yerinde "Yükleniyor…", hatada "Belge alınamadı." ve "Yeniden dene" yazar. Sunma ve elden çıkarma bu yüzden kapanmaz. e2e/desk-list bir kez GET /documents/:id koparılarak dener.
- P2a, kapanmış belgenin satır sözleri planda yok; levhada var (Main.dc.html:342, 377). Kapalı satırda: deftere işlenen ve reddedilende kararı veren rol ("Asıl onaycı" / "Yedek onaycı", closing.decidedByRole), ters kayıtta gerekçe ve "finans", elden çıkarılanda sebep ve "operatör". Açık satırda: "Düzeltme ters kayıtla yapılır.", "Deftere işlenme: … Asıl kayıt silinmedi.", "Tutar bütçeye geri döndü." Verisi boş olan parça yazılmaz, tahmin edilmez. TR ve EN girer.
- P2a, saklama süresi dolmuş dosya: MasaDiger levhası "Saklama süresi dolduğu için dosya kaldırıldı." cümlesini çizer (Main.dc.html:377), plan §4'te bu söz yok. Açık satırda belge yanıtındaki file.purged doğruysa bu cümle yazar.
- P2a, tam ekrandaki sayaç ve ‹ ›: docs/DESIGN.md §9.3 sayacın yalnız Sizde'yi saydığını söyler. Plan §3.5 "belge 3/9" çizer ama neyi saydığını yazmaz. Sayaç ve ‹ › yalnız Sizde belgelerinde çizilir, Sizde'nin ekrandaki sırasını izler. Onayda ve kapanmış belgede çizilmez.
- P2a, kayıtlı belgesi bulunamayan PDF ya da görsel mükerrerde kapalı satır "Karşılaştır" yazmamalıdır, çünkü karşılaştırılacak belge yoktur. Orada "Düzelt", e-Fatura'da "Elden çıkar" yazar. client-desk-groups ya da desk-duplicate bunu dener.
- P2a, grup başlığındaki toplamın kuralı eksik. Levhada (Main.dc.html:451) açık Sizde grubunda toplam yazmaz. Kapalı grupta yazar; tutarı okunamayan belge varsa "3 belgede <tutar>" der. Dövizli belgenin bulunduğu grupta toplam hiç yazmaz. Kural desk-groups.ts'te tek yerde durur ve birim testinde denenir.
- P2b, dönem seçiliyken "Kayıtlı belgeyi aç": belge başka aydaysa geçici genişleme ancak P3'te gelir. Arada bugünkü davranış korunur: belgeye gidince dönem "Tüm dönemler"e döner (bugün desk.tsx:95 ve 205 böyle yapar). e2e/desk-upload bunu bir ay seçiliyken de dener.
- P4, dönemi kapalı belgenin açık satırı planda yok. Levha burada "Dönem" başlığıyla Fatura tarihi, Dönem ve Kapanış günü satırlarını gösterir (Main.dc.html:426). Kapanış günü GET /envelopes yanıtındaki closedAt'ten gelir; yanıt yoksa o satır çizilmez. e2e/desk-blocked dört nedenin hem kapalı hem açık satırdaki sözünü TR ve EN dener.
- P6, teyidin odağı ve Esc planda yazılmamış. docs/DESIGN.md §8.4: ilk odak Vazgeç'tedir, Esc vazgeçer. Kural 20: istek sürerken ana düğme, Vazgeç ve Esc kapalıdır; yanında "Sunuluyor…" / "Submitting…" ya da "Elden çıkarılıyor…" / "Discarding…" yazar. Hata cümlesi gelince düğmeler yer değiştirmez, yeri baştan ayrılır. Yavaşlatılmış istekle e2e'de denenir.
- P6, süresi dolmuş belgenin teyit sözü ayrıdır (Main.dc.html:396, 405): düğme "Yeniden sun…" / "Resubmit…", soru "Yeniden sunulsun mu?", sonuç "Tutar yeniden ayrılır." Ardından aynı iki cümle gelir: "Onay e-postası departman onaycısına gider." ve "Geri çekilemez." Elden çıkarma teyidi: "Bu belge elden çıkarılsın mı?" ve kırmızı noktalı "Geri alınamaz." İngilizceleri levhadan alınır.
- P6, onay linki alanının iki sözü eksik. Kopyalama başarısız olunca "Kopyalanamadı; linki seçip elle kopyalayın." / "Could not copy; select the link and copy it by hand." yazar. Link yeniden göndermeden geldiyse başlık "Onaya sunuldu." değil, "Asıl onaycıya yeniden gönderildi." ya da "Yedek onaycıya yeniden gönderildi." olur (Main.dc.html:418, 436). approval-resend ikisini de dener.
- P6, başarılı elden çıkarmanın sonucu: "Elden çıkarıldı; belge Kapandı'da duruyor." yalnız yanıtsız hâl için yazılmış. Olağan başarıda da görünür ve ekran okuyucuya söylenir; ayrı bildirim (toast) çıkmaz. Ardından sıradaki iş açılır (cevaplara bak).
- P7, 768 px'in altı: telefon düzeni Dilim 39'undur, ama yeni Masa telefonda bugünkünden kötü olmamalıdır. e2e/desk-widths 375 px'te yalnız şunları dener: sayfa yatay kaymaz, satır açılır, sunma ve link düğmelerine basılabilir. Telefon levhasıyla karşılaştırma yapılmaz ve "telefon geçti" yazılmaz.
- P7, sapma listesine eklenecekler: satırda "Karşılaştır" yazıp karşılaştırmanın 30'a kadar olmaması; kapalı satırda "Yeniden yükle" yazıp düğmenin 31'e kadar olmaması; kapanış ya da kararı veren rol bilgisi boş olan eski belgede o parçanın yazılmaması.

## Sapma listesi (P2a sonunda; levhayla yan yana görüntü P7'de)

Yan yana görüntü karşılaştırması henüz yapılmadı.

- Satır ve grup tutarları TR'de "₺" taşır (DESIGN §11.1, `formatAmount`); levha TR satırında yazmaz.
- "Tedarikçi adı okunamadı." cümlesi yazılmaz: PDF'te tedarikçi adı hiç okunmaz (Dilim 43).
- Süresi dolan satırda sunuluş anı yerine yüklenme anı yazar.
- E-postası ulaşan onaycıda departmanın bugünkü adresi yazar.
- Satırdan yapılamayan işler "Belgeyi aç" ile tam ekranda yapılır; sunma ve elden çıkarma P6'ya kadar orada ve klavyededir.
- Kayıtlı belgesi bulunamayan mükerrerde satır "Karşılaştır" yazmaz.
- Açık satırın karantina başlığı bugünkü sebep adıdır; levhanın sözleri P5'tedir.
- Kapandı grupları, seçici gelene kadar (P3) kapalı gelir; aralık bu ay ve bu haftadır.
- Tam ekran belge eski stillerle ve `formatInstant` ile kalır (Dilim 32). Kaydedilen belgenin gruplar arasında kayma hareketi (FLIP) kalktı: kayıt artık listede değil tam ekranda yapılır.
- Tam ekran belge artık bütün genişliği kullanır; PDF ile alanlar daha dar ekrana kadar yan yana durur.
- Yükleme formu (Dilim 31), yeniden gönderme penceresi (30), palet (38) ölçülmedi.

P2b (şerit, dönem seçici, dört durum, yükleme düğmesi):

- "Ara" düğmesinin üzerine gelince çıkan söz ("Belge, VKN, fatura no ara") yazılmaz: proje yalnız fareyle görülen içeriği ve `title` özniteliğini kabul etmez (`e2e/desk.spec.ts`). Düğmenin adı "Ara" ve kısayoludur.
- Masa şeridinde "?" yardım düğmesi yoktur (levhada da yok); yardım `?` tuşu ve palettedir. Tam ekran belge eski üst şeritle kalır (Dilim 32).
- Dönem menüsü ayları yeniden eskiye dizer (levha); Shift+D P3'e kadar eski sırasıyla (eskiden yeniye) gezer. Kapalı ay bilgisi P3'tedir.
- Kapandı boşken seçici gelene kadar (P3) "Bu ay kapanan belge yok." yazar.
- Bağlantı kesikken "Bağlantı yokken sunulamaz." cümlesi bu parçada tam ekrandadır; satırdaki düğmeler ve cümle P6'dadır. İki iş de kapalıysa yalnız sunma cümlesi yazar. "Elden çıkarılamaz" cümlesinin İngilizcesi levhada yoktur.
- Bağlantı kesilmeden önce açılmış yükleme formu açık kalır; gönderilirse istek sıraya girer (Dilim 31, §2'deki komşu hata).

P3 (Kapandı seçicisi, kapalı ay, tarihsiz satırı). Yukarıdaki "P3'e kadar" maddeleri bu parçayla kapandı: Kapandı grupları Bugün'de açık gelir, Shift+D menünün sırasını izler, boş Kapandı seçili aralığın sözünü yazar.

- Seçili ayın dışındaki belgeye gidilince levha dönemi "Tüm dönemler"de bırakır; burada seçili ay adreste kalır ve satır kapanınca geri gelir (plan §4 "geçici genişler").
- Dönem menüsünde bütün bütçeleri kapalı ay "kapalı" yazar (notlar.md); levhanın örnek menüsünde yalnız "kısmen kapalı" çizilidir. Paletteki ay satırlarında kapanış sözü ve yeni sıra yoktur (palet Dilim 38).
- Kapandı seçicisi 768 px'in altında 44 px, 768–1199'da 40 px, 1200'den itibaren küçük düğme boyundadır (26 px; levha 25).
- "Tüm dönemler" satırına ya da dışarıda kalan satıra basıldıktan sonra odak ilk grup başlığına gider (levhada yazılı değil).

P4 (dört engel, bütçe çubuğu):

- Bütçe dökümü açık gelir, çubuğa basınca kapanır; levhada kapalı gelir. Arduvaz parçaların anlamı yazıyla hemen okunsun diye (AC29.13).
- Dökümde onay bekleyen diğer belgeler tek satırdır (adet ve toplam), belgeler tek tek sayılmaz (levhadaki gibi).
- Parçaların üzerine gelince çıkan sözler yazılmaz (`title` yok); tam tutarlar dökümdedir.
- Çubuğun genişlikleri tam yüzdeye yuvarlanır. Bütçenin üstünde kalan eksik parça en az %2 çizilir.
- Tam ekran belge engelleri eski sözleriyle yazar ("Sunulamaz: zarf yok"); yeni olan yalnız "Sunulamaz: departman arşivli"dir (Dilim 32).

P5 (karantina ve mükerrer sözleri, para birimi):

- Levhanın örneğe özel cümleleri ("Görüntü bulanık…", "Okunan: …", "Okunamayan: …") ve dosya türü satırı yazılmaz; verisi yoktur.
- Levha neden adının yanında çevrilmiş değer yazar ("Fatura tipi: iade"); burada XML'deki değer aynen durur ("Fatura tipi: IADE").
- Levhadaki yan yana karşılaştırma tablosu ("Kayıtlı belge", satırdaki "Kayıtlı belgeyi aç") ve "Kaydedildi; hâlâ mükerrer." Dilim 30'dadır.
- İmza cümleleri tam ekranda da aynı sırayla yazılır; eski "Düzeltilemez; yalnız elden çıkarılır." cümlesi kalktı.
- Adresiyle okunan ve satırı henüz gelmemiş açık belgede mükerrer cümlesi yazılmaz: kayıtlı belge yalnız Masa satırından bilinir.
- GİB biçimine uymayan, güvenilmeyen kök ve SHA-1 notlarından teknik ayrıntı ("yapı, imza zamanı…") çıktı; ayrıntı kodları tam ekranda durur.

P6 (satırda sunma, elden çıkarma, onay linki). Yukarıdaki "P6'ya kadar" maddeleri bu parçayla kapandı.

- Link kopyalanmadan satırın düğmeleri ve "Belgeyi aç" çizilmez (levhadaki gibi); kapalı düğme olarak durmaz.
- Tarayıcının geri ve ileri düğmesi engellenemez: link ya da istek satırı tutarken adres geri yazılır. Sekmeyi kapatmak ve yenilemek uyarmaz; link kaybolur, "Yeniden gönder…" yenisini üretir.
- "Yeniden gönder…" düğmesi tam ekranda eski sözüyledir ("Linki yeniden gönder…", Dilim 30); yanıtsız sunmadan sonraki cümle levhadaki "Yeniden gönder…" sözünü yazar.
- 409 gibi bir hatada teyit açık kalır ve ana düğme yeniden dener; sorunun yerine hata cümlesi geçer.
- Elden çıkarmadan sonra açılan iş, teyit açıldığı andaki sıradaki iştir (N ile aynı kural); sırada olmayan belge (Sunulamayanlar) elden çıkarılınca ilk iş açılır.
- Kapat düğmesi kopyalanana kadar `aria-disabled`'dır: odak alır, basınca "Linki kopyala"ya götürür.

P7 (genişlik, İngilizce, belgeler):

- Satırda "Karşılaştır" yazar; karşılaştırma Dilim 30'a kadar yoktur.
- Kapalı satırda "Yeniden yükle" yazar; düğmesi Dilim 31'e kadar yoktur.
- Kapanış anı ya da kararı veren rol bilgisi boş olan eski belgede o parça yazılmaz, tahmin edilmez.
- 768 px'in altında yalnız yatay kayma, satırın açılması, sunma, link (375 px) ve şerit menülerinin pencere içinde kalması (375 ve 402 px, TR ve EN) denendi. Telefon levhasıyla karşılaştırma yapılmadı; telefon düzeni Dilim 39'dur.
- 768 px'in altında dönem ve hesap menüleri kendi düğmesinin altında değil, şeridin altında pencere genişliğinde açılır: şerit dar ekranda alt satıra indiği için düğmeye hizalanan menü pencereden taşıyordu.
- 1200 px ve üstünde satırın, teyidin ve linkin düğmeleri normal boydadır (34 px, DESIGN §6.3); P4–P6'da küçük boydaydı.
- İngilizcede satır anı bu yıl da yıllıdır (`2027-01-02 13:06`, DESIGN §11.1).

### Levhayla karşılaştırma

Levhalar betiklidir ve çağırdıkları `support.js` kaynak klasöründe yoktur; bu yüzden levha tarafının görüntüsü alınamadı. "Yan yana görüntü" yapılamadı: karşılaştırma, levhanın ve stil dosyalarının kaynağı okunarak bizim ekran görüntülerimizle yapıldı. Görüntüler `var/slice-29-levha/` altındadır (depoya girmez). Örnek veri levhanınkinden farklıdır.

| Levha | Görüntü | Görülen fark |
|---|---|---|
| Main | `Main.png`, `Main-teyit.png` | Satır adı tedarikçi yerine fatura no (Dilim 43); bütçe dökümü açık gelir |
| Masa1024 | `Masa1024.png` | Yukarıdakiler dışında görülmedi |
| MasaAySecili | `MasaAySecili.png` | Görülmedi |
| MasaKapandi | `MasaKapandi.png` | Seçici 26 px (levha 25) |
| MasaDurum1 | `MasaDurum1.png` | Görülmedi |
| MasaDurum2 | `MasaDurum2.png` | Görülmedi |
| MasaDurum3 | `MasaDurum3.png` | Görülmedi |
| MasaDurum4 | `MasaDurum4.png` | 500'de de aynı hâl |
| MasaDurum6 | `MasaDurum6.png` | Uzun ad ve tutar örneği levhanınki kadar uzun değil: örnek dosyalar kısa tutarlıdır |
| MasaDurum7 | `MasaDurum7.png` | Görülmedi |
| MasaDurum8 | `MasaDurum8.png` | Görülmedi |
| MasaDurumButcesiz | `MasaDurumButcesiz.png` | Cümlede departman adı yazmaz |
| MasaDuzeltilemeyen | `MasaDuzeltilemeyen.png` | Örnek USD belgedir; mükerrerin karşılaştırma tablosu Dilim 30'dadır |
| MasaDiger | `MasaDiger-link.png`, `MasaDiger-eposta.png` | İmza ve kaldırılmış dosya hâllerinin görüntüsü alınmadı |

P7'de karşılaştırmadan çıkan iki fark düzeltildi: açık satırın karantina başlığı levhanın sözü oldu ("Hesap tutmuyor", "e-Fatura okunamadı"; P2a'daki başlık maddesi kapandı); "departman · fatura no" açık satırda yalnız kapalı satırın yazmadığı yerde yazılır (geniş ekranın sağ sütunu ve telefon).

### Ölçülmeyen eski parçalar

Bunlar ölçülmedi, "geçti" denmez: tam ekran belge (Dilim 32), yükleme formunun kalanı (31), yeniden gönderme penceresi (30), palet (38). "Kayıtlı belgeyi aç" bağı formun içinde olduğu hâlde ölçüldü.

`equations.tsx`, `pane.tsx`, `pane-side.tsx`, `precheck.tsx`, `keys/` içindeki "DESIGN §" atıfları arşivdeki Eşik metnini gösterir; o parçalar kendi dilimlerinde geçer (32, 33, 38).

### Ana JS parçası (L185)

- Sonra (P7, `npm run check` içindeki `vite build`): 590,59 kB (gzip 178,57 kB).
- Önce: bu koşuda `main` derlenmedi, ölçülmedi. Depoda yazılı son değer 525.762 B'dir (`eef8647`, Dilim 27 planı); Dilim 28'i içermez.
- Vite'ın 500 kB uyarısı sürer (#93).
- `main` alındıktan sonra (Yönetim ile birlikte, aynı komut): 613,78 kB (gzip 185,38 kB).

### `main` alınırken

- Masa şeridi ile Yönetim şeridi aynı `.sv-menu` sınıfını farklı kutular için kullanıyordu; Masa'nınki `.sv-drop` oldu (`tests/savak-layer.test.ts` iki tarafın sınıf adlarını ayrı tutar).
- İki hesap menüsü ayrı kaldı (`desk/desk-strip.tsx`, `ui/savak-shell.tsx`). Tek bileşene indirmek bu dilimin işi değildir; issue olarak açılır.

## Geçici seçimler

Eleştirmenin önerisidir; ürün sahibi henüz onaylamadı. Dayanak: ürün sahibinin 2027-01-01 kaydı (cevap gelmezse eleştirmenin önerisiyle ilerlenir).

- Bu aydan (ve bu haftadan) önce reddedilen ya da elden çıkarılan belge nerede bulunur? → Listede ve aramada yok; yalnız kendi adresiyle ya da "Kayıtlı belgeyi aç" bağıyla açılır. Aranıp bulunamaması Yakup'a açık soru olarak kalır. (Tasarımın yazılı kuralı budur; kayıt silinmez, yalnız günlük listede yer kaplamaz ve istenirse sonradan aramaya eklenir.)
- Yeni Belge sayfası (Dilim 32) gelene kadar "Belgeyi aç" neyi açar? → Bugünkü belge bölmesini tam ekran açar. (Düzeltme ve yeniden gönderme bugün orada yapılıyor; bağ olmazsa operatör bu işleri yapamaz.)
- Karantinadaki ve mükerrer belgelerde hangi cümleler yazsın: yeni tasarımınkiler mi, bugünküler mi? → Plandaki tablo: tasarımın sözleri, okunamayan e-Fatura'da "Tedarikçiden düzeltilmiş e-Fatura isteyin." (Tasarımın cümleleri daha kısa ve açık; tek fark, dilimin ölçütünün açıkça istediği cümledir.)
- İşi henüz satırın içinde yapılamayan belgede (düzeltme, karşılaştırma, yeniden gönderme, yeniden yükleme) açılan satırda ne dursun? → Yalnız "Belgeyi aç" bağı; iş tam ekranda yapılır. Elden çıkarma, yapılabilen belgede satırda durur. (Çalışmayan ya da başka iş yapan bir düğme operatörü yanıltır; asıl düğmeler 30 ve 31. dilimlerde gelir.)
- Bütçesi girilmemiş belgenin cümlesinde departmanın adı yazsın mı? → "Departmanın Aralık bütçesi girilmedi. Bütçeyi Finans girer; girilince sunulur." Ay, belgenin ayıdır. (Departman adları serbest yazıldığı için ek yanlış çıkabilir; ad zaten aynı satırda görünüyor.)
- Onay süresi dolan belgede "Onay süresi … doldu." cümlesindeki saat nereden gelsin? → Belgenin geçmişindeki son "süresi doldu" kaydından. Kayıt yoksa cümle saatsiz yazar: "Onay süresi doldu." (Sunucuyu değiştirmeden doğruya en yakın saati verir; sistem dolmayı sonradan fark ettiyse biraz geç görünebilir.)
- Belge elden çıkarılırken sunucudan yanıt gelmezse hangi cümle yazsın? → Kendi cümlesi: "Sunucudan yanıt gelmedi; belge elden çıkarılmış olabilir. Listeyi yenileyin." (Ortak cümle bu işte yanlış bilgi verir; operatör belgenin onaya gittiğini sanır.)
- Mükerrer sayılan belgenin eşi bulunamıyorsa ne yazsın? → "Kayıtlı belge bulunamadı." e-Fatura'da ardından "Bu belge yalnız elden çıkarılır." yazar. (Sistem bilmediği bir eşi varmış gibi göstermez ve operatöre ne yapabileceğini söyler.)
- Adresiyle açılan eski belge yüklenemezse ya da departmanı bilinmiyorsa ne yazsın? → "Belge alınamadı." ve "Yeniden dene"; departman yerinde "—". (Sorun tek belgededir, listenin tamamında değil; çizgi de bilginin olmadığını dürüstçe gösterir.)
- Bir belge elden çıkarılınca sıradaki iş kendiliğinden açılsın mı? → Evet, sıradaki iş açılır; iş kalmadıysa hiçbir satır açılmaz. "Elden çıkarıldı; belge Kapandı'da duruyor." yine görünür. Onaya sunmada açılmaz, çünkü link kopyalanana kadar satır yerinde durur. (Tasarım böyle çalışıyor ve operatör her seferinde listeden yeni satır aramıyor.)
- Yeni Masa, telefon tasarımı (Dilim 39) gelene kadar telefonda nasıl görünsün? → Tek sütunlu sade hâli çalışır: sayfa yana kaymaz, satır açılır, sunma ve link kullanılabilir. Telefona özel düzen 39'da gelir. (İki ayrı Masa'yı birlikte yaşatmak gereksiz iş ve hata çıkarır; yeni sürüm zaten üretime henüz çıkmıyor.)
