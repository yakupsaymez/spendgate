# Savak arayüz tasarımı

Bu dosya arayüz tasarımının depodaki kaynağıdır (ADR-0022 §1). Şema, sözleşmeler, ADR'ler ve `docs/PRODUCT.md` bu dosyanın üstündedir. Ayrıntı ve örnek, depo dışındaki "Entegrasyona hazır" tuvalinin levhalarındadır.

**Koddaki "DESIGN §" atıfları, o ekran Savak'a geçene kadar arşivdeki Eşik metnini gösterir:** `docs/archive/DESIGN-esik-v4.md`. Bu dosyanın bölüm numaraları o atıflarla ilgisizdir. Bir ekran geçtiğinde atıfı aynı dilimde yenilenir.

Uygulama yerleri: token'lar `src/client/tokens.css`, Savak bileşenleri ayrı adla `src/client/ui/`, ekranlar `src/client/screens/`. `screens/screens.css` donmuştur ve Dilim 42'de silinir; Savak ekranının stili kendi klasöründeki `.css` dosyasında, `savak` katmanındadır. Katman sırası: `reset, base, primitives, screens, savak`.

**Tuval sürümü:** "Entegrasyona hazır" `1798131838-10bd`, 113 levha, 28 ortak kural. Tasarım bu sürümde donduruldu. Kaynak yalnız bu tuval ve notlarıdır; "Son hâller" arşivdir, "Çalışma" boştur. Tuvalin sürümü bununla aynı değilse ve ek not gelmemişse uygulanmaz, sorulur (ADR-0022 §1).

Notların tamamı ve ölçüler Ek Not 2 sürümünden (`1798117715-7a9d`) okundu. Sonraki farklar ek notlardan işlendi: Ek Not 3 (telefonda Bütçe ve Yönetim adresi), Ek Not 4 (düğme boyları, 40 px kuralı, eşikler, dövizli tutar), Ek Not 5 (düğme boylarının son hâli, "Yeniden dene", kapalı dönem notu, makbuzların adım şeridi). Telefonda Bütçe'nin stil dosyası okunmadı.

---

## 1. Geçiş tablosu

Bir ekran kendi dilimi birleşince bu dosyaya uyar. O ana kadar o ekranda arşivdeki Eşik metni geçerlidir. Tablo Dilim 42'de kalkar.

| Ekran | Dilim | Bu dosyada |
|---|---|---|
| Giriş, yeni üst şerit | 25 | §8.1, §9.1 |
| Onaycı, masaüstü | 27 | §9.2 |
| Onaycı, telefon; yeni sekmedeki fatura hata sayfası | 28 | §10.2, §10.6 |
| Masa: liste | 29 | §9.3 |
| Masa: satırdaki işler | 30 | §9.4 |
| Yükleme | 31 | §9.5 |
| Belge: sayfa | 32 | §9.6 |
| Belge: düzeltme | 33 | §9.7 |
| Bütçe: grafik ve defter | 35 | §9.8 |
| Bütçe: bütçe, dönem kapatma, ters kayıt | 36 | §9.9 |
| Yönetim | 37 | §9.10 |
| Klavye yardımı ve palet | 38 | §9.11 |
| Telefon: Masa ve yükleme | 39 | §10.3, §10.4 |
| Telefon: Belge ve fatura | 40 | §10.5, §10.6 |
| Telefon: Bütçe, arama, hesap menüsü | 41 | §10.7, §10.8 |

"Onaycı, telefon" satırına not: onaycının yeni sayfası 767 px ve altında da 27'de açılır; sade tek sütundur, kararlar çalışır, yatay kaymaz. Telefon levhasına (§10.2) 28'de uyar (ADR-0028 §2).

Yeni üst şerit yalnız Savak'a geçmiş sayfalarda görünür. Geçmemiş sayfa eski üst çubuğunu korur; ürün adı onda da 25'te değişir (ADR-0023 §2).

---

## 2. Karar özeti

| Konu | Karar |
|---|---|
| Ürün adı | Savak |
| Tema | Tek tema, açık. Koyu tema yoktur. |
| Yazı | Barlow Semi Condensed (gövde), Chivo Mono (kod), Zilla Slab (logo) |
| Renk | Mürekkep ve taş zemin; dört anlam rengi (§4) |
| Yerleşim | Gruplar ve yerinde açılan satır; Belge ayrı sayfadır |
| Teyit | Yerinde; ortada pencere yalnız §8.4'teki yerlerde |
| Sonuç | Yerinde; ayrı bildirim (toast) yok |
| Genişlik | 767'ye kadar telefon, 768–1199 tek sütun, 1200 ve üstü iki sütun |

---

## 3. Yazı

| Rol | Yazı tipi | Ağırlık |
|---|---|---|
| Gövde | Barlow Semi Condensed | 400, 500, 600 |
| Kod: VKN/TCKN, fatura no, onay linki | Chivo Mono | 400, 500 |
| Logo | Zilla Slab | 600 |

- Temel boy 15 px, satır yüksekliği 1,35. Rakamlar tablo genişliğindedir (`tabular-nums lining-nums`).
- En kalın yazı 600'dür; 700 kullanılmaz. `font-synthesis: none`: tarayıcı sahte kalın ya da eğik üretmez.
- Yazı dosyaları depodadır; CDN'e istek gitmez. Türkçe harfler, `₺ − ≤ ≠` ve tablo rakamları alt küme dosyasında ölçülür (`tests/client-fonts.test.ts`).
- **Oklar (`←`, `→`) yazı değil çizimdir:** gövde ve kod yazı tipinin kaynağında yoktur. SVG çizilir, sistem yazı tipine düşülmez (ADR-0025 §1).

**Ölçek:** 12 · 12,5 · 13 · 13,5 · 14 · 14,5 · 15 · 16 · 17 · 19 · 22 px. Levhayla farkı: 15,5 px 15'e, 20 px 19'a, 21 ve 26 px 22'ye yazılır. 14,5 px'in token'ı `--fs-note`'tur. Levhada geçen başka bir boy ölçeğe eklenmez, en yakınına yazılır; 24 px de 22'ye. Tek istisna onaycının büyük tutarıdır: **34 px**, `--fs-amount`; başka yerde kullanılmaz (ADR-0028 §1).

---

## 4. Renk

Token'lar `src/client/tokens.css`'tedir ve `--sv-` ile başlar; Eşik token'larıyla çakışmaz.

| Rol | Tuvaldeki ad | Token | Değer |
|---|---|---|---|
| Zemin | `--zemin` | `--sv-ground` | `#D8D6CD` |
| Yüzey, ikinci yüzey | `--yuzey`, `--yuzey-2` | `--sv-surface`, `--sv-surface-2` | `#F2F1EB`, `#C9C7BD` |
| Metin, ikinci metin | `--metin`, `--metin-2` | `--sv-ink`, `--sv-ink-2` | `#171B1D`, `#474D50` |
| Çizgi, güçlü çizgi | `--cizgi`, `--cizgi-guclu` | `--sv-line`, `--sv-line-strong` | `#B4B2A8`, `#6A6F71` |
| Mürekkep ve üstündeki yazı | `--demir`, `--demir-ustu` | `--sv-iron`, `--sv-on-iron` | `#2A2F32`, `#F2F1EB` |
| Üst şeridin zemini | `--metin` | `--sv-strip` | `#171B1D` |
| Geçen (yeşil) ve zemini | `--d-gecen`, `--d-gecen-zemin` | `--sv-pass`, `--sv-pass-ground` | `#1F4D3F`, `#C9D6CB` |
| Duran (kiremit) ve zemini | `--d-duran`, `--d-duran-zemin` | `--sv-stop`, `--sv-stop-ground` | `#853F23`, `#E4CFC2` |
| Elle düzeltilen (pirinç) ve zemini | `--d-el`, `--d-el-zemin` | `--sv-hand`, `--sv-hand-ground` | `#6B5210`, `#E3D5A8` |
| Odak | `--odak` | `--sv-focus` | `#1F4D3F` |
| Henüz olmamış (arduvaz) | adı yok | `--sv-pending` | `#8FA3B3` |
| Ayraç, "bu belge" | adı yok | `--sv-brace` | `#536F86` |
| Örtü: telefonda pencerenin arkası (§10.2) | adı yok | `--sv-veil` | `--sv-ink`'in %58'i |

- Notlarda ve bu dosyada geçen **"kırmızı nokta"** stilde kiremittir (`--d-duran`). Ayrı bir kırmızı yoktur.
- **Arduvaz** yalnız "henüz olmamış" demektir: onay bekleyen ya da denenen tutar. Onay bekleyen için pirinç kullanılmaz.
- **Kiremit** bütçe çubuğunda yalnız sınırın ötesindeki eksik parçadadır.
- Renkli düğme yoktur (§8.2).

### 4.1 Ölçülmüş karşıtlık

Oranlar WCAG 2 formülüyle yukarıdaki değerlerden hesaplandı.

| Yazı ya da şekil | Zeminde | Yüzeyde | İkinci yüzeyde |
|---|---|---|---|
| Metin | 11,91 | 15,32 | 10,23 |
| İkinci metin | 5,90 | 7,59 | 5,07 |
| Güçlü çizgi | 3,50 | 4,50 | 3,00 |
| Çizgi | 1,46 | 1,88 | 1,25 |
| Geçen | 6,58 | 8,47 | 5,65 |
| Duran | 5,28 | 6,79 | 4,53 |
| Elle düzeltilen | 5,08 | 6,54 | 4,36 |
| Ayraç | 3,62 | 4,66 | 3,11 |
| Arduvaz | 1,79 | 2,30 | 1,54 |

Kendi zemininde: geçen 6,37, duran 5,12, elle düzeltilen 5,05; mürekkep üstündeki yazı 11,96.

- Elle düzeltilen rengi ikinci yüzeyde 4,36'dır; küçük yazı için aranan 4,5'in altında kalır. Böyle bir kullanım gerekirse tasarıma sorulur.
- Arduvazın ve ince çizginin karşıtlığı düşüktür. **Anlam yalnız renge bırakılmaz:** arduvaz parçanın anlamı yanındaki yazıda da okunur. Yetmezse tasarıma dönülür (Dilim 29).

---

## 5. Boşluk, köşe, çizgi

- **Boşluk** `--sp-*` ölçeğinden seçilir. Ölçekte olmayan değer eklenmez, en yakınına yazılır: 26 px 24'e, 30 px 28'e, 1,5 px 2'ye, 80 px 72'ye (ADR-0025 §4, §7).
- **Köşe** 2 px'tir; alanın köşesi 0'dır (ADR-0025 §3).
- **Kenarlık** 1,5 px'tir: menüde ve pencerede mürekkep; alanda ve seçicide güçlü çizgi. Hatalı alanın kenarlığı 2 px kiremittir.
- **Açılan satırın** solunda 3 px mürekkep dikey çizgi durur (§7, kural 14).
- **Odak** 2 px'lik çizgidir. Alanda kenarlığın yerine geçer, ikinci çizgi olarak eklenmez (§7, kural 15). Düğmede 2 px dışarıdadır (ADR-0025 §5).
- Damga ve mühürdeki çift çerçeve damga biçimidir, çizgi kuralının dışındadır.

---

## 6. Genişlikler

### 6.1 Düzen eşikleri

| Genişlik | Düzen |
|---|---|
| 767 px'e kadar | Telefon (§10) |
| 768–1199 px | Tek sütun |
| 1200 px ve üstü | İki sütun |

- Sayfa düzenini yalnız bu iki eşik değiştirir: 768 ve 1200.
- **İçerik sığdırma ayarları** düzen eşiği değildir: 900, 927,98 ve 1429,98 px tablo ve satır sığdırır; 560, 374 ve 359,98 px telefonda düğme ve sütun ayarıdır.
- 768'de kalem ve defter tabloları taşmaz. 320 px'ten başlayarak hiçbir genişlikte sayfa yatay kaymaz.

### 6.2 Dokunma alt sınırları

- 768–1199 px'te dokunulan her şey en az **40 px**'tir: düğme, bağ, menü satırı, şeritteki "Ara", aralık seçicisi, basınca düzeltilen değer. Bu genişlik tablet de olabilir.
- Düzeltilen değerin dokunma alanı üstündeki adı da kaplar; görünüşü değişmez.
- Telefonda dokunulan her şey en az **44 px**'tir.
- Dokunma alanları birbirine binmez.
- Telefonda giriş alanı 48 px boyunda, yazısı 16 px'tir: daha küçük yazıda iPhone sayfayı büyütür.

### 6.3 Düğme boyları

| Genişlik | Boy |
|---|---|
| 1200 px ve üstü | Normal **34 px**, küçük **26 px** |
| 768–1199 px | Dokunulan her şey en az **40 px** |
| Telefon | Ana eylemler, teyit düğmeleri, "Yeniden dene" ve giriş alanları **48 px**; araç düğmeleri (Kapat, +, −, Sığdır), sayfa düğmeleri (‹ Önceki, Sonraki ›) ve "Belge yükle" en az **44 px** |

- **Küçük düğme** yalnız şunlardır: "Hesaplananı yaz", yükleme formundaki "Dosya seç" ve "Değiştir", başlıktaki "Kapat". Öteki bütün düğmeler normaldir; Bütçe'deki "Değiştir…" ve paletteki "Yeniden dene" de.
- **"Yeniden dene"** her yerde koyudur; telefonda yazısı 16 px'tir.
- **İstisna:** Giriş'in ve onaycının karar düğmeleri 768 px ve üstünde **44 px**, telefonda **52 px**'tir. Onaycının teyit adımındaki "Vazgeç" de 768 px ve üstünde 44 px, telefonda 52 px'tir (ADR-0028 §7). Tuvaldeki kural 8 bu istisna için "1200 ve üstünde 44 px" der; Ek Not 5 esastır.
- 34 ve 26 eylem düğmeleri içindir. Şerit, menü satırı, sekme gibi seçiciler ve açılır başlıklar 1200 px ve üstünde levhadaki ölçüsünde kalır.
- Boylar ortak bileşende tek yerden gelir (Dilim 25).

---

## 7. Ortak kurallar

Numaralar tuvaldeki "ortak-kurallar" notunun numaralarıdır. 7 ve 25 tasarımcının iç usulüdür, kod işi yoktur.

**Bilgi**
- **1.** Satırda yalnız eylemin adı durur. Yanına süre, kural, açıklama yazılmaz.
- **2.** Ek bilgi yalnız tıklayınca, o eylemin yerinde açılır.
- **3.** Açık ayrıntıda her bilgi bir kez geçer. Satırda ya da grup başlığında görünen durum, süre, tutar, ad yeniden yazılmaz.
- **4.** Uyarı tek kısa cümledir. İstisna: ticari fatura uyarısı iki satırdır, hep görünür (§11.3).
- **6.** Bir öğe için verilen karar, o öğenin geçtiği bütün sayfalarda geçerlidir.
- **10.** Durum adı tekrar edilmez: grup başlığından ve satır başındaki işaretten bellidir. Yalnız başlığın görünmediği yerde yazılır (tek başına açılan Belge, gruplanmamış liste). Grubun söylemediği bilgi kalır: alt tür, sorun, yapılacak iş, sonuç, sebep.
- **11.** Satırın altındaki kısa bilgi okunur koyulukta durur. Kalıp: önce sonuç ya da sebep, sonra kim.

**Uyarı ve düğme**
- **5, 9.** Uyarının tek biçimi vardır: kırmızı noktalı cümle, her sayfada aynı yerde. Teyit sorusunda nokta olmaz; nokta yalnız gerçek uyarıdadır, örneğin "Geri alınamaz"da.
- **8.** Aynı türden düğme her sayfada aynı renk, biçim ve boydadır (§6.3).
- **13.** Yan yana düğmelerde ana eylem mürekkep, öteki açıktır. Üçlüde ana eylem mürekkep, öteki ikisi açıktır; üçüncü kademe yoktur. Tek duran eylem düğmesi mürekkeptir. Yıkıcı teyitte (Reddet, Elden çıkar, Ters kayıt) ana eylem mürekkep kalır, yanında "Geri alınamaz" durur. Araç düğmelerine (Önceki/Sonraki, yakınlaştırma) uygulanmaz.
- **17.** Veriyi değiştiren eylem düğmedir; yalnız başka bir yeri açan eylem bağlantıdır (Belgeyi aç, Faturayı göster). Vazgeç açık düğmedir. Bölme başlığındaki Kapat küçük açık düğmedir.

**Grup ve satır**
- **12.** Her grup başlığına basınca açılıp kapanır. Yalnız en acil grup açık gelir. İki istisna: Kapandı'da Bugün seçiliyken gruplar açık gelir; "Onayda" kapalıyken de 12 saatten az kalan belge görünür.
- **14.** Açılan alanın zemini her yerde aynı krem zemindir, beyaz olmaz. Açılan belge satırının solunda kalın mürekkep dikey çizgi durur; grup başlığına, düğmeye, bağlantıya, sekmeye konmaz.
- **15.** Hiçbir çizgi çift, kesik ya da üst üste görünmez. Adım şeridinde de çizgi düzdür; gelinmeyen adım soluktur. Dosya kutusu düz çizgilidir; dosya üzerine sürüklenince çizgi koyulaşır.
- **16.** Yalnız bir düğme için ayrı boş alan açılmaz. Ayrıntı alanı ancak gösterilecek içerik varsa açılır.

**Kaydetme ve bekleme**
- **18.** Kontrol kapısı geçmiyorsa ana eylem "Kaydet"tir, onaya sunma kapalıdır. Kapı geçiyorsa tek düğme "Kaydet ve onaya sun"dur; "Yalnız kaydet" yoktur.
- **19.** Sonuç satırın ya da alanın içinde görünür.
- **20.** İş sürerken ana düğme, Vazgeç ve Esc kapalıdır; gönderilen istek durdurulamaz. Yanında kısa bir satır durur ("Gönderiliyor…"). Yüklemede yalnız form kilitlenir.
- **26.** Kaydedilmemiş değer varken sayfadan ayrılmak sorar: "Yazılanlar silinsin mi?", "Sil ve çık" ve dönüş düğmesi. Masa ve Belge'de soru yerinde, Bütçe ve Yönetim'de ortadaki penceredir. Sekmeyi kapatırken ve yenilerken tarayıcının kendi uyarısı çıkar. Süren yükleme kaydedilmemiş değer sayılmaz; Savak içinde sayfa değiştirmek ve "Çıkış yap" sormaz, yalnız sekme kapatma ve yenileme uyarır.

**Geçmiş ve grafik**
- **21.** Geçmiş'te her olay tek satırdır: olay · tarih saat · tutar · kime ya da kim. Örnek: "Onaya sunuldu · 15.12 10:26 · 13.260,00 · asıl onaycıya". Ulaşmayan e-posta olay değildir, belgenin durumunda yazar.
- **22.** Arduvaz yalnız "deneme / henüz olmamış" rengidir (§4).
- **23.** Ayraç, çubukta "bu belge" parçasını gösteren, uçları kıvrık 1,5 px çizgidir; çubuğun altında durur, üstünde yazı olmaz. Tutar, parçanın üzerine gelince ya da basınca görünür.
- **24.** Grafikte ve sonuç yazısında kısa tutar ("653 bin", "3,5 milyon"); tamı üzerine gelince ya da basınca. Döküm, defter, kalem tablosu, belge başlığı ve tutar girilen alanlar tam tutarla kalır.

**Dönüş ve onay linki.** Bu iki kural masaüstünde de telefonda da geçerlidir.
- **27.** Kapanmış belgeden Masa'ya dönünce Kapandı seçicisi o belgeyi gösterecek en dar aralığa geçer (Bugün, Bu hafta, Bu ay); seçili aralık zaten gösteriyorsa değişmez. Geçicidir, hatırlanan seçim değişmez. Belge'den "← Masa" cümlesi satırın hangi grupta, kapanmışsa hangi aralıkta açılacağını söyler. Bu aydan önce kapanan belge Masa'da yoktur, aramada da çıkmaz.
- **28.** Onay linki kopyalanmadan arama ya da palet açılmaz, "Çıkış yap" çalışmaz; odak "Linki kopyala"ya gider ve düğme ekranda görünür. Dil değiştirmek serbesttir.

---

## 8. Bileşenler

### 8.1 Üst şerit
- Zemini `#171B1D`'dir (`--sv-strip`), düğmenin mürekkebi değildir; içindeki odak çizgisi açık renktir (ADR-0025 §2). Logo, sayfalar, Masa'da dönem seçici, arama ve hesap menüsü buradadır; yerleşimi levhadan alınır.
- OPERATOR'da Masa; FINANCE'te Bütçe ve Yönetim durur. Finans Masa'yı görmez.
- Dil seçici Giriş'te ve Onaycı'da şeridin sağ ucundadır: "Türkçe · English". Bu sayfalarda palet yoktur.
- Şeritten önce "İçeriğe geç" / "Skip to content" bağı vardır; yalnız klavye odağı alınca görünür. Levhada çizilmemiştir (ürün sahibi, 2026-12-26).
- Arama kutusunda kısayol yazar; Mac'te ⌘ ile (⌘ K). Masa ve Belge'de "Ara"nın üzerine gelince "Belge, VKN, fatura no ara" çıkar.

### 8.2 Düğme
- İki kademe vardır: mürekkep (ana) ve açık (ikincil). Beyaz ya da renkli istisna yoktur.
- Kısa satır düğmelerle tek satıra sığmıyorsa düğmelerin üstüne alınır; düğmeler tek satırda kalır.
- "Yeniden dene" her yerde mürekkeptir.
- Boyu: §6.3.

### 8.3 Alan
- Alan hatası alanın altında, yalnız ana düğmeye basınca yazar; odak ilk hatalı alana gider, alan düzeltilince uyarı kalkar.
- Odaklanan alanda tek çizgi vardır.
- Alan hatası `role="alert"` taşımaz; alanına `aria-describedby` ve `aria-invalid` ile bağlanır. `alert` yalnız üst bildirimdedir. Levhada alan hataları da `alert`'tir (ürün sahibi, 2026-12-26).
- Giriş'in alanları `username` ve `current-password` olarak işaretlidir; levhadaki `autocomplete="off"` uygulanmaz (ADR-0025 §9).
- Değişen değerin altında "okunan 2.094,00" durur; elle değişen "elle düzeltildi", kaydedilmemişse "elle düzeltildi, kaydedilmedi" yazar.

### 8.4 Teyit
- Teyit yerindedir: soru ve sonuç üstte, düğmeler altta tek satırda. İlk odak Vazgeç'tedir, Esc vazgeçer; iş sürerken Esc kapalıdır.
- Pencere yalnız şuralardadır: telefonda onaycının kararı (alttan açılır); Bütçe ve Yönetim'de ayrılma sorusu, palette kaydedilmemiş değer sorusu (ortada).
- Teyit açılınca altındaki satırlar aşağı inebilir. Teyit açıkken sonuç ya da hata cümlesi gelince düğmeler yer değiştirmez; yer yalnız o cümle için baştan ayrılır (ADR-0028 §6).

### 8.5 Grup listesi
- Masaüstünde grupta 5 satır görünür; gerisi kutunun içinde satır satır kayar. Altında "9 belgenin 5'i görünüyor; kaydırın." yazar. En acil satır üsttedir.
- Açılan satır kutunun dışına çıkar ve bütün görünür; ikinci bir kaydırmaya girmez.
- Telefonda kutu içi kaydırma yoktur (§10.3).

### 8.6 Bütçe çubuğu
- İşlenen koyu ya da gri, onay bekleyen arduvaz, kalan boştur. %80 ve üstü işlenen satır koyudur.
- "Kalan" tek anlamdadır: bütçe − deftere işlenen − onay bekleyen.
- Yazısı sağda, ayrılı yerdedir. Bütçenin iki katına kadar ölçeklidir; fazlasında eksik parça kesik işaretiyle kısalır. Bütçe sınırı ve eksik tutar hep okunur.
- Bütçe 0 ise çubuk yoktur: "Aralık bütçesi 0,00." Bütçe hiç girilmemişse "Aralık bütçesi girilmedi." 0 geçerli bir bütçedir.
- Genişlik yüzde sınıflarıyla verilir (ADR-0022 §8).

### 8.7 Fatura bölmesi
- Çerçeve Savak'ındır. PDF'i tarayıcı gösterir: PDF'te yakınlaştırma ve sayfa sayısı yoktur. Görselde yakınlaştırma Savak'ındır.
- e-Fatura kendi alan görüntüleyicisiyle açılır; "Ham XML'i indir" bağlantısı vardır. XML olduğu gibi gösterilmez.
- "Tarayıcı bu PDF'i burada gösteremiyor." ve "Yeni sekmede aç" · "Fatura alınamadı." ve "Yeniden dene" · "Bu belgenin dosyası saklanmadı." · "Saklama süresi dolduğu için dosya kaldırıldı." Belgenin geri kalanı çalışmaya devam eder.
- Dosya bilgisi tür ve boyuttur: "PDF · 240 KB". Faturanın üstünde yer işaretlenmez.

### 8.8 Yükleniyor ve alınamadı
- Yükleniyor hâli tek kısa satırdır; iskelet çizgi yoktur.
- Yanıt gelmediğinde "gönderilemedi" denmez: işin yapılmış olabileceği yazar ve ana düğme sayfayı ya da listeyi yeniler.

---

## 9. Sayfa kararları

### 9.1 Giriş (Dilim 25)
- Form her genişlikte en çok 380 px'tir, ortadadır. Başlık 22 px, üst boşluk 72 px'tir (levhada 26 ve 80; ADR-0025 §7).
- Bildirim kiremit ve noktalıdır; "Şifreniz değişti; yeni şifreyle giriş yapın." ile "Hesabınız pasife alındı." yeşil ve noktasızdır.
- İstek başka bir adresten geldiği için engellenirse: "Bu istek engellendi; Savak'ı kendi adresinden açıp yeniden deneyin." / "This request was blocked; open Savak from its own address and try again." (ADR-0025 §6).
- Aynı anda tek bildirim vardır, alanların üstünde durur. Alan hatası varken üst bildirim görünmez.
- Dil değişince yazılmış e-posta ve bildirim kalır, bildirim yeni dile döner.
- Açılışta sunucuya ulaşılamazsa "Sunucuya ulaşılamadı.", beklenmeyen yanıtta "Beklenmeyen bir yanıt geldi."; ikisinde de "Yeniden dene", basınca "Açılıyor…". Deneme yine düşerse odak geri gelen düğmeye döner; kimse basmadan yenilenirse odak taşınmaz (levhada odak komutu yok).
- "Giriş yapılıyor…" satırının yeri baştan ayrılıdır; form oynamaz.
- Kendini pasife alan kişi "Hesabınız pasife alındı." / "Your account was deactivated." görür.

### 9.2 Onaycı (Dilim 27)
- Onaycı bütçe grafiği ve "Kalan" görmez; "Bütçeye sığıyor." okur. Klavye kısayolu ve palet yoktur.
- Teyit karar alanında yerindedir. Onayda "İlk karar kesindir.", rette "Geri alınamaz." ve "Reddederseniz tutar bütçeye geri döner." yazar.
- Teyit açılınca altındaki satırlar aşağı inebilir. Hata cümlesi gelince düğmeler oynamaz: en uzun cümlenin yeri baştan ayrılır (§8.4). Levhada yer ayrılmamıştır (ADR-0028 §6).
- Karar düğmelerinin altındaki satırın yeri baştan iki satırdır: süre dolunca rolün yerine geçen cümle iki satırdır ve gövdeyi oynatmaz. Levhada yer ayrılmamıştır (ADR-0028 §12).
- Yanıt gelmezse: "Sunucudan yanıt gelmedi; karar kaydedilmiş olabilir. Yeniden deneyin."; teyit ve Vazgeç açık kalır.
- Çok istekte: "Kısa sürede çok fazla deneme yapıldı. Birkaç dakika bekleyip yeniden deneyin."
- Süre sayfa açıkken dolarsa Onayla ve Reddet kapanır: "Onay süresi doldu; operatörden belgeyi yeniden onaya sunmasını isteyin." "Faturayı göster" kalkar, açık fatura kapanır. Fatura kapalıyken her genişlikte, 1200 ve üstünde açıkken de öteki satırlar oynamaz; 768–1199'da açık fatura kapanınca altındakiler yukarı çıkar (ADR-0028 §3). 1200 ve üstünde kapanan faturanın sütunu ve solundaki çizgi boş kalır; "Kapat"a basılınca sütun kalkar.
- Karar isteğine yanıt gelmediyse süre dolsa da teyit ve cümlesi açık kalır, düğmesi yeniden dener. Vazgeç'e basılınca ya da başka bir hata gelince süre kuralı işler. Süre dolunca kalkan ya da kapanan şey (teyit, Onayla, Reddet, "Faturayı göster", açık fatura ve içindeki düğmeler) odağı taşıyorsa odak süre cümlesine gider, sayfa kaymaz; odak başka yerdeyse yerinde kalır (ADR-0028 §14).
- Makbuzda, geçersiz link sayfasında ve süre dolduktan sonra fatura bağı yoktur: eski link faturayı da açmaz.
- Makbuzların adım şeridinde de "Yüklendi" yoktur (§9.6).
- "(İstanbul)" bir kez yazar: kararda "Son karar 17.12 21:53 (İstanbul)", makbuzda karar damgasında.
- 768–1199'da fatura kararın altında tam genişlikte, 1200 ve üstünde yandadır. PDF ve görsel 1200 ve üstünde açık, altında kapalı gelir; e-Fatura hep kapalı gelir (ADR-0028 §5).
- Görselde −, +, "Sığdır", Ctrl ya da Cmd ile tekerlek ve sürükleme vardır. Yakınlaştırma yedi sabit basamaktır: %100, 125, 150, 200, 250, 300, 400. Levhada her basamak 1,25 katıdır (ADR-0028 §5).
- Görselin düğmeleri başlığın altında kendi satırındadır: −, yüzde ("%150", İngilizcede "150%"), +, "Sığdır". Boyları 34 / 40 / 44 px'tir (§6.3, araç), − ve + karedir. Satır görsel yüklenirken de durur (telefonda görselle birlikte gelir, §10.6); dosya alınamazsa kalkar. %100'de − ile "Sığdır", %400'de + soluktur ama odağı tutar (`aria-disabled`).
- %100, 768 px ve üstünde pencerenin iç eni ile 640 px'in küçüğüdür; telefonda görselin tamamıdır: pencerenin enine ve boyuna birlikte sığar, en çok 640 px enindedir, ortada durur (ADR-0030 §6). 1200 ve üstünde pencere 210 / 297 oranındadır: kısa ya da yatay görsel üstte durur, altı `--sv-surface-2`'dir; uzun görsel içinde kayar. 768–1199'da pencere 560 px'tir; telefonda görüntüleyicinin başlığından ve düğmelerinden kalan yeri doldurur (§10.6).
- Farenin bir çentiği bir basamaktır; izleme yüzeyinin küçük olayları birikir. İmlecin altındaki yer, düğmelerde pencerenin ortası, pencere kaydıkça yerinde kalır. Sürükleme yalnız %100'ün üstünde ve farenin sol tuşuyladır.
- Onaycı adı yoktur; e-posta, damgada rol yazar. Karar sayfasında, düğmelerin altında "Rolünüz: asıl onaycı." ya da "Rolünüz: yedek onaycı." durur; makbuzda bu cümle yoktur, rolü damga söyler (ADR-0028 §12). İngilizcesi "primary approver" ve "backup approver".
- Kaynak satırı "e-Fatura · ticari · satış" biçimindedir (temel ya da ticari; satış ya da tevkifat). İngilizcesi "e-Invoice · commercial · sale" (basic, commercial; sale, withholding). KDV'li tutarın adı "KDV dahil toplam"dır (ADR-0028 §4).
- Satır iskontosu olan kalemin alt satırında "iskonto 100,00" yazar, yoksa hiçbir şey çizilmez (ADR-0028 §13). Tevkifatlı kalemde "tevkifat 9/10" yazar. Kimliğin adı "VKN" ya da "TCKN", imzalayanınki "İmzalayan VKN" ya da "İmzalayan TCKN"dir (§11.2).
- Düzeltme geçmişinin başlığı sayıyı yazar: "Elle düzeltildi: 3 alan". e-Fatura'da yalnız departman değişebilir: "Departman değiştirildi".
- Tedarikçinin adı okunamadıysa başlıkta fatura no durur, aşağıda yinelenmez.
- Makbuzda iki damga (SUNULDU; ONAYLANDI ya da REDDEDİLDİ) ve üç adımlı şerit vardır. Onayda tutar "… deftere işlendi.", rette "… bütçeye geri döndü." cümlesindedir.
- Ticari fatura uyarısı kararda, makbuzlarda ve e-Fatura bölmesinde görünür (§11.3).
- Geçersiz link ile bulunamayan link iki ayrı sayfadır; metinleri: §11.3.

### 9.3 Masa: liste (Dilim 29)
- Üç bölüm vardır: Sizde, Başkasında, Kapandı. 768–1199'da alt alta, 1200'de iki sütun. Belge sayacı yalnız Sizde'yi sayar.
- Grup adları: "Onayda", "E-posta ulaşmadı", "Süresi doldu", "Karantina" (yalnız elle düzeltilebilen belgeler), "Düzeltilemeyenler" / "Cannot be corrected", "Sunulamayanlar" / "Cannot be submitted". Hangi grubun hangi bölümde durduğu levhadan alınır.
- "Okunuyor" satırı yoktur; belge okuma bitince oluşur.
- Kapandı seçicisi Bugün / Bu hafta / Bu ay'dır; varsayılan Bugün, tarayıcıda hatırlanır. Hafta pazartesi başlar. Saat kapanış saatidir.
- Dönem faturanın ayıdır, Kapandı seçicisi kapanış gününe bakar; ikisi birlikte süzer. Dönem "Tüm dönemler" ile açılır. Ay seçilince tarihi okunamayan açık iş gizleniyorsa tek satır söyler: "Tarihi okunamayan 3 açık iş bu ayda görünmüyor." Yanında "Tüm dönemler".
- "Sunulursa X kalır" denir; "onaylanırsa" denmez, çünkü tutar sunulunca ayrılır.
- Sunmayı engelleyen dört neden: bütçe yetmiyor, bütçe girilmemiş, dönem kapalı, departman arşivli.
- Sunmadan önce onaycı adresi görünmez: "Onay e-postası departman onaycısına gider."
- Onay linki satırın içinde, bir kez gösterilir. "Yalnız bir kez gösterilir; kopyalamadan kapatılamaz." Kopyalanana kadar satır kapanmaz, başka satır açılmaz. Kopyalama başarısız olursa "Kopyalanamadı; linki seçip elle kopyalayın."; elle kopyalama da kilidi açar.
- E-posta ulaşmadıysa kime ulaşmadığı ve neden yazar: "Asıl onaycıya ulaşmadı: alıcı adresi reddedildi."
- Desteklenmeyen içerik tek cümle ve sebep listesidir; değeri varsa yanında yazar ("KDV oranı: %18"). Tek çıkış Elden çıkar.
- Dövizli belge "Düzeltilemeyenler"dedir, sebebi "Para birimi: USD"dir. Tutarı kendi para birimiyle yazılır (§11.1); bu grubun toplamı yazılmaz.
- Geçerli imza Masa'da yazılmaz; "TEST KÖKÜ" ve imza sorunu görünür.
- Aşağıdakiler geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı:
  - "Belgeyi aç" bugünkü belge görünümünü tam ekran açar (Dilim 32'ye kadar).
  - İşi henüz satırda yapılamayan belgede açılan satırda yalnız "Belgeyi aç" durur.
  - Bu aydan ve bu haftadan önce kapanan belge listede ve aramada yoktur; yalnız adresiyle açılır.
  - Süresi dolan belgede saat, son "süresi doldu" kaydındandır; kayıt yoksa saat yazılmaz.
  - Kayıtlı belgesi bulunamayan mükerrer PDF'te "Düzelt", e-Fatura'da "Elden çıkar" yazar.
  - Adresiyle açılan belge alınamazsa "Belge alınamadı." ve "Yeniden dene"; departmanı bilinmiyorsa "—" yazar.
  - Okunamayan e-Fatura'da "e-Fatura'nın alanları okunamadı. Tedarikçiden düzeltilmiş e-Fatura isteyin." yazar.
  - Mükerrerde kayıtlı belge bulunamazsa "Kayıtlı belge bulunamadı."; e-Fatura'da ardından "Bu belge yalnız elden çıkarılır."
  - Karantina ve mükerrer belgelerde tasarımın cümleleri yazar; tek fark okunamayan e-Fatura cümlesidir.
  - Bütçesi girilmemiş belgede cümle departman adını yazmaz: "Departmanın Aralık bütçesi girilmedi. Bütçeyi Finans girer; girilince sunulur." Ay, belgenin ayıdır.
  - Elden çıkarma isteğine yanıt gelmezse: "Sunucudan yanıt gelmedi; belge elden çıkarılmış olabilir. Listeyi yenileyin."
  - Elden çıkarınca "Elden çıkarıldı; belge Kapandı'da duruyor." yazar ve sıradaki iş açılır; iş kalmadıysa satır açılmaz. Onaya sunmada sıradaki iş açılmaz.
  - 767 px ve altında telefon düzeni gelene kadar (Dilim 39) tek sütunlu sade hâl çalışır: sayfa yana kaymaz, satır açılır, sunma ve link kullanılır.

### 9.4 Masa: satırdaki işler (Dilim 30)
- Başlıkta "Hesap tutmuyor", değer düzelince "Hesap tutuyor"; yanında kontrol sayısı ("11 kontrolün 10'u tutuyor").
- Alanın altında tek şerit durur: solda "okunan 2.094,00 · elle düzeltildi, kaydedilmedi", yanında o anki tek cümle. Yeri en uzun cümleye göre ayrılıdır.
- Kaydedilmemiş değer varken satırdan ayrılmanın her yolu sorar: N, başka satır, satırı ya da grubu kapatmak, Esc, dönem değiştirmek, "Belgeyi aç", "Bütün alanları düzelt". Soru satırın içinde, düğmelerin üstündedir; odak "Düzeltmeye dön"dedir. Kaydedilmiş ama tutmayan değerde sorulmaz.
- Kayıt tutup sunma olmazsa: "Düzeltme kaydedildi; belge sunulmadı: …" ve nedeni.
- Bu arada durum değiştiyse belge yeni yerinde açılır, üstünde tek satır: "Belge sunulmadı; bütçe bu arada doldu."
- Mükerrerde "kayıtlı belge" denir ve durumu gösterilir. Anahtar VKN ve fatura no'dur. Engel kalkınca belge kendiliğinden açılmaz: "Bu belgeyi elden çıkarıp dosyayı yeniden yükleyin."
- Yeniden gönderme onaycı başına 5'tir; teyit "Eski link geçersiz olur, süre uzamaz." der. Dolan onaycının düğmesi kapalı durur ve yanında nedeni yazar. Süre dolduysa "Link gönderilmedi; süre … doldu.", karar verildiyse "Link gönderilmedi; bu arada karar verildi."
- Düzeltme doğru ama belge sunulamıyorsa tek cümle çıkar (§11.3).

### 9.5 Yükleme (Dilim 31)
- Form Masa'da, yerinde açılır. Departman seçilmemiş gelir; tek departman varsa seçili gelir. Eksik olan "Yükle"nin yanında yazar.
- Yükleme sürerken yalnız form kilitlidir; Masa çalışır, ikinci yükleme başlamaz. Yaklaşık 10 saniye sonra "Yükleniyor… Okuma birkaç dakika sürebilir."
- Bitince operatör meşgul değilse yeni belge açılır; meşgulse ekran değişmez, formun yerinde "Yüklendi.", "Yüklenen belgeyi aç" ve "Kapat" durur.
- Yanıt gelmezse form kilitli kalır, tek düğme "Listeyi yenile"dir. "Yüklendi." yazmaz, belge açılmaz.
- "Yeniden yükle" yalnız okunamayan PDF ve görseldedir; formu eski belgenin departmanıyla açar ve eskisinin listede kalacağını söyler. Departman arşivliyse seçilmemiş gelir.
- Formun boyu hiç değişmez. Uzun dosya adı ortadan kısalır, uzantı hep görünür.

### 9.6 Belge: sayfa (Dilim 32)
- Belge ayrı sayfadır. ‹ › ve sayaç yalnız Sizde'yi gezer. Finans defterden açınca salt okunur: üstte "← Bütçe"; eylem, ‹ › ve sayaç yoktur.
- Kontrol sayısı belgeden gelir: "n kontrolün n'si", sekiz kontrol türü. İskonto, Tevkifat, Belge iskontosu ve Ödenecek yalnız doluyken çizilir. Bütçeden düşen tutar her zaman KDV hariçtir.
- Tutarlar kalemlerin altında ayrı tablodadır: Okunan ve Hesaplanan yan yana. Tutar sütunu 99.999.999,99'u her genişlikte tam gösterir.
- Geçerse yalnız sunulabilir ya da bütçesi yetmeyen belgededir; karantinada yoktur. Sunulunca yerine onaycılar ve "Son karar" gelir.
- Adım şeridinde "Yüklendi" yoktur. Düzeltilemeyen belge "Düzeltilemez" yazar; Geçmiş'te olay "Karantinaya alındı" kalır.
- e-Fatura imzası: "İmza geçerli · KamuSM" (deneme kökünde "TEST KÖKÜ"), "İmzalayan tedarikçi olmayabilir.", "İptal durumu denetlenmedi." PDF belgede imza satırı yoktur.
- Kimlik: tedarikçinin TCKN'si Belge'de tam, Masa'da ve Onaycı'da maskelidir. İmzalayanınki Belge'de de maskelidir. Sertifika numarası yalnız Belge'dedir.
- Fatura bölmesi kapalı gelir: 1200 ve üstünde sağda, altında kalemlerin üstünde açılır.

### 9.7 Belge: düzeltme (Dilim 33)
- İlk açılışta tutmayan değer ve dört başlık alanı düzeltilir. "Bütün alanları düzelt" gerisini yerinde açar; 768 px ve üstündedir. Kalem eklenmez, silinmez; açıklama düz yazıdır; oranlar listeden seçilir.
- "Hesaplananı yaz" yalnız sonuç tarafına yazar: satır KDV'si, ara toplam, başlık KDV, tevkifat, KDV dahil toplam, ödenecek. Satır net ya da belge iskontosu tutmuyorken hiçbir kontrolde çıkmaz. Bir kontrol ötekini kendiliğinden düzeltmez; tek istisna, tevkifatsız belgede Ödenecek'in KDV dahil toplamla aynı değeri almasıdır.
- Ara toplam değişince: "Bütçeden düşecek tutar … yerine … olur."
- e-Fatura'da hiçbir alan değişmez, departman da (ADR-0024 §1).

### 9.8 Bütçe: grafik ve defter (Dilim 35)
- Sözler "bütçe", "onay bekleyen", "deftere işlenen"dir; "zarf" denmez.
- Satıra basınca yanda deneme açılır. Bekleyenler baştan içeridedir; basınca çıkar ve "reddedilirse X kalır" yazar. Sunulamayan belge denemeye girmez, altta durur. Deneme hiçbir şey kaydetmez.
- Dönem seçici: sonraki ay, bu ay ve önceki iki ay sekme; daha eskisi "Daha eski aylar" listesinde. Sekme sayısı değişmez.
- Defter yeniden eskiye sıralanır: tür süzgeci (Tümü, Onaylanan, Ters kayıt), 25'erli sayfa, "CSV indir". CSV ve toplam süzgecin tamamıdır. Süzgeç seçiliyken Birikimli yoktur.
- Defter grafikten ayrı yüklenir. Sayfa ya da süzgeç değişirken eski satırlar soluk durur.
- Ayın bütün departman bütçeleri kapalıysa ay kapalıdır; bütçesi hiç girilmemiş departman sayılmaz. Bir kısmı kapalıysa "kısmen kapalı" yazar.
- "← Bütçe" aynı aya, departmana, sayfaya ve satıra döner.

### 9.9 Bütçe: bütçe, dönem, ters kayıt (Dilim 36)
- Üç iş de satırın içinde, yerinde yapılır. Sonraki ayın bütçesi önceden girilebilir.
- Ay bitmeden kapatma düğmesi kapalıdır: "Ay sonundan sonra kapatılabilir."
- Departmanlar ayrı istekle, sırayla kapanır. Sonuç her satırda yazar: "Kapandı · 17.12.2026", "Kapanmadı: onay bekleyen belge var.", "Yanıt gelmedi; kapanmış olabilir.", "Sıra gelmedi; dönemi açık." Yanıt gelmezse sıra durur; kapananlar kapalı kalır.
- Kapalı dönemin defterinde "Değiştir…" yerine hep aynı not durur: "Dönem kapalı; yalnız ters kayıt açık." Bu not yalnız masaüstündedir.
- Kapalı ayda ters kayıt açıktır ve o ayın bütçesine döner. Gerekçe zorunludur, en çok 500 karakterdir; 400'den sonra sayaç görünür.

### 9.10 Yönetim (Dilim 37)
- Üç bölüm ayrı yüklenir; biri düşünce ötekiler çalışır.
- Eylem, teyit ve form açık satırın içindedir. Aynı anda tek satır ya da tek form açıktır.
- Hiçbir şey değişmediyse "Kaydet" kapalıdır. Boşluk ve e-postada büyük harf değişiklik sayılmaz.
- Bu arada başkası değiştirdiyse: "Kaydedilmedi; departman bu arada değişmiş." Satır yeni hâlini gösterir, form yalnız kapatılır (ADR-0024 §3).
- Son aktif Finans hesabında "Pasife al…" baştan kapalıdır, nedeni yanındadır.
- Olay kaydında yapan e-postasıyla, sistemin yaptığı "sistem" yazar. Tarih yılıyladır.

### 9.11 Klavye ve palet (Dilim 38)
- Palet Ctrl K (Mac'te ⌘ K) ile açılıp kapanır; Esc ya da dışına basmak kapatır, odak eski yerine döner. İş sürerken açılmaz ve tuş tarayıcıya geçmez. Giriş'te ve Onaycı'da palet ve kısayol yoktur.
- Arama fatura no, VKN, dosya adı ve tedarikçi adına bakar; büyük/küçük ve Türkçe harf fark etmez. En çok 8 sonuç: "İlk 8 belge görünüyor; yazmayı sürdürün." Sonuç yoksa "Sonuç yok. Arama yalnız Masa'daki belgelerde yapılır." Masa ve Belge paletinde "Belgeler yükleniyor…", "Belgeler alınamadı." ve "Yeniden dene" aynıdır; bu sırada komutlar çalışır. Finans'ta belge aranmaz.
- Paletin içindeki söz sayfaya göredir: Masa ve Belge "Belge ara ya da komut yaz"; Bütçe "Departman, dönem ya da komut ara"; Yönetim ve Finans'ın Belge'si "Komut ara".
- Tek tuşlu kısayollar yazı alanında, teyit, form ya da pencere açıkken, iş sürerken ve Ctrl, ⌘ ya da Alt ile basılınca çalışmaz. `1`–`5` yoktur.
- Yapılamayan işte neden görünüyorsa odak ona gider; görünmüyorsa sonuç yerinde tek cümle yazar.
- Yardım yalnız o sayfada çalışan tuşları gösterir.

---

## 10. Telefon

767 px'e kadar. Aynı kod, aynı söz, aynı sayılar; yalnız yerleşim değişir.

### 10.1 Ortak
- Savak'ın kendi açtığı belge ya da form, başlığıyla ekranın üst kısmına gelir. Kullanıcının dokunduğu satır yerinden oynamaz. Bağlar sayfayı başa atmaz.
- Düğmeler alt altadır; 560 px ve üstünde yan yana. Vazgeç ana düğmeyle aynı boydadır; ayrımı renk yapar.
- **İstisna (onaycı, Dilim 28):** karar çubuğunda Reddet ve Onayla her telefon genişliğinde yan yanadır; teyit penceresinde düğmeler 767 px'e kadar alt altadır, ana düğme üsttedir.
- Değer telefonda yazılmaz: yalnız "Hesaplananı yaz" ve arşivli departmanın yerine seçim vardır. "Başka bir değer masaüstünde yazılır."; mükerrerde "Fatura no masaüstünde yazılır."
- Telefonda olmayanlar: yan yana karşılaştırma, dönem süzgeci, kısayollar, grup tutarı, Yönetim.

### 10.2 Onaycı (Dilim 28)
- Karar teyidi alttan açılan penceredir. İçerik en çok 600 px'tir, ortadadır.
- Pencere tedarikçiyi (adı yoksa fatura no), bütçeyi ve tutarı yineler: arkasındaki sayfa örtülüdür. Odak Vazgeç'te açılır, Sekme içinde döner, Esc vazgeçer; örtüye basmak kapatmaz. Arka sayfa kaymaz; ekrandan uzun pencere kendi içinde kayar. Hata cümlesinin yeri baştan ayrılıdır (§9.2).
- Ekran 768 px ve üstüne çevrilince örtü ve odak döngüsü kalkar; soru ve hata yerinde durur.
- Reddet, Onayla ve altındaki cümle ekranın altındaki çubuktadır. Çubuğun boyu, sayfanın alt payı ve tarayıcının kaydırma payı tek token'dır (`--sv-ap-bar-h`): son satır ve odağı alan bağ çubuğun üstünde kalır. Sayfa olağan kayar (levhada içi kayan `100vh` kutu).
- Tutar son karar tarihinin üstündedir. Büyük tutar telefonda da 34 px'tir (§3; levhada 38).
- Düzeltme geçmişi tablo değil, alan alan karttır: alan adı, Eski, Yeni, "operatör · tarih".
- 375 px'in altında şeritteki sayfa adı görünmez, ekran okuyucuda kalır.
- Süre dolunca PDF bağının ve yanındaki sözün yeri boş kalır; satırlar oynamaz.
- PDF yeni sekmede açılır; bağın yanında "yeni sekmede açılır" / "opens in a new tab" yazar. Görsel ve e-Fatura Savak'ta açılır, onlarda bu söz yoktur.
- Görsel açıkken link geçersiz olduysa görüntüleyicide geçersiz link metni çıkar; "Yeniden dene" yoktur.

### 10.3 Masa (Dilim 39)
- Kapalı satırda yalnız belge ve yapılacak iş yazar; sebep, uyarı, durum, departman ve fatura no açılınca görünür. Tek toplam "Sunulacak N belge"nindir.
- Grupta 3 satır görünür; altında "Kalan N belgeyi göster" / "Kalan N belgeyi gizle". Liste yerinde uzar. 12 saatten az kalan belge hiç gizlenmez.
- Mükerrerde kayıtlı belgenin bilgisi düğmelerin üstündedir: elden çıkarma geri alınamaz.

### 10.4 Yükleme (Dilim 39)
- Tek düğme "Dosya seç"tir; telefonun kendi menüsü açılır. Çekim ekranı ve küçültme yoktur; bir seferde tek dosya.
- Bağlantı kopunca "Sunucudan yanıt gelmedi; belge yüklenmiş olabilir…" ve "Listeyi yenile"; dönünce liste kendiliğinden de yenilenir. Sekme kapatma uyarısı telefonda çıkmayabilir, akış ona dayanmaz.

### 10.5 Belge (Dilim 40)
- Sıra: durum, ad, tutar; ticari uyarı ve sorun; "Faturayı göster"; düğmeler; Geçerse; belge bilgileri; Toplamlar, Kontrol kapısı, Kalemler, Geçmiş.
- "Hesaplananı yaz: tutar" düğmelerin ilkidir; basınca düğmeler yer değiştirmez.
- Telefonun geri hareketi "← Masa" ile aynıdır: son bakılan belgenin satırı, grubu açık olarak ekrandadır. Kaydedilmemiş değer varsa sorar; açık fatura varsa yalnız onu kapatır.

### 10.6 Fatura (Dilim 28 ve 40)
- Görsel ve e-Fatura Savak'ta tam ekrandır; arkadaki sayfa görünmez, odak almaz, "Kapat" kaydırılan yeri ve odağı geri verir. PDF tarayıcının görüntüleyicisinde, yeni sekmededir. Sorun cümlesi başlığın altındadır; onaycıda sorun cümlesi olmaz.
- Görsel sığdırılmış açılır; iki parmak, çift dokunuş, "−", "+", "Sığdır"; en çok 4 kat. Sayfanın kendisi büyümez, parmakların altındaki nokta yerinde kalır. Parmakların açıklığı yedi basamağın en yakınına yuvarlanır; çift dokunuş %100 ile %200 arasında geçer, başka basamaktan %100'e döner. Büyük görselin çevresindeki boş pay da kayar (levhada oran sürekli, pay yoktur; ADR-0030 §6, §7).
- Görsel gelene kadar başlığın altında yalnız "Fatura yükleniyor…" yazar; düğmeler ve pencere görselle birlikte gelir. Link geçersizse aynı yerde §11.3'teki metin çıkar.
- Yeni sekmede açılamayan fatura için sade sayfa çıkar: "Fatura alınamadı." ve "Yeniden dene"; "Oturumunuz kapandı."; "Saklama süresi dolduğu için dosya kaldırıldı." Onaycıda oturum cümlesi yoktur, link geçersizse §11.3'teki metin çıkar; sayfanın dili karar sayfasınınkiyle aynıdır.

### 10.7 Bütçe ve Yönetim adresi (Dilim 41)
- Finans telefonda Bütçe'yi salt okur: aynı ayda masaüstüyle aynı rakam, aynı sıra ve aynı sözler. Değiştiren düğme, deneme ve "CSV indir" yoktur.
- Aylar telefonun kendi listesiyle seçilir: sonraki ay, bu ay ve önceki bütün aylar.
- Departmanlar alt altadır. Satıra basınca sırayla onay bekleyenler, "Sunulamayanlar" / "Cannot be submitted" ("Toplama girmez." / "Not in the total.") ve defter açılır. Birden çok departman açık kalabilir; ay değişince hepsi kapanır. Dokunulan satır oynamaz.
- Arşivli departman yalnız o ay bütçesi varsa görünür. Bütçesi girilmemiş departman her zaman görünür, açılmaz.
- Kısmen kapalı ayda satırda "Kapandı · tarih", tam kapalı ayda mühür de vardır. "Dönem kapalı; yalnız ters kayıt açık." telefonda yazmaz.
- Defterde tür süzgeci ve 25'erli sayfa vardır; Birikimli yoktur. Toplamın adı süzgece göre değişir. Yükleniyor ve alınamadı ayrılmış yerindedir. Açılan kayıtta saat, onaycı, fatura tarihi ve "Belgeyi aç" durur.
- "← Bütçe" ve telefonun geri hareketi aynı aya, departmana, süzgece, sayfaya ve satıra döner; satır açık ve ekrandadır.
- Sayfa sonunda bir kez: "Bütçe değiştirme, dönem kapatma ve ters kayıt masaüstünde yapılır." / "Changing a budget, closing a period and reversing an entry are done on desktop."
- Departman yoksa: "Henüz departman yok. Önce masaüstünde, Yönetim'de departman açın." / "No departments yet. Open one in Administration on desktop first."
- Yönetim adresi: "Yönetim masaüstünde açılır." ve "← Bütçe" / "Administration opens on desktop." ve "← Budget".

### 10.8 Arama ve hesap menüsü (Dilim 41)
- Şeritteki simgenin adı "Belge ara" / "Search documents"tır; masaüstündeki "Ara"nın sözü ayrıdır (§8.1). Arama tam ekrandır, yalnız belge arar.
- Boşken: "Fatura no, VKN, tedarikçi ya da dosya adı yazın." / "Type an invoice no, tax ID, supplier or file name."
- Sonuç satırı: fatura no (okunamadıysa dosya adı), altında tedarikçi · departman, sağda Masa'daki grup adı. Basınca Belge açılır; "← Masa" belgenin satırına döner, aramaya dönülmez.
- Hesap menüsü her roldedir: e-posta, rol, dil, "Çıkış yap". Finans telefonda arama yapmaz.
- Telefonun geri hareketi arama ya da menü açıkken yalnız onu kapatır.

---

## 11. Dil, tarih, tutar

### 11.1 Biçim

| | Türkçe | İngilizce |
|---|---|---|
| Tutar | `497.431,90 ₺` | `₺497,431.90` |
| Dövizli tutar | `1.250,00 USD` | `1,250.00 USD` |
| Yüzde | `%81` | `81%` |
| An, bu yıl | `17.12 11:02` | `2026-12-17 11:02` |
| An, başka yıl | `17.12.2025 11:02` | `2025-12-17 11:02` |
| Fatura tarihi | `14.12.2026` | `2026-12-14` |

- Dövizli belgenin tutarı kendi para birimiyle yazılır; ₺ hiç çıkmaz.
- An (tarih ve saat) Türkçede bu yılınsa kısa, başka yılınsa yılıyla yazılır; İngilizcede yıl her zaman yazılır. Fatura tarihi iki dilde de yılıyladır, düzeltme geçmişindeki eski ve yeni tarih de (ürün sahibi, 2026-12-26; ADR-0028 §8).
- Saat ve "bu yıl" Europe/Istanbul'a göredir. Kural tek yardımcıdadır: `formatMoment` (`src/client/format/time.ts`). Savak'a geçmemiş ekran yılı yazmayı sürdürür.
- Kısa tutarda kalan aşağı, eksik yukarı yuvarlanır. Kısa yüzde aşağı yuvarlanır; sıfırdan büyük ama birin altındaysa "<%1".
- İngilizcede sayı 1 ise söz tekildir: "1 document", "1 of 5 checks holds".
- Defter CSV'si her dilde Türkçedir (ADR-0024 §2).

### 11.2 Sözlük
- "Onay linki" her yerde budur. "Çıkış yap" ("Oturumu kapat" değil). "Faturayı göster" faturanın kendisini, "Belgeyi aç" yalnız Belge sayfasını açar.
- Bütçedeki tutar "onay bekleyen"dir ("ayrılan" değil). Eksik tutar "eksik"tir: "Bütçede 25.250,00 eksik".
- Faturayı kesen her yerde "tedarikçi"dir; dosyada okunamayan alan sayılırken de.
- Arşivli departmanın yanında her yerde "(arşivli)" yazar.
- Kimlik 10 haneliyse "VKN", 11 haneliyse "TCKN"dir.
- Yeni metin iki sözlüğe birlikte girer (`i18n/tr`, `i18n/en`).

### 11.3 Birebir sözler

**Ticari fatura uyarısı** (Onaycı kararı ve makbuzları, Masa, Belge, e-Fatura görüntüleyicisi, telefon). İki satırdır, kapanmaz.
- TR: "Ticari fatura: Savak'taki karar GİB'e gitmez. Yanıtı 8 gün içinde ayrıca verin." / "Savak bu süreyi izlemez."
- EN: "Commercial invoice: Your decision in Savak does not reach GİB. Respond there separately within 8 days." / "Savak does not track this deadline."

**Link geçersiz** (geçersiz link sayfası, yeni sekme ve görsel görüntüleyici; telefonda ve masaüstünde). Sunucu nedeni ayırmaz.
- TR: "Link geçersiz" / "Link yenilenmiş, faturaya karar verilmiş ya da onay süresi dolmuş." / "Son gelen e-postadaki linki deneyin; o da açılmazsa operatöre sorun."
- EN: "Link no longer valid" / "The link was replaced, the invoice was decided, or its approval window ended." / "Try the link in the latest email; if that fails, ask the operator."

**Link bulunamadı** (adresteki link eksik ya da bozuk; ayrı sayfadır, ADR-0028 §7).
- TR: "Link bulunamadı" / "Link eksik ya da bozuk." / "E-postadaki linki eksiksiz açın."
- EN: "Link not found" / "The link is incomplete or broken." / "Open the link exactly as it arrived in the email."

**Düzeltme doğru ama belge sunulamıyor.** Ay adı örnektir; belgenin ayı yazılır.
- TR "Kaydedilir ama sunulamaz: Aralık bütçesi girilmedi." / EN "It can be saved but not submitted: no budget entered for December."
- TR "Kaydedilir ama sunulamaz: Kasım 2026 dönemi kapalı." / EN "It can be saved but not submitted: the November 2026 period is closed."
- TR "Kaydedilir ama sunulamaz: bütçede <tutar> eksik." / EN "It can be saved but not submitted: <tutar> short in the budget."

---

## 12. Token disiplini

- Renk yalnız `var(--…)`; boşluk yalnız `var(--…)`, `0`, `auto`; `calc()` içinde yalnız `var()`. TSX'te `style` niteliği yok. `tokens.css` ve `src/client/ui/` dışında `scripts/boundaries/design-lock.mjs` bunu `check`'te düşürür.
- Tuval stilleri kopyalanmaz; ölçüsü okunur, token'larla yeniden yazılır.
- Veriye bağlı genişlik ve yakınlaştırma yüzde sınıflarıyla verilir (ADR-0022 §8).
- Hareket kısadır (0,15–0,22 sn) ve `prefers-reduced-motion` altında kapanır.
- Bir bileşen ya da yardımcı, ilk kullanıldığı dilimde gelir; Knip kullanılmayanı düşürür.

---

## 13. Taşınmayan ve ertelenen

- **Tuvalden taşınmaz:** `.sim-deutan`, `.sim-protan` ve `.sim-gri` deneme takımları; levhalardaki örnek firma, tutar ve tarihler.
- **v3 sonrası, çizilmedi:** koyu tema, onaycı adı, faturanın üstünde yer işaretleme, telefon çekim ekranı ve fotoğraf küçültme, "Sonraki açık döneme al".
- **Denenmedi:** gerçek telefonda hiçbir levha; Safari ve Firefox; ekran okuyucu; 768–1199 dokunmatik tablet.
