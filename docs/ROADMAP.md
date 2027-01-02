# SpendGate — Dikey Dilim Yol Haritası (v3.0–v4.3)

> Kapsam açılışı ve v3.0 değişmezleri `docs/adr/0008-v3-scope-and-contract-consolidation.md` belgesindedir. `ADR-0001..0007`, ADR-0008'de açıkça değiştirilenler dışında aynen geçerlidir.
> v4 dilimlerinin (25–46) kuralları üç belgededir: `docs/adr/0022-savak-ui-governance.md`, `docs/adr/0023-product-rename-savak.md` ve `docs/adr/0024-savak-product-rules.md`.

Yön: **tek şirket kurulumu — ölç, e-Fatura al, işlet.** Çok kiracılı yapı yoktur; v2 mimarisi korunur. Kurulumun sahibi şirket e-Fatura mükellefi varsayılır. v4'ün yönü: **ürün Savak adını ve Savak arayüzünü alır.**
v3.0 planı 16 dilimdi (13A, 13B, 14–23, 23B, 23C, 23D ve 24) ve `v3.0.0` ile mühürlendi. v4 planı 23 dilimdir: 25–42, 42B ve 43–46. 1 dilim = 1 branch = 1 PR. Dilim kimliği harf taşıyabilir (`slice/13a-<slug>`).

- Ürünün yeni adı Savak'tır. Belgelerde adı Dilim 44 değiştirir; bu yüzden bu belgenin başlığı ve eski dilimleri o güne kadar eski adı taşır (ADR-0023 §1).
- Üretimde `v3.0.0` çalışırken acil düzeltme `hotfix/3.0.x` dalından, PR ile ve `v3.0.1` etiketiyle çıkar; `main`'e de işlenir (ADR-0023 §8).
- 13A–24 bitti; bölümleri `docs/archive/ROADMAP-v3.md`'dedir (atıf kaynağı, kural kaynağı değil). Bütün dilimlerin tablosu `docs/MILESTONES.md`'dedir (ADR-0027 §1).
- Birim dilimdir; "Gün" kullanılmaz.
- `v2.0.1` (#30) ve #37 bu yol haritasının dışındadır. #37 v3'ü bloklamaz; gerçek anahtar gelince ayrı yapılır. Dilim 16'dan sonra #37'ye yalnız LLM yolu kalır (AC16.7).
- Süreç kurallarının her biri Dilim 13B'de bir mekanizmaya bağlanır; bağlanamayanlar orada "yalnız metin" diye işaretlidir.
- **Ajan kendi yetki ayarını gevşetmez.** `.claude/settings.json`, `docs/ROADMAP.md`, `docs/MILESTONES.md` ve `docs/archive/` ajan için düzenleme yasağındadır. Bu dosyalarda değişiklik gereken her yerde ajan bir patch hazırlar ve uygulamaz; onaydan sonra ürün sahibi ya da onun aracı uygular (ADR-0029 §2, §6).

## Ön koşul türleri

`/slice-start` iki türü de zorlar (AC13B.5):

- **Girdi ön koşulu (`G`):** Ürün sahibinin oturumdan önce sağlaması gereken şey. "İsteğe bağlı" işaretli değilse ve yoksa `/slice-start` plan üretmeden durur.
- **Keşif ön koşulu (`K`):** Ajanın Filtre 1'de bulup kanıtlaması gereken olgu. Kanıt, dalın ilk commit'i olarak `docs/discovery/slice-<n>.md` dosyasına yazılır; dosya yoksa ya da bir kimlik cevapsızsa `npm run check` o dalda düşer.

## Hazırlık PR'ı (dilim değildir; 13A'dan önce)

`/slice-start` dilimi `docs/ROADMAP.md`'den okur ve ajan bugün `docs/PRODUCT.md`'ye yazamaz; bu yüzden 13A'dan önce tek bir hazırlık PR'ı gerekir. Dal: `adr/0008-v3-scope`.

- **K0.1** `/slice-start`'ın harfli dilim kimliğini (`13A`) ve `slice/13a-*` dal adını tanıdığı doğrulanır: komutun `ROADMAP.md`'de doğru bölümü bulması, `settings.json` push izinleri ve `guard-paths.sh` dahil. Tanımıyorsa hazırlık PR'ı bunu en küçük değişiklikle çözer; çözülemiyorsa dilimler 13 ve 14 diye numaralanır, sonraki dilimler birer kayar ve bu, aynı PR'daki `ROADMAP.md` patch'ine işlenir.
- **H1** Ajan `docs/adr/0008-v3-scope-and-contract-consolidation.md` dosyasını doğrudan yazar (`/adr-new` ile değil; komutun 35 satır sınırı AC13B.15'e kadar yürürlüktedir).
- **H2** Ajan üç patch dosyası hazırlar (commit'lenmez, uygulandıktan sonra silinir):
  - `ROADMAP.md`: v1.0 ve v2.0 bölümleri bayt düzeyinde aynı olarak `docs/archive/ROADMAP-v1-v2.md`'ye taşınır; bu belgenin içeriği eklenir.
  - `MILESTONES.md`: v1/v2 tabloları `docs/archive/MILESTONES-v1-v2.md`'ye taşınır; aşağıdaki özet tablosu "Gün" sütunu olmadan eklenir.
  - `.claude/settings.json`: `docs/PRODUCT.md` için `Edit`/`Write` yasağı kalkar; `docs/archive/**` ve `.claude/settings.json` için `Edit`/`Write` yasağı eklenir.
- **H3** Ürün sahibi `git apply` çalıştırır, commit'ler ve PR açar. CI'daki `adr-gate` işi ADR-0008 aynı PR'da olduğu için geçer.
- **H4** Kanıt: arşive taşınan metinler `git diff --no-index` ile eski hallerine eşittir; `check` ve `adr-gate` yeşildir.

## Savak dilimlerinde ortak (25–46)

Kurallar ADR-0022, ADR-0023, ADR-0024 ve `docs/DESIGN.md`'dedir. Bu bölüm 25–46'nın her birinde geçerlidir; dilim bölümlerinde yinelenmez.

**Satır numaraları (`L<n>`).** Savak'ın kaçırmama listesi 234 satırdır ve depo dışında durur. Dilim planı, PR ve canlı kontrol bu numaralarla konuşur; her kabul ölçütü liste olmadan da anlaşılır. "Satırlar" satırı, o dilimde kapanan numaraları sayar; "Burada kanıtlanan parça" başka dilimde kapanan satırın buradaki kısmıdır ve sayıma girmez. Bir satır ancak kanıtı görülünce kapanır. 25–46'da 211 satır kapanır. 8 satırı hazırlık PR'ı kapattı (L176–L182, L220), 12 satırda iş yoktur, 3 satır (L214–L216) Dilim 42'nin planında karara bağlanır.

**Levhalar.** Adlar "Entegrasyona hazır" tuvalindeki dosya adlarıdır.

| Dilim | Neye bağlı |
| :--- | :--- |
| 25, 26, 34 | Hazırlık PR'ı |
| 27 | 25, 26 |
| 28 | 27 |
| 29 | 25, 26 |
| 30 | 29 |
| 31 | 29 |
| 32 | 30 |
| 33 | 32 |
| 35 | 32, 34 |
| 36 | 35 |
| 37 | 25 |
| 38 | 33, 36, 37 |
| 39 | 31, 38 |
| 40 | 28, 33, 39 |
| 41 | 36, 38, 40 |
| 42 | 25–41 |
| 42B | 42 |
| 43 | Hazırlık PR'ı ve kendi ADR'si; sırası 42B'den sonradır |
| 44 | 42B (43'ü beklemez) |
| 45 | 44 ve `v4.1` etiketi |
| 46 | 45 |

43 uzun süre takılırsa ürün sahibine sorulur: 45 öne alınabilir, o zaman v4.1 numarası 45'in olur. Aynı mühürde 43 ile 45 birlikte bulunmaz.

**Bitti ölçütü (arayüz dilimleri).** İlgili satırların kanıtı; önce `npm run check`, ardından `npm run test:e2e`; sayfanın e2e'leri yeni ekrana göre yazılmış; ekranda ham çeviri anahtarı ve konsolda DOM iç içelik uyarısı yok; TR ve EN; canlı kontrol onayı; her levha için ekran görüntüsüyle yan yana karşılaştırma ve sapma listesi. Masaüstü sayfa dilimi 768 ve 1024 px'te dokunulan öğeleri ölçer (L221). Her sayfa dilimi kendi düğmelerini de ölçer (L234; satır 25'te kapanır, bu ölçüm sayıma girmez). Telefon dilimlerinin (28, 39, 40, 41) canlı kontrolünde gerçek iPhone ve Android denemesi yapılır. Dilim 28'de birleştirme için iOS Simulator denemesi yeter; gerçek iPhone denemesi sonra yapılır, Android şimdilik aranmaz (karar 2026-12-31, ADR-0030 §9). Ana JS parçasının boyutu PR'da önce ve sonra yazılır (L185).

**Kapsam dışı (hepsinde).** O dilimin sayfası olmayan her şey; telefon düzeni (28, 39, 40 ve 41 dışında); `screens.css` (42 dışında); üretim yığını.

**Geri dönüş.** v4.0.0'a kadar Savak yalnız canlı kontrol yığınında görülür; dilimin PR'ı geri alınır. Eski ekran, yenisi birleşene kadar silinmez.

## Dilim 25 — Temel ve Giriş

Kapsam: Savak'ın stil katmanı, renkleri, üç yazı tipi ve ilk bileşenleri (üst şerit, dil seçici, düğme, alan, bildirim) en küçük tam sayfada, Giriş'te kanıtlanır. Arayüzde ürünün adı Savak olur (ADR-0023 §2).
Levhalar (4): `Giris`, `GirisTelefon`, `GirisTelefonHaller`, `BHY_Giris`.
Satırlar (17): L2, L3, L4, L12, L45, L60, L61, L62, L63, L64, L65, L183, L184, L206, L209, L213, L234.
Burada kanıtlanan parça: L221'in kuralı ortak bileşende kurulur; satır 38'de kapanır.
Şema etkisi: yok.
Bağımlılık: hazırlık PR'ı.
`docs/PRODUCT.md` değişir: EF8 (yalnız ürün adı; yeni metin 27'dedir).
Kapsam dışı: yalnız başka sayfaların kullanacağı bileşen ve yardımcılar.

Girdi ön koşulu:
- **G25.1** Ürün sahibi bu dilimi ayrıca açmıştır.
- **G25.2** `v3.0.0` imajı ve `v3.0.0` şemalı bir yedek `~/spendgate-arsiv` altındadır; dosya adları ve SHA256 özetleri keşif dosyasına yazılır (ADR-0023 §9). Bu kanıt bu dilim birleşmeden tamamlanır; "merge sonrası"na bırakılamaz.

Keşif ön koşulu:
- **K25.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K25.2** `tests/design-tokens.test.ts` 11 Eşik rengini, `tests/client-fonts.test.ts` iki eski yazı tipini birebir sayar. İkisinin Savak'ı eskilerle birlikte nasıl ölçeceği yazılır.
- **K25.3** Ürün adının istemcide geçtiği bütün yerler `dosya:satır` ile. Logo bileşeni adı iki parçaya böldüğü için düz metin araması onu bulmaz.
- **K25.4** `docs/DESIGN.md`'deki ölçüler tuvalin donmuş sürümündeki (`1798131838-10bd`) stille karşılaştırılır; belge Ek Not 2 sürümünden okundu, sonraki farklar ek notlardan işlendi. Fark varsa hangisinin geçerli olduğu sorulur.

- **AC25.1** (L2, L184) Given Savak stilleri, When `npm run check` koşar, Then katman sırası `reset, base, primitives, screens, savak`'tır; Savak stilleri yalnız token kullanır, tuvalden ham renk ya da boşluk kopyalanmamıştır; Savak bileşenleri ayrı adla gelir; `screens.css` farkı sıfırdır. Ad ve Giriş dışındaki e2e beklentileri değişmeden yeşildir.
- **AC25.2** (L3, L209) Given üretim paketi, When Giriş açılır, Then Barlow Semi Condensed 400–600, Chivo Mono 400–500 ve Zilla Slab 600 depodaki dosyalardan yüklenir, tarayıcı başka bir adrese istek göndermez ve 700 ağırlık hiçbir yerde yoktur. Alt küme dosyalarında Türkçe harfler, `₺ − ≤ ≠` ve tablo rakamları ölçülmüştür; eksik glif varsa dilim durur ve sorar. Oklar (`←`, `→`) yazı değil çizimdir (ADR-0025 §1).
- **AC25.3** (L4) Given istemci kaynakları, When eski ad aranır, Then hiçbir sonuç çıkmaz ve ekranda Savak yazar: sözlükteki uygulama adı, adı bölerek yazan logo bileşeni, ticari fatura uyarısı, "kendi adresinden açın" cümlesi ve sayfa başlığı. Eski üst çubuk da yeni adı taşır.
- **AC25.4** (L12, L213) Given 375, 767, 768, 1199, 1200 ve 1440 px genişlik, When Giriş açılır, Then düzen yalnız 768 ve 1200'de değişir ve sayfa yatay kaymaz.
- **AC25.5** (L45) Given Giriş, When üst şerit görünür, Then dil seçici şeridin sağ ucundadır ("Türkçe · English"). Yeni şerit yalnız Savak'a geçmiş sayfada görünür; geçmemiş sayfa eski üst çubuğunu korur (ADR-0022 §3).
- **AC25.6** (L61) Given yazılmış e-posta ve görünen bir bildirim, When dil değişir, Then e-posta yerinde kalır ve bildirim yeni dile döner.
- **AC25.7** (L62) Given açılışta kesik ağ ya da 500 yanıtı, When uygulama açılır, Then form yerine "Sunucuya ulaşılamadı." ya da "Beklenmeyen bir yanıt geldi." ve "Yeniden dene" görünür; basınca "Açılıyor…" yazar.
- **AC25.8** (L63, L64) Given hatalı alanlar, When "Giriş yap"a basılır, Then hata alanın altında yazar, odak ilk hatalı alana gider, alan düzeltilince uyarı kalkar ve üst bildirim görünmez. Aynı anda tek bildirim vardır ve alanların üstündedir.
- **AC25.9** (L65) Given giriş isteği sürüyor, When "Giriş yapılıyor…" görünür, Then form ve düğme yerinden oynamaz (e2e kutu ölçümü).
- **AC25.10** (L60) Given kendi hesabını pasife alan FINANCE kullanıcısı, When Giriş'e düşer, Then "Hesabınız pasife alındı." / "Your account was deactivated." görür.
- **AC25.11** (L183) Given `tests/design-tokens.test.ts`, When koşar, Then Savak'ın yazı ve zemin çiftlerinin karşıtlığını da ölçer; Eşik çiftleri 42'ye kadar ölçülmeye devam eder.
- **AC25.12** (L206) Given 375 px genişlik, When Giriş alanları ölçülür, Then alan 48 px boyunda, yazısı 16 px'tir ve gerçek iPhone'da alana dokununca sayfa büyümez.
- **AC25.13** (L234) Given Savak'ın ortak düğme bileşeni, When Giriş 375, 768 ve 1440 px'te açılır (e2e kutu ölçümü), Then bütün boylar bileşende tek yerden gelir (`docs/DESIGN.md` §6.3): 1200 ve üstünde normal 34, küçük 26 px; 768–1199'da en az 40; telefonda 48, araç ve sayfa düğmeleri ile "Belge yükle" en az 44; Giriş'in düğmesi 768 ve üstünde 44 px, telefonda 52 px. Giriş'te görünmeyen boyu, onu ilk kullanan sayfa dilimi ölçer.

## Dilim 26 — Okuma Modelleri: Masa, Belge, Onaycı

Kapsam: Savak sayfalarının isteyeceği okuma alanları sunucudan gelir; sayfa dilimlerine sunucu değişikliği kalmaz. Ekran değişmez.
Satırlar (17): L14, L22, L43, L66, L67, L68, L72, L73, L74, L75, L76, L77, L128, L129, L186, L187, L212.
Şema etkisi: yok.
Bağımlılık: hazırlık PR'ı.
`docs/PRODUCT.md` değişir: yeni okuma alanları ve 200 sınırı (§8 satırı bir ADR maddesine ya da AC'ye bağlanır).
Kapsam dışı: Bütçe'nin okuma modelleri (34); ekran değişikliği.

Keşif ön koşulu:
- **K26.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K26.2** Canlı kontrol yığınında sağlayıcı anahtarı yer tutucudur ve PDF okunmaz (#61). Alanları okunmuş PDF örneklerinin yalnız o yığında, üretimde kapalı bir yolla nasıl oluşacağı önerilir; ürün sahibi plan onayında karar verir.
- **K26.3** Bugünkü 200 sınırının geçtiği yerler ve hangisinin Masa'yı beslediği, `dosya:satır` ile.
- **K26.4** Eski "Onaya sunuldu" olaylarında alıcı alanı yoktur ve geriye doldurulmaz; yanıtın bu hâlde ne döndüreceği yazılır.

- **AC26.1** (L14, L74) Given Kapandı'daki belgeler, When Masa yanıtı okunur, Then kapanış ve karar zamanı, karar veren rol, ters kayıt gerekçesi ve elden çıkarma zamanı yanıttadır.
- **AC26.2** (L72, L73, L75) Given Masa yanıtı, When okunur, Then e-Fatura'nın bugün saklanan tedarikçi adı, ticari fatura bilgisi ve mükerrerde kayıtlı belgenin durumu yanıttadır; adı saklanmamış belgede alan boştur.
- **AC26.3** (L22, L76) Given 200'den çok açık iş ve bu ay kapanmış 200'den çok belge, When Masa açılır, Then açık işlerin hiçbiri kesilmez ve "Bu ay" aralığındaki kapanmış belgeler eksiksiz gelir (ADR-0024 §4).
- **AC26.4** (L43, L66, L67, L68) Given onay linki, When onay yanıtı okunur, Then onaycının rolü, bütçe dönemi, sunuluş, kapıdan geçiş ve karar saati yanıttadır; departman kimliği ve kullanıcı e-postası taşınmaz.
- **AC26.5** (L77) Given yeni bir sunma, When "Onaya sunuldu" olayı yazılır, Then olay alıcıları taşır (asıl ya da asıl ve yedek); eski olay K26.4'teki gibi okunur.
- **AC26.6** (L128, L129) Given onaydaki belge, When yanıt okunur, Then onaycı başına gönderim sayısı ve yedeğin linki olup olmadığı yanıttadır.
- **AC26.7** (L186) Given K26.2'de seçilen yol, When canlı kontrol yığını kalkar, Then Masa'da alanları okunmuş PDF belge ve PDF karantinası görünür; aynı yol üretim yapılandırmasında çalışmaz ve bunu bir test doğrular.
- **AC26.8** (L187) Given `docs/PRODUCT.md`, When `check-product-refs` koşar, Then bu dilimin eklediği her alan ve sınır bir ADR maddesine ya da AC'ye bağlıdır (#40, #42, #43).
- **AC26.9** (L212) Given 200'den çok açık iş yüklenmiş canlı kontrol yığını, When Masa sorgusu ölçülür, Then süre, satır sayısıyla birlikte PR gövdesine yazılır.

## Dilim 27 — Onaycı Masaüstü, E-posta ve Uyarı Adı

Kapsam: Karar sayfası, makbuzlar, link sayfaları ve fatura bölmesi Savak'a geçer; onay e-postası ve uyarı Savak adını taşır. Giriş'in iPhone'daki beyaz zemini düzelir (#179).
Levhalar (8): `Onayci`, `Onayci1024`, `OnayciIngilizce`, `OnayciTevkifat`, `OnayciDuzeltmeGenis`, `Makbuz`, `RetMakbuzu`, `BHY_Onayci`.
Satırlar (15): L9, L10, L18, L21, L23, L41, L42, L44, L69, L70, L71, L150, L152, L156, L161.
Burada kanıtlanan parça: L221 (Onaycı).
Şema etkisi: yok.
Bağımlılık: 25, 26.
`docs/PRODUCT.md` değişir: EF8 (AC16.4'ün yeni metni), X16 (uyarı konusu).
Kapsam dışı: 767 px ve altının levhası (ADR-0028 §2); yeni sekmedeki hata sayfası (28).

Girdi ön koşulu:
- **G27.1** Ürün sahibi, uyarı e-postasının konusuna bağlı bir posta kuralı olup olmadığını söylemiştir.
- **G27.2** Bakım PR'ı (#183: kısa devir paketi ve kural dosyaları) birleşmiştir.

Keşif ön koşulu:
- **K27.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K27.2** Fatura bölmesi bugün Masa ile ortaktır; değişikliğin eski Masa'yı nasıl bozmayacağı yazılır.
- **K27.3** Görsel yakınlaştırmanın satır içi stil olmadan nasıl yapılacağı (ADR-0022 §8).
- **K27.4** ■ DUR ve SOR: İngilizcede bu yılın kısa tarih biçimi nedir (L9)? Kaynak yalnız yıllı örnek verir (`2026-12-13 09:40`). Cevap `docs/DESIGN.md` §11.1'e işlenir.

- **AC27.1** (L9, K27.4) Given bu yıla ve başka yıla ait anlar ile fatura tarihi, When Savak'a geçmiş bir ekranda gösterilir, Then Türkçede bu yılın anı kısa ("17.12 11:02"), başka yılınki yılıyla yazar; İngilizcede an her zaman yılıyladır ("2026-12-17 11:02"). Fatura tarihi iki dilde de yılıyladır ("14.12.2026", "2026-12-14"). Kural tek yardımcıdadır ve yıl sınırı birim testlidir. Geçmemiş ekranların tarihi değişmez.
- **AC27.2** (L10, L21) Given dosyalı, dosyası hiç saklanmamış ve saklama süresi dolmuş belgeler, When bölme açılır, Then dosya bilgisi "PDF · 240 KB" biçimindedir (sayfa sayısı ve miktar birimi yoktur); ötekilerde tek cümle yazar: "Bu belgenin dosyası saklanmadı." ya da "Saklama süresi dolduğu için dosya kaldırıldı."
- **AC27.3** (L18) Given `TICARIFATURA` senaryolu belge, When karar sayfası, makbuzlar ve e-Fatura görüntüleyicisi açılır, Then AC16.4'ün 27'den itibaren geçerli iki satırlık metni TR ve EN birebir, kapanmadan görünür. Eski Masa'daki uyarı da aynı metne geçer.
  - AC16.4'ün yerine geçen metin (eski hâli `docs/archive/ROADMAP-v3.md`'dedir; alttaki maddede "yukarıdaki metin" odur):
  - **Dilim 27'den itibaren:** Then uyarı iki satırdır, kapanmaz ve geçtiği her ekranda aynı metindir. TR: "Ticari fatura: Savak'taki karar GİB'e gitmez. Yanıtı 8 gün içinde ayrıca verin." / "Savak bu süreyi izlemez." EN: "Commercial invoice: Your decision in Savak does not reach GİB. Respond there separately within 8 days." / "Savak does not track this deadline." O dilime kadar yukarıdaki metin geçerlidir; Dilim 25'te içindeki ürün adı Savak olur (AC25.3).
- **AC27.4** (L23, L41, L156) Given PDF, görsel ve e-Fatura, When bölme açılır, Then çerçeve Savak'ındır; PDF'i tarayıcı gösterir, görselde Savak'ın yakınlaştırması çalışır, e-Fatura alan görüntüleyicisi ve "Ham XML'i indir" ile açılır. `design-lock` yeşildir.
- **AC27.5** (L42) Given onaycı sayfası, When dil değişir, Then dil seçici üst şerittedir ve sayfa yeni dile döner.
- **AC27.6** (L44) Given arşivli departman ve tevkifatlı fatura, When karar sayfası açılır, Then departmanın yanında "(arşivli)", tutarlarda "Ödenecek" görünür.
- **AC27.7** (L69) Given karar isteği yanıtsız koptu, When sayfa bunu fark eder, Then "Sunucudan yanıt gelmedi; karar kaydedilmiş olabilir. Yeniden deneyin." yazar; teyit ve Vazgeç açık kalır.
- **AC27.8** (L70) Given 429 yanıtı, When sayfa açılırken ya da karar gönderilirken gelir, Then "Kısa sürede çok fazla deneme yapıldı. Birkaç dakika bekleyip yeniden deneyin." yazar.
- **AC27.9** (L71) Given açık karar sayfası, When onay süresi dolar, Then Onayla ve Reddet kapanır, "Faturayı göster" kalkar, açık fatura kapanır ve "Onay süresi doldu; operatörden belgeyi yeniden onaya sunmasını isteyin." yazar. Fatura kapalıyken her genişlikte, 1200 px ve üstünde açıkken de öteki satırlar yerinden oynamaz; 768–1199 px'te açık fatura kapanınca altındakiler yukarı çıkar (ADR-0028 §3).
- **AC27.10** (L150) Given yenilenmiş, karar verilmiş ya da süresi dolmuş link, When açılır, Then üçünde de aynı metin görünür. TR: "Link geçersiz" / "Link yenilenmiş, faturaya karar verilmiş ya da onay süresi dolmuş." / "Son gelen e-postadaki linki deneyin; o da açılmazsa operatöre sorun." EN: "Link no longer valid" / "The link was replaced, the invoice was decided, or its approval window ended." / "Try the link in the latest email; if that fails, ask the operator."
- **AC27.11** (L152) Given `--livecheck up --tls --ops` yığını, When onay e-postası ve bir işletim uyarısı gider, Then e-postanın konusu ve göndereni ile uyarının konusu Savak yazar; `[livecheck]` etiketi yerindedir.
- **AC27.12** (L161) Given yerinde teyit, When açılır, Then odak Vazgeç'tedir ve Esc vazgeçer; istek sürerken ana düğme, Vazgeç ve Esc kapalıdır.
- **AC27.13** (L221 parçası) Given 768 ve 1024 px, When dokunulan öğeler ölçülür, Then hepsi en az 40 px'tir ve alanları üst üste binmez; "Ham XML'i indir" ve "Yeni sekmede aç" dahildir. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir. Onaycının karar düğmeleri 44 px'tir; teyit adımındaki "Vazgeç" de ölçülür (L234).
- **AC27.14** (#179) Given gerçek iPhone'da Safari, When Giriş açılır ve sayfa sınırın ötesine kaydırılır, Then durum çubuğunun ve alt çubuğun arkası sayfanın zeminindedir, beyaz alan yoktur; Savak'a geçmemiş ekranların zemini değişmez (ADR-0022 §2).

## Dilim 28 — Onaycı Telefon, Fatura Hata Sayfası

Kapsam: Karar akışı ve fatura telefonda tam çalışır; yeni sekmede açılamayan fatura sade bir sayfa gösterir.
Levhalar (11): `OnayciTelefon`, `OnayPenceresiTelefon`, `RetPenceresiTelefon`, `MakbuzTelefon`, `RetMakbuzuTelefon`, `OnayciDuzeltmeTelefon`, `OnayciTevkifatTelefon`, `LinkYokTelefon`, `LinkGecersizTelefon`, `OnayciTelefonHaller`, `OnayciTelefonHaller2`.
Satırlar (8): L145, L146, L148, L149, L155, L173, L204, L217.
Burada kanıtlanan parça: L56 (Onaycı).
Şema etkisi: yok.
Bağımlılık: 27.
Kapsam dışı: Masa ve Belge'nin telefon düzeni (39, 40).

Girdi ön koşulu:
- **G28.1** Denemede kullanılacak iOS Simulator (Safari) ve bir iPhone (Safari) bellidir. Android şimdilik aranmaz (karar 2026-12-31, ADR-0030 §9).
- **G28.2** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-28-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K28.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K28.2** Onaycının dosya adresinde token sorgu dizesindedir (#105); PDF yeni sekmede açılınca adres çubuğunda da görünür. Yolları karşılaştırılır ve biri önerilir; en azından log ve yönlendirme sızıntısı testle kapanır.
- **K28.3** Hata sayfasının yalnız gezinme isteğinde dönmesi, veri isteğinde bugünkü JSON'un kalması ve içerik güvenlik başlığı.

- **AC28.1** (L145) Given yeni sekmede açılan fatura isteği, When 401, 404, 410 ya da 500 olur, Then ham JSON ya da boş sayfa yerine sade sayfa çıkar: "Fatura alınamadı." ve "Yeniden dene"; "Oturumunuz kapandı."; "Saklama süresi dolduğu için dosya kaldırıldı." Aynı adrese giden veri isteği bugünkü JSON'u alır.
- **AC28.2** (L148) Given onaycının yeni sekmesi, When fatura açılamaz, Then iki hâl vardır: "Fatura alınamadı." (altında "Yine olmazsa bu sekmeyi kapatıp karar sayfasına dönün.") ve "Link geçersiz". Oturum cümlesi yoktur; sayfanın dili karar sayfasınınkiyle aynıdır (TR ve EN).
- **AC28.3** (L217) Given açık görsel görüntüleyici, When link geçersiz olmuştur, Then görüntüleyicide AC27.10'un metni çıkar ve "Yeniden dene" yoktur; kapatınca karar sayfasına dönülür.
- **AC28.4** (L146) Given telefonda açık görsel, When iki parmakla ya da çift dokunuşla yakınlaştırılır, Then yalnız görsel büyür, parmakların altındaki nokta yerinde kalır; birleştirmeden önce e2e ve iOS Simulator'da, sonra gerçek iPhone'da denenir (karar 2026-12-31, ADR-0030 §9).
- **AC28.5** (L149) Given onaycı PDF'i yeni sekmede açtı, When karar sayfasına döner, Then sayfa aynı yerde, açık onay ya da ret penceresi yerindedir (birleştirmeden önce iOS Simulator, sonra gerçek iPhone; Android şimdilik aranmaz; karar 2026-12-31, ADR-0030 §9).
- **AC28.6** (L155) Given telefonda e-Fatura görüntüleyicisi, When "Ham XML'i indir" ölçülür, Then dokunma alanı en az 44 px'tir.
- **AC28.7** (L173) Given 767 px ve altı, When Onayla ya da Reddet'e basılır, Then teyit alttan açılan penceredir, odak Vazgeç'tedir ve Esc vazgeçer.
- **AC28.8** (L204) Given onaycının dosya isteği, When loglar ve yönlendirme başlığı okunur, Then token hiçbirinde yoktur; K28.2'de seçilen yol uygulanmıştır (#105).
- **AC28.9** (L56 parçası) Given 320, 375, 430 ve 767 px, When onaycı sayfaları açılır, Then sayfa yatay kaymaz ve dokunulan her şey en az 44 px'tir. PDF bağının yanında "yeni sekmede açılır" / "opens in a new tab" yazar. Dilim 375 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir. Onaycının karar düğmeleri ve teyit adımındaki "Vazgeç" 52 px'tir (L234).

## Dilim 29 — Masa 1: Liste

Kapsam: İki bölmeli Masa'nın yerine gruplar ve yerinde açılan satır; onaya sunma, elden çıkarma ve onay linki satırın içindedir.
Levhalar (14): `Main`, `Masa1024`, `MasaAySecili`, `MasaKapandi`, `MasaDurum1`, `MasaDurum2`, `MasaDurum3`, `MasaDurum4`, `MasaDurum6`, `MasaDurum7`, `MasaDurum8`, `MasaDurumButcesiz`, `MasaDuzeltilemeyen`, `MasaDiger`.
Satırlar (20): L8, L11, L19, L20, L26, L50, L98, L151, L154, L158, L159, L162, L164, L197, L198, L200, L210, L211, L219, L233.
Burada kanıtlanan parça: L221 (Masa listesi ve üst şerit), L224 (Masa).
Şema etkisi: yok.
Bağımlılık: 25, 26.
`docs/PRODUCT.md` değişir: O5 ("süzülebilir" yerine "kendi grubunda görünür"; AC18.1'in yeni metni).
Kapsam dışı: satırda düzeltme ve yeniden gönderme (30); yükleme formu (31); ayrı Belge sayfası (32); yeni palet (38).
Not: L210 (arduvaz rengin karşıtlığı) ve L211 (karantina sözleri) bu dilimin planında bakılır.

Girdi ön koşulu:
- **G29.1** Bu aydan önce reddedilen ya da elden çıkarılan belgenin nerede bulunacağı sorusuna tasarımcının cevabı gelmiştir. Böyle bir belge Masa'da ve aramada yoktur; defterde yalnız onay ve ters kayıt vardır ve onu yalnız FINANCE açar. Cevap gelmeden plan yoktur.
- **G29.2** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-29-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K29.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K29.2** "Belgeyi aç"ın 32'ye kadar bugünkü sağ bölmeyi tam ekran açması önerilir; ürün sahibi plan onayında kabul eder ya da başka yol söyler.
- **K29.3** 23D'nin karantina notları ile levhalardaki sözlerin karşılaştırma tablosu; fark varsa hangisinin yazılacağı sorulur.
- **K29.4** `screens/desk/` dosyalarının satır bütçesi ve ön bölme planı.

- **AC29.1** (L159) Given 9 belgelik grup, When masaüstünde açılır, Then 5 satır görünür, gerisi kutunun içinde kayar ve "9 belgenin 5'i görünüyor; kaydırın." yazar. En acil satır üsttedir; açılan satır kutunun dışına çıkar ve bütün görünür. Onayda kapalıyken de 12 saatten az kalan belge görünür.
- **AC29.2** (L158) Given Kapandı, When seçici Bugün, Bu hafta ya da Bu ay yapılır, Then liste kapanış gününe göre süzülür; varsayılan Bugün'dür ve seçim yenilemeden sonra hatırlanır.
- **AC29.3** (L219) Given ay seçili ve tarihi okunamayan açık işler, When liste süzülür, Then tek satır kaç açık işin görünmediğini söyler ve yanında "Tüm dönemler" durur.
- **AC29.4** (L162) Given bütçesi yetmeyen, bütçesi girilmemiş, dönemi kapalı ve departmanı arşivli belgeler, When Masa açılır, Then her birinin nedeni kendi cümlesiyle yazar ve sunma kapalıdır.
- **AC29.5** (L26) Given sunulacak belge, When sunma teyidi açılır, Then onaycı adresi görünmez: "Onay e-postası departman onaycısına gider."
- **AC29.6** (L50, L151; L224 parçası) Given yeni üretilen onay linki, When satırda görünür, Then söz her yerde "onay linki"dir, link bir kez gösterilir ve kopyalanana kadar satır kapanmaz, başka satır açılmaz, bugünkü palet açılmaz, "Çıkış yap" çalışmaz; odak "Linki kopyala"ya gider. Pano izni kapalıyken elle kopyalama da kilidi açar. Dil değiştirmek serbesttir.
- **AC29.7** (L200) Given tek alıcılı ve yedekli sunma, When link görünür, Then her linkin yanında rol ve adres yazar (#95).
- **AC29.8** (L233) Given denemeleri tükenmiş onay e-postası, When Masa açılır, Then AC18.1'in 29'dan itibaren geçerli metni sağlanır ve PRODUCT O5 aynı PR'da "kendi grubunda görünür" der (`check-product-refs` yeşil).
  - AC18.1'in yerine geçen metin (eski hâli `docs/archive/ROADMAP-v3.md`'dedir; alttaki maddede "yukarıdaki metin" odur):
  - **Dilim 29'dan itibaren:** Then belge "E-posta ulaşmadı" grubunda görünür; kime ulaşmadığı (asıl onaycı, yedek onaycı ya da ikisi), alıcı adresi ve hatanın nedeni yazar. O dilime kadar yukarıdaki metin geçerlidir.
- **AC29.9** (L8, L198, L211) Given desteklenmeyen içerik ve okunamayan e-Fatura, When satır açılır, Then ilkinde tek cümle ve sebep listesi, ikincisinde düzeltilmiş e-Fatura isteme yazar; "yeniden yükle" e-Fatura'da yazmaz (#168). Tek çıkış Elden çıkar'dır. Sözler K29.3 tablosundaki gibidir.
- **AC29.10** (L20) Given arşivli departmanın belgesi, When Masa'da görünür, Then departmanın yanında "(arşivli)" yazar (#164).
- **AC29.11** (L19) Given departman bütçeleri, When ayın kapalı olup olmadığı sorulur, Then yalnız ayın bütün bütçeleri kapalıysa ay kapalıdır; bütçesi hiç girilmemiş departman sayılmaz. Kural tek yardımcıdadır.
- **AC29.12** (L11, L154) Given kısa tutar ve İngilizce arayüz, When gösterilir, Then kalan aşağı, eksik yukarı yuvarlanır; İngilizcede `₺497,431.90`, `2026-12-13 09:40` ve `81%` yazar (bu yılın kısa biçimi K27.4'ün cevabına uyar); sayı 1 ise söz tekildir ("1 document").
- **AC29.13** (L164, L210) Given bütçe çubuğu, When çizilir, Then genişliği yüzde sınıfıyla verilir (`design-lock` yeşil) ve arduvaz parçanın anlamı yanındaki yazıda da okunur. Yetmezse tasarıma dönülür.
- **AC29.14** (L197) Given USD fatura, When Masa'da görünür, Then tutar kendi para birimiyle yazılır, TR "1.250,00 USD", EN "1,250.00 USD"; ₺ hiç çıkmaz. Belge "Düzeltilemeyenler"dedir, sebebi "Para birimi: USD"dir ve bu grubun toplamı yazılmaz (#165).
- **AC29.15** (L98) Given Masa, When `1`–`5` tuşlarına basılır, Then hiçbir şey olmaz; sekmeler ve sekme adresleri kalkmıştır.
- **AC29.16** (L221 parçası) Given 768 ve 1024 px, When dokunulan öğeler ölçülür, Then hepsi en az 40 px'tir ve alanları üst üste binmez; şeritteki "Ara", Kapandı seçicisi, hesap menüsünün satırları ve "Kayıtlı belgeyi aç" dahildir. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 30 — Masa 2: Satırdaki İşler

Kapsam: Tutmayan değeri satırda düzeltme, "Kaydet ve onaya sun", mükerrer, yeniden gönderme ve kaydedilmemiş değerle ayrılma.
Levhalar (5): `MasaKarantina`, `MasaSurerken`, `MasaSunmaOlmazsa`, `MasaCikis`, `YenidenGonderme`.
Satırlar (12): L15, L28, L51, L107, L108, L109, L110, L112, L113, L130, L160, L163.
Burada kanıtlanan parça: L111 (Masa), L221 (Masa işleri), L223 (Masa).
Şema etkisi: yok.
Bağımlılık: 29.
Kapsam dışı: bütün alanları düzeltme (33).

Girdi ön koşulu:
- **G30.1** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-30-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K30.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K30.2** Ayrılma sorusunun 33, 36 ve 37'nin de kullanacağı tek bir yerde nasıl kurulacağı.
- **K30.3** Süre dolması ve karar verilmesinin yeniden gönderme yanıtında bugün nasıl ayrıldığı, `dosya:satır` ile.

- **AC30.1** (L15) Given aynı fatura no, aynı ETTN ve aynı dosya çakışmaları, When satır açılır, Then "kayıtlı belge" ve durumu görünür; PDF'te fatura no düzeltilebilir, e-Fatura'da tek çıkış Elden çıkar'dır.
- **AC30.2** (L28) Given düzeltme kaydı tuttu ama sunma reddedildi, When yanıt gelir, Then "Düzeltme kaydedildi; belge sunulmadı: …" ve nedeni yazar; belge kapıdan geçmiş hâliyle durur.
- **AC30.3** (L163) Given işlem sırasında belgenin durumu değişti, When yanıt gelir, Then belge yeni yerinde açılır ve üstünde tek satır durur ("Belge sunulmadı; bütçe bu arada doldu.").
- **AC30.4** (L51, L130) Given yeniden gönderme, When süre dolmuş ya da karar verilmişse, Then sunucu iki hâli ayrı yanıtla söyler; belge "Süresi doldu"da ya da Kapandı'da açılır ve üstünde nedeni yazar.
- **AC30.5** (L107, L108) Given kaydedilmemiş değer, When N, başka satır, satırı ya da grubu kapatma, Esc, dönem değiştirme, "Belgeyi aç" ya da "Bütün alanları düzelt" denenir, Then her birinde "Yazılanlar silinsin mi?" satırın içinde sorulur; "Düzeltmeye dön" değeri korur.
- **AC30.6** (L111 parçası, L112) Given kaydedilmemiş değer, When "Çıkış yap" ya da üst menüden başka sayfa seçilir, Then sorulur; sekme kapatılır ya da yenilenirse tarayıcının kendi uyarısı çıkar.
- **AC30.7** (L109) Given yazılmış değer, When dil değişir, Then değer silinmez, biçimi yeni dile döner.
- **AC30.8** (L110) Given açık soru ya da teyit, When Ctrl ↵ basılır, Then hiçbir istek gitmez.
- **AC30.9** (L113, L160) Given düzeltme, iş ve sonuç, When cümleler değişir, Then alanın altındaki şeridin yeri baştan ayrılıdır ve hiçbir öğe yer değiştirmez (e2e kutu ölçümü).
- **AC30.10** (L223 parçası) Given kapısı geçen ama sunulamayan düzeltme, When Masa'da kaydedilecektir, Then `docs/DESIGN.md` §11.3'teki üç cümleden uygun olanı yazar (bütçe girilmemiş, dönem kapalı, bütçe eksik).
- **AC30.11** (L221 parçası) Given 768 ve 1024 px, When açılan satırdaki dokunulan öğeler ölçülür, Then hepsi en az 40 px'tir ve alanları üst üste binmez. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 31 — Yükleme Akışı

Kapsam: Yükleme sürerken Masa çalışır; sonuç hiçbir durumda kaybolmaz.
Levhalar (2): `BelgeYukleme`, `MasaDurum5`.
Satırlar (12): L55, L119, L120, L121, L122, L123, L124, L125, L126, L127, L153, L218.
Burada kanıtlanan parça: L221 (yükleme formu).
Şema etkisi: yok.
Bağımlılık: 29.
Kapsam dışı: telefonda yükleme (39); toplu yükleme.

Girdi ön koşulu:
- **G31.1** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-31-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K31.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K31.2** Süren yüklemenin sayfadan bağımsız yaşaması ve "Çıkış yap"tan sonra yüklemenin ve oturumunun ne olduğu, kanıtıyla.

- **AC31.1** (L119, L120, L55) Given tek departman, çok departman ve 20 departman, When form açılır, Then tek departman seçili, çok departman seçilmemiş gelir; form taşmaz; eksik olan "Yükle"nin yanında yazar ("Departman ve dosya seçilmedi.").
- **AC31.2** (L121) Given süren yükleme, When operatör Masa'da çalışır, Then satırlar, düzeltme ve kısayollar çalışır; yalnız form kilitlidir ve ikinci yükleme başlamaz.
- **AC31.3** (L127) Given yaklaşık 10 saniyeyi geçen bekleme, When form görünür, Then "Yükleniyor… Okuma birkaç dakika sürebilir." yazar ve form oynamaz.
- **AC31.4** (L122) Given biten yükleme, When operatörün açık satırı, teyidi, süren işi, paleti ya da menüsü varsa, Then ekran değişmez; formun yerinde "Yüklendi." ve "Yüklenen belgeyi aç" durur. Yoksa yeni belge açılır.
- **AC31.5** (L124, L126) Given yükleme sürerken sayfa değişti ya da çıkış yapıldı, When yükleme biter ya da düşer, Then istek arkada sürer; sonuç (hata dahil) Masa'ya dönünce formun yerinde görünür.
- **AC31.6** (L125) Given süren yükleme, When sekme kapatılır ya da yenilenir, Then tarayıcının uyarısı çıkar.
- **AC31.7** (L153) Given yanıtı kopan yükleme, When form bunu fark eder, Then "Yüklendi." yazmaz ve belge açılmaz; "Sunucudan yanıt gelmedi; belge yüklenmiş olabilir. Yeniden yüklemeden önce listeyi yenileyin." ve "Listeyi yenile" görünür.
- **AC31.8** (L123) Given kutunun dışına bırakılan dosya, When bırakılır, Then sayfa değişmez.
- **AC31.9** (L218) Given okunamayan PDF ya da görsel, When "Yeniden yükle"ye basılır, Then form eski belgenin departmanıyla açılır ve eskisinin listede kalacağını söyler; departman arşivliyse seçilmemiş gelir.
- **AC31.10** (L221 parçası) Given 768 ve 1024 px, When yükleme formundaki dokunulan öğeler ölçülür, Then hepsi en az 40 px'tir ve alanları üst üste binmez. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 32 — Belge 1: Sayfa

Kapsam: Ayrı Belge sayfası: durum, tutarlar, kontroller, kalemler, Geçerse, Geçmiş, fatura bölmesi ve eylemler; Finans'a salt okunur.
Levhalar (14): `Belge`, `Belge1024`, `BelgeFatura`, `BelgeFinans`, `BelgeIngilizce`, `BelgeUzun`, `BelgeSunma`, `BelgeDuzeltilemeyen`, `BelgeDuzeltilemeyen2`, `BelgeOnayda`, `BelgeKapandi`, `BelgeGoruntuleyici`, `BelgeGecmis`, `BHY_Belge`.
Satırlar (10): L5, L6, L7, L78, L80, L157, L165, L199, L201, L225.
Burada kanıtlanan parça: L221 (Belge), L224 (Belge).
Şema etkisi: yok.
Bağımlılık: 30.
Kapsam dışı: bütün alanları düzeltme (33).

Girdi ön koşulu:
- **G32.1** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-32-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K32.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K32.2** Belge'nin adresi ve geri davranışı; 40'ta telefonun geri hareketi buna dayanır, baştan öyle kurulur.
- **K32.3** FINANCE'in Belge'de gördüğü alanların ve maskelemenin ADR-0013 ile uyumu.

- **AC32.1** (L5, L6) Given PDF, görsel ve e-Fatura belgeleri, When Belge açılır, Then kontrol sayısı belgeden gelir ("n kontrolün n'si"); İskonto, Tevkifat, Belge iskontosu ve Ödenecek yalnız doluyken görünür.
- **AC32.2** (L7) Given geçerli, deneme köklü ve beş sorunlu imza hâli, When Belge açılır, Then imzanın durumu, "TEST KÖKÜ", imzalayan ve "İptal durumu denetlenmedi." yazar; PDF belgede imza satırı yoktur.
- **AC32.3** (L78) Given desteklenmeyen içerikli PDF ve görsel, When Belge açılır, Then sebep değeriyle yazar ("Para birimi: USD") (ADR-0020 §2).
- **AC32.4** (L199) Given hesabı tutmayan e-Fatura, When Belge açılır, Then hangi kontrolün tutmadığı görünür (#163).
- **AC32.5** (L80) Given kayıtlı belgesi reddedilmiş, elden çıkarılmış ya da ters kaydı yapılmış mükerrer, When Belge açılır, Then kendiliğinden açılmamıştır; kayıtlı belgenin yeni durumu ve "Bu belgeyi elden çıkarıp dosyayı yeniden yükleyin." yazar.
- **AC32.6** (L157) Given gösterilemeyen PDF ve alınamayan dosya, When bölme açılır, Then "Tarayıcı bu PDF'i burada gösteremiyor." ve "Yeni sekmede aç" ya da "Fatura alınamadı." ve "Yeniden dene" görünür; belgenin geri kalanı çalışır.
- **AC32.7** (L165) Given FINANCE oturumu, When defterden bir belge açılır, Then sayfa salt okunurdur: üstte "← Bütçe"; eylem, ‹ › ve sayaç yoktur.
- **AC32.8** (L201) Given Belge, When kalemler ve tutarlar görünür, Then "Kalemler" başlığı bir kezdir ve Net sütunu öteki tutarlarla hizalıdır (#166, #167).
- **AC32.9** (L225) Given Bugün seçiliyken bu ay kapanmış belge, When Belge'den Masa'ya dönülür, Then Kapandı o belgeyi gösteren en dar aralığa geçer ve satır görünür; yenilemeden sonra hatırlanan seçim Bugün'dür. Seçili aralık zaten gösteriyorsa değişmez. Bu aydan önce kapanan belge Masa'da yoktur.
- **AC32.10** (L224 parçası) Given Belge'de kopyalanmamış onay linki, When palet, "Çıkış yap", ‹ ›, "← Masa" ya da Kapat denenir, Then çalışmaz ve odak "Linki kopyala"ya gider.
- **AC32.11** (L221 parçası) Given 768 ve 1024 px, When dokunulan öğeler ölçülür, Then hepsi en az 40 px'tir ve alanları üst üste binmez; "Ham XML'i indir", "Yeni sekmede aç" ve "Kayıtlı belgeyi aç" dahildir. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 33 — Belge 2: Düzeltme

Kapsam: Başlık alanları, "Bütün alanları düzelt" ve sekiz kontrolde "Hesaplananı yaz"; e-Fatura'da hiçbir alan değişmez.
Levhalar (6): `BelgeDuzelt`, `BelgeDuzelt1024`, `BelgeBuyuk`, `BelgeKarantina`, `BelgeSonuc`, `Duzeltme`.
Satırlar (6): L29, L30, L79, L81, L203, L223.
Burada kanıtlanan parça: L111 (Belge), L221 (düzeltme).
Şema etkisi: yok.
Bağımlılık: 32.
`docs/PRODUCT.md` değişir: Q1, Q2, Q6 (ADR-0024 §1; AC15.11, AC23D.2 ve AC23D.7'nin yeni metni).
Kapsam dışı: kalem ekleme ve silme; kalem açıklamasını değiştirme.
Not: Bütün alanlar tablosunda sütun enleri orantılıdır; 1200 ve üstünde değer, not ya da düğme değişince sütun kaymaz. Çok uzun tutarda sütun büyür, tutar kesilmez; bu bilinçlidir. 768'deki levhada kalan 3,5 px'lik kayma kodda taklit edilmez.

Girdi ön koşulu:
- **G33.1** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-33-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K33.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K33.2** Sunucunun e-Fatura'da departman değişikliğini reddetmesinden önce, onu gönderebilen eski ekranın kalktığı.

- **AC33.1** (L29) Given karantinadaki PDF, When 768 px ve üstünde "Bütün alanları düzelt"e basılır, Then kalemler ve başlık tutarları yerinde açılır; kalem eklenmez, silinmez, oranlar listeden seçilir. İlk açılışta yalnız tutmayan değer ve dört başlık alanı açıktır.
- **AC33.2** (L30) Given sekiz kontrol türünün her biri, When tutmaz, Then "Hesaplananı yaz" yalnız sonuç tarafına yazar (satır KDV'si, ara toplam, başlık KDV, tevkifat, KDV dahil toplam, ödenecek). Satır net ya da belge iskontosu tutmuyorken düğme hiçbir kontrolde çıkmaz. Bir kontrol ötekini kendiliğinden düzeltmez. Her tür birim testlidir; hesap tam sayı kuruştur.
- **AC33.3** (L81) Given birden çok değişmiş alan, When kaydedilir, Then tek istekle kaydolur ve her alan eski ve yeni değeriyle ayrı yazılır.
- **AC33.4** (L79) Given `source = EINVOICE_XML` belge, When departman dahil herhangi bir alan düzeltilmek istenir, Then `409` döner ve ekranda düzeltme yolu yoktur; AC15.11, AC23D.2 ve AC23D.7'nin 33'ten itibaren geçerli metinleri sağlanır.
  - AC15.11'in yerine geçen metin (eski hâli `docs/archive/ROADMAP-v3.md`'dedir; alttaki maddede "yukarıdaki metin" odur):
  - **Dilim 33'ten itibaren (ADR-0024 §1):** Given aynı belge, When `department_id` dahil herhangi bir alan düzeltilmek istenir, Then `409` döner; tek çıkış `DISCARD`'dır. O dilime kadar yukarıdaki metin geçerlidir.
  - AC23D.2'nin yerine geçen metin (eski hâli `docs/archive/ROADMAP-v3.md`'dedir; alttaki maddede "yukarıdaki metin" odur):
  - **Dilim 33'ten itibaren (ADR-0024 §1):** Then not şunu söyler: tedarikçinin rakamları tutmuyor; elden çıkar ya da düzeltilmiş fatura iste. Departman değişikliğinden söz etmez, çünkü hiçbir alan değişmez. O dilime kadar yukarıdaki metin geçerlidir.
  - AC23D.7'nin yerine geçen metin (eski hâli `docs/archive/ROADMAP-v3.md`'dedir; alttaki maddede "yukarıdaki metin" odur):
  - **Dilim 33'ten itibaren (ADR-0024 §1):** "ya da departmanı düzeltilir" koşulu kalkar, çünkü e-Fatura'da departman değişmez. Dilim 33'ten önce departmanı düzeltilmiş belgenin başlığı korunur ve yapay zekâdan söz etmez. O dilime kadar yukarıdaki metin geçerlidir.
- **AC33.5** (L203) Given ETTN'siz eski e-Fatura, When departman değişikliği denenir, Then `500` değil `409` döner (#80).
- **AC33.6** (L223) Given doğru düzeltilmiş ama sunulamayan belge, When kaydedilecektir, Then tek cümle yazar; ay adı belgenin ayıdır. TR "Kaydedilir ama sunulamaz: Aralık bütçesi girilmedi." / EN "It can be saved but not submitted: no budget entered for December." · TR "Kaydedilir ama sunulamaz: Kasım 2026 dönemi kapalı." / EN "It can be saved but not submitted: the November 2026 period is closed." · TR "Kaydedilir ama sunulamaz: bütçede <tutar> eksik." / EN "It can be saved but not submitted: <tutar> short in the budget."
- **AC33.7** (L111 parçası) Given Belge'de kaydedilmemiş değer, When ‹ ›, "← Masa", "Çıkış yap" ya da üst menü denenir, Then yerinde sorulur.
- **AC33.8** (L221 parçası) Given 768 ve 1024 px, When dokunulan öğeler ölçülür, Then hepsi en az 40 px'tir; basınca düzeltilen değerler dahildir (dokunma alanı üstündeki adı da kaplar) ve alanları üst üste binmez. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 34 — Bütçe Okuma Modelleri ve CSV

Kapsam: Bütçe sayfasının verisi ve yeni CSV biçimi. Ekran değişmez.
Satırlar (7): L34, L82, L83, L84, L85, L86, L87.
Şema etkisi: yok.
Bağımlılık: hazırlık PR'ı.
`docs/PRODUCT.md` değişir: P3 (ADR-0024 §2).
Kapsam dışı: Bütçe ekranı (35, 36).

Girdi ön koşulu:
- **G34.1** Ürün sahibi, defter CSV'sini bugün okuyan bir kişi ya da araç olup olmadığını söylemiştir.

Keşif ön koşulu:
- **K34.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K34.2** Birikimli tutarın sayfa ve süzgeçle birlikte nasıl doğru kalacağı.

- **AC34.1** (L82) Given departman ve ay, When Bütçe yanıtı okunur, Then onay bekleyen ve sunulamayan belgeler listededir; onay bekleyen toplamı Masa'nınkiyle aynıdır.
- **AC34.2** (L34, L83, L84) Given defter yanıtı, When okunur, Then onaylayan rol (asıl ya da yedek) ve saklanan tedarikçi adı yanıttadır.
- **AC34.3** (L85) Given birden çok sayfalık defter, When sayfalar gezilir, Then kayıtlar yeniden eskiye gelir ve birikimli tutar sunucudan, sayfalar arasında tutarlıdır.
- **AC34.4** (L86) Given arşivli departman ve kapalı dönem, When yanıt okunur, Then departmanın arşivi ve dönemin kapanış günü yanıttadır.
- **AC34.5** (L87) Given defterin CSV'si, When indirilir, Then ayırıcı `;`, başta BOM, her dilde Türkçe başlıklar vardır: İşlendi, Dönem, Departman, Tür, Fatura no, Tedarikçi, VKN/TCKN, Tutar (TL), Gerekçe, Yapan. Tutar lira ve virgüllüdür (`96420,00`), binlik ayırıcı ve kesme işareti yoktur, ters kayıt eksi sayıdır (`-74300,00`). Kimlik "VKN 6130587214" ya da maskeli "TCKN 123******45"tir. "=" ile başlayan hücre yoktur; toplam deftere kuruşu kuruşuna eşittir (AC10.5). Dosya Excel'de açılarak denenir.

## Dilim 35 — Bütçe 1: Grafik ve Defter

Kapsam: Grafik, deneme alanı, dönem sekmeleri, defter ve CSV bağlantısı.
Levhalar (11): `Butce`, `ButceDeneme`, `Butce1024`, `Butce768`, `ButceKismenKapali`, `ButceKapaliDonem`, `ButceSonrakiAy`, `ButceUzun`, `ButceIngilizce`, `ButceDefter`, `BHY_Butce`.
Satırlar (3): L33, L35, L166.
Burada kanıtlanan parça: L221 (Bütçe).
Şema etkisi: yok.
Bağımlılık: 32, 34.
Kapsam dışı: bütçe değiştirme, dönem kapatma ve ters kayıt (36); bunlar eski pencereleriyle çalışmayı sürdürür.

Girdi ön koşulu:
- **G35.1** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-35-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K35.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K35.2** Masa ile Bütçe'nin aynı sayıyı tek kaynaktan aldığı, `dosya:satır` ile.

- **AC35.1** (L35) Given bütçesi dolu, 0 ve girilmemiş departmanlar, When grafik açılır, Then "Kalan" her yerde bütçe − deftere işlenen − onay bekleyendir ve toplamlar defterle tutar. Bütçe 0 ise "Aralık bütçesi 0,00.", girilmemişse "Aralık bütçesi girilmedi." yazar ve çubuk çizilmez. Deneme alanı hiçbir şey kaydetmez.
- **AC35.2** (L33) Given defter, When tür süzgeci ve sayfa değişir, Then 25'erli sayfa gelir, eski satırlar soluk durur; "CSV indir" ve toplam süzgecin tamamıdır. Süzgeç seçiliyken Birikimli yoktur.
- **AC35.3** (L166) Given defterden açılmış Belge, When "← Bütçe"ye basılır, Then aynı ay, departman, sayfa ve satıra dönülür.
- **AC35.4** (L221 parçası) Given 768 ve 1024 px, When dokunulan öğeler ölçülür, Then hepsi en az 40 px'tir, alanları üst üste binmez ve defter tablosu taşmaz. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 36 — Bütçe 2: Bütçe, Dönem, Ters Kayıt

Kapsam: Bütçe girme ve değiştirme, dönem kapatma döngüsü ve ters kayıt; hepsi yerinde.
Levhalar (3): `ButceDegistir`, `DonemKapatma`, `TersKayit`.
Satırlar (4): L31, L32, L36, L37.
Burada kanıtlanan parça: L111 (Bütçe), L221 (Bütçe işleri).
Şema etkisi: yok.
Bağımlılık: 35.
Kapsam dışı: kapalı dönemi yeniden açma (#29).

Girdi ön koşulu:
- **G36.1** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-36-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K36.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.

- **AC36.1** (L31) Given bitmemiş ay, When dönem kapatma görünür, Then düğme kapalıdır ve "Ay sonundan sonra kapatılabilir." yazar; sunucu da 409 `PERIOD_NOT_ENDED` döner.
- **AC36.2** (L32) Given birden çok seçili departman, When ikinci istekte yanıt kopar, Then sıra durur; kapanan kapalı kalır ve yeniden denenmez. Her satırda sonucu yazar: "Kapandı · tarih", "Yanıt gelmedi; kapanmış olabilir.", "Sıra gelmedi; dönemi açık." Teyit açıkken sunulan yeni belge "Kapanmadı: onay bekleyen belge var." verir.
- **AC36.3** (L36) Given işlenen ve onay bekleyen toplamının altında yeni bütçe, When kaydedilir, Then tek cümle nedenini yazar (`LIMIT_BELOW_COMMITTED`) ve bütçe değişmez.
- **AC36.4** (L37) Given sonraki ayın sekmesi, When bütçe girilir, Then kaydedilir ve o ayda görünür.
- **AC36.5** (L111 parçası) Given Bütçe'de kaydedilmemiş değer, When "Çıkış yap" ya da üst menü denenir, Then ortadaki pencerede sorulur ve dönüş düğmesi "Forma dön"dür.
- **AC36.6** (L221 parçası) Given 768 ve 1024 px, When bütçe, dönem ve ters kayıt adımlarındaki dokunulan öğeler ölçülür, Then hepsi en az 40 px'tir ve alanları üst üste binmez. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 37 — Yönetim

Kapsam: Satır içinde formlar ve teyitler, olay kaydı ve eşzamanlı düzenlemede durma.
Levhalar (9): `Yonetim`, `Yonetim1024`, `Yonetim768`, `YonetimUzun`, `YonetimIngilizce`, `YonetimAdimlar`, `YonetimKullanici`, `YonetimOlay`, `BHY_Yonetim`.
Satırlar (9): L46, L48, L88, L89, L90, L91, L174, L175, L202.
Burada kanıtlanan parça: L111 (Yönetim), L221 (Yönetim).
Şema etkisi: yok.
Bağımlılık: 25.
`docs/PRODUCT.md` değişir: departman güncellemesi (ADR-0024 §3) ve yeni hata kodu.

Girdi ön koşulu:
- **G37.1** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-37-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K37.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K37.2** Eşzamanlılık denetiminin istemciyle birlikte nasıl değişeceği; eski istemcinin isteğine ne olacağı.
- **K37.3** Bu dilim L111'in yalnız Yönetim parçasını kanıtlar; satır Dilim 38'de kapanır (ADR-0031). Masa, Belge ve Bütçe için kapandı yazılmaz.

- **AC37.1** (L90) Given iki FINANCE oturumu aynı departmanı açtı, When biri kaydettikten sonra öteki kaydeder, Then ikincisi yeni bir hata koduyla reddedilir, olay yazılmaz ve "Kaydedilmedi; departman bu arada değişmiş." görünür. Karşılaştırma formun açıldığı andaki ad, onaycı ve yedekledir (ADR-0024 §3); eşzamanlı istek testlidir.
- **AC37.2** (L88) Given hiçbir şeyin değişmediği form, When "Kaydet" denenir, Then istemci istek göndermez.
- **AC37.3** (L89) Given güncel ama değişiklik içermeyen istek sunucuya geldi ya da eskiden gelmiş, When olay kaydı okunur, Then olay yazılmıştır ve "Değişiklik yok" diye okunur (ADR-0012 §3).
- **AC37.4** (L46, L91, L202) Given olay kaydı, When okunur, Then yapan e-postasıyla, sistemin yaptığı "sistem" diye yazar; "Departman açıldı" yedek onaycıyı da gösterir; olay kaydının dört kusuru kapanmıştır (#97, #98, #101, #102).
- **AC37.5** (L48) Given yedek onaycı asılla aynı adres, When kaydedilir, Then hata alanın altında yazar.
- **AC37.6** (L174) Given son aktif FINANCE hesabı, When satır açılır, Then "Pasife al…" baştan kapalıdır ve nedeni yanındadır.
- **AC37.7** (L175) Given üç bölümden birinin isteği düşer, When Yönetim açılır, Then ötekiler çalışır ve düşen bölüm kendi yerinde "Yeniden dene" gösterir.
- **AC37.8** (L111 parçası) Given Yönetim'de kaydedilmemiş değer, When "Çıkış yap" ya da üst menü denenir, Then ortadaki pencerede sorulur ve dönüş düğmesi "Forma dön"dür.
- **AC37.9** (L221 parçası) Given 768 ve 1024 px, When dokunulan öğeler ölçülür, Then hepsi en az 40 px'tir ve alanları üst üste binmez. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 38 — Klavye ve Palet

Kapsam: Dört sayfanın paleti, yardımı ve kısayolları.
Levhalar (16): `KlavyeYardimi`, `KlavyeYardimi768`, `KlavyeYardimiBelge`, `KlavyeYardimiButce`, `KlavyeYardimiYonetim`, `KomutPaleti`, `KomutPaleti768`, `KomutPaletiIngilizce`, `KomutPaletiHaller`, `KomutPaletiBelge`, `KomutPaletiBelgeHaller`, `KomutPaletiButce`, `KomutPaletiButce768`, `KomutPaletiFinansHaller`, `KomutPaletiYonetim`, `KomutPaletiYonetimHaller`.
Satırlar (24): L52, L53, L92, L93, L94, L95, L96, L97, L99, L100, L101, L102, L103, L104, L105, L106, L111, L114, L115, L116, L117, L118, L221, L224.
Şema etkisi: yok.
Bağımlılık: 33, 36, 37.
Kapsam dışı: üretime geçiş (38'de üretime geçilmez; üretim Savak'a 42B'nin v4.0.0 mührüyle geçer, ADR-0023 §7); telefonda arama ve hesap menüsü (41).

Girdi ön koşulu:
- **G38.1** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-38-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K38.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K38.2** L221 bu dilimde kapanır: 27, 29, 30, 31, 32, 33, 35, 36 ve 37'nin 768 ve 1024 ölçümleri yerindedir. Biri eksikse ■ DUR ve SOR.
- **K38.3** Aramadaki Türkçe harf eşlemesinin, sunucudaki fatura no normalleştirmesinden ayrı durduğu.
- **K38.4** L111 bu dilimde kapanır: Masa (30), Belge (33), Bütçe (36) ve Yönetim (37) kanıtları yerindedir. Biri eksikse ■ DUR ve SOR.

- **AC38.1** (L52, L102) Given her sayfa, When yardım açılır, Then yalnız o sayfada çalışan tuşlar görünür; tek tuşlu kısayollar yazı alanında, teyit, form ya da pencere açıkken, iş sürerken ve Ctrl, ⌘ ya da Alt ile çalışmaz.
- **AC38.2** (L92, L93) Given arama, When tedarikçi adı, "inv" ya da "sahin" yazılır, Then ad, INV2026 ve Şahin bulunur; büyük/küçük ve Türkçe harf fark etmez.
- **AC38.3** (L94, L95) Given 8'den çok ve sıfır sonuç, When palet arar, Then "İlk 8 belge görünüyor; yazmayı sürdürün." ya da "Sonuç yok. Arama yalnız Masa'daki belgelerde yapılır." yazar.
- **AC38.4** (L96) Given Masa ve Belge paleti, When belgeler geç gelir ya da alınamaz, Then ikisinde de "Belgeler yükleniyor…" ya da "Belgeler alınamadı." ve "Yeniden dene" görünür; bu sırada komutlar çalışır.
- **AC38.5** (L97, L53) Given Masa paleti, When açılır, Then "Gruba git" seçili dönemin dolu gruplarını sayılarıyla gösterir; sekme süzgeçleri ve "Dil" satırı yoktur.
- **AC38.6** (L99, L100, L101) Given Shift D ve Sıradaki iş, When basılır, Then Shift D dönem seçicinin sırasıyla gezer; Sıradaki iş, sunulamayanlar dışında bütün Sizde'yi, ay seçiliyken yalnız o ayda görünenleri gezer.
- **AC38.7** (L103, L106) Given süren iş, When Ctrl K basılır, Then palet açılmaz ve tuş tarayıcıya geçmez. Pencerenin dışına basınca palet kapanır.
- **AC38.8** (L104) Given yapılamayan iş, When kısayolu basılır, Then neden görünüyorsa odak ona gider, görünmüyorsa sonuç yerinde tek cümle yazar.
- **AC38.9** (L105) Given kaydedilmemiş değer, When paletten başka yere gidilir, Then paletin içinde sorulur ve "Düzeltmeye dön" (Finans'ta "Forma dön") değeri korur.
- **AC38.10** (L114, L115, L116, L117, L118) Given FINANCE paleti, When açılır, Then departmanlar sayfadaki sırayla görünür, bütçesi olmayan "bütçe girilmedi" der; "Bütçeyi değiştir…", Klavye kısayolları ve Yönetim satırları vardır; "Zarf limiti" ve "Tüm dönemler" yoktur.
- **AC38.11** (L224) Given Masa ve Belge'de kopyalanmamış onay linki, When arama, palet ya da "Çıkış yap" denenir, Then açılmaz ve çalışmaz; odak "Linki kopyala"ya gider ve düğme ekranda görünür. Dil değiştirmek serbesttir. Kanıt masaüstü genişliğindedir; telefonda arama ve menü 41'de geldiği için telefon genişliğindeki e2e oradadır (AC41.9).
- **AC38.12** (L221) Given 768 ve 1024 px, When palet ve yardım dahil bütün masaüstü sayfaları ölçülür, Then dokunulan her şey en az 40 px'tir ve alanları üst üste binmez: "Ham XML'i indir", şeritteki "Ara", Kapandı seçicisi, hesap menüsünün satırları, basınca düzeltilen değerler, "Yeni sekmede aç" ve "Kayıtlı belgeyi aç" adlarıyla ölçülür. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).
- **AC38.13** (L111) Given Masa, Belge, Bütçe ve Yönetim'de kaydedilmemiş değer, When "Çıkış yap" ya da üst menü denenir, Then dördünde de sorulur (e2e dördünde).

## Dilim 39 — Telefon 1: Masa ve Yükleme

Kapsam: 767 px ve altında Masa ve yükleme. Aynı kod, söz ve sayılar; yalnız yerleşim değişir.
Levhalar (3): `MasaTelefon`, `MasaTelefonHaller`, `BelgeYuklemeTelefon`.
Satırlar (15): L57, L131, L132, L133, L134, L135, L136, L137, L138, L139, L140, L141, L142, L169, L207.
Burada kanıtlanan parça: L56 (Masa ve yükleme).
Şema etkisi: yok.
Bağımlılık: 31, 38.
Kapsam dışı: arama ve hesap menüsü 41'dedir (L170, L171), levhada şeritte dursalar da; telefonda Belge (40); Savak çekim ekranı; fotoğraf küçültme.

Girdi ön koşulu:
- **G39.1** Gerçek iPhone ve Android deneme için hazırdır.
- **G39.2** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-39-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K39.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K39.2** ■ DUR ve SOR: 41'e kadar telefonda şeritte ne durur? Levhada arama simgesi ve hesap menüsü vardır, ikisi de 41'de gelir.

- **AC39.1** (L57, L132, L133) Given telefonda uzun gruplar, When Masa açılır, Then grupta 3 satır görünür, altında "Kalan N belgeyi göster" / "gizle" durur; 12 saatten az kalan belge hiç gizlenmez. Sizde ve Başkasında dönemden bağımsızdır; ay toplamı ve grup tutarı yoktur.
- **AC39.2** (L134) Given seçilmiş departman ya da yazılmış değer, When satırdan ya da sayfadan ayrılınır, Then sorulur.
- **AC39.3** (L135, L136, L137, L138) Given Savak'ın açtığı belge ya da form, When açılır ya da belge başka gruba geçer, Then başlığıyla ekranın üst kısmına gelir; operatörün dokunduğu satır yerinden oynamaz; bağlar sayfayı başa atmaz (e2e konum ölçümü).
- **AC39.4** (L169) Given telefonda yükleme, When form açılır, Then tek düğme "Dosya seç"tir ve bir seferde tek dosya seçilir; sürükleme sözü yoktur.
- **AC39.5** (L139, L140) Given yüklerken kopan bağlantı, When telefon sayfaya döner, Then "Sunucudan yanıt gelmedi; belge yüklenmiş olabilir…" ve "Listeyi yenile" görünür; liste kendiliğinden de yenilenir.
- **AC39.6** (L131, L141, L142, L207) Given gerçek iPhone ve Android, When yükleme denenir, Then klavye açıkken alan ve düğmeler görünür; "Dosya seç" menüsü, kamera ve fotoğraf türü yazılır; kilitlenip dönünce sonuç kaybolmaz; akış sekme kapatma uyarısına dayanmaz. iPhone fotoğrafı HEIC gelirse ürün sahibine sorulur.
- **AC39.7** (L56 parçası) Given 320, 375, 430 ve 767 px, When Masa ve yükleme açılır, Then sayfa yatay kaymaz ve dokunulan her şey en az 44 px'tir. Dilim 375 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 40 — Telefon 2: Belge ve Fatura

Kapsam: Telefonda Belge, tam ekran fatura ve geri hareketi.
Levhalar (4): `BelgeTelefon`, `BelgeTelefonHaller1`, `BelgeTelefonHaller2`, `FaturaTelefonHaller`.
Satırlar (6): L143, L144, L147, L167, L168, L208.
Burada kanıtlanan parça: L56 (Belge ve fatura), L225 (telefon).
Şema etkisi: yok.
Bağımlılık: 28, 33, 39.
Kapsam dışı: arama ve hesap menüsü 41'dedir (L170, L171), levhada şeritte dursalar da; değer yazma ("Hesaplananı yaz" dışında).

Girdi ön koşulu:
- **G40.1** Gerçek iPhone ve Android deneme için hazırdır.
- **G40.2** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-40-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K40.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K40.2** Geri hareketi, kaydedilmemiş değer sorusu ve açık faturanın üst üste geldiği hâller ve sırası.

- **AC40.1** (L143) Given telefonda Belge, When telefonun geri hareketi yapılır, Then "← Masa" ile aynı yere dönülür; kaydedilmemiş değer varsa sorulur, açık fatura varsa yalnız o kapanır (e2e geri; iPhone'da kenardan kaydırma, Android'de geri).
- **AC40.2** (L144; L225 parçası) Given ‹ › ile gezilmiş belgeler, When Masa'ya dönülür, Then son bakılan belgenin grubu ve satırı açık, ekrandadır; belge kapanmışsa Kapandı aralığı AC32.9'daki gibi geçici genişler.
- **AC40.3** (L167) Given görsel ve e-Fatura, When "Faturayı göster"e basılır, Then Savak'ta tam ekran açılır ve sorun cümlesi başlığın altındadır; kapanınca Belge'de aynı yere dönülür.
- **AC40.4** (L168) Given tutmayan kontrol, When Belge açılır, Then "Hesaplananı yaz: tutar" düğmelerin ilkidir; basınca düğmeler yer değiştirmez.
- **AC40.5** (L147, L208) Given gerçek iPhone ve Android, When PDF yeni sekmede açılıp dönülür, Then açılıp açılmadığı, indirilip indirilmediği, Belge'nin ve yazılan değerin yerinde olup olmadığı yazılır. Telefon arkadaki sekmeyi yenileyip değeri siliyorsa çözüm ürün sahibine sorulur.
- **AC40.6** (L56 parçası) Given 320, 375, 430 ve 767 px, When Belge ve fatura açılır, Then sayfa yatay kaymaz ve dokunulan her şey en az 44 px'tir. Dilim 375 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 41 — Telefon 3: Bütçe, Arama, Hesap Menüsü

Kapsam: Telefonda Bütçe (Finans, salt okuma), Yönetim adresi, arama ve hesap menüsü. Telefon düzeni bu dilimle tamamlanır.
Levhalar (3): `AramaMenuTelefon`, `ButceTelefon`, `ButceTelefonHaller`.
Satırlar (9): L49, L56, L170, L171, L172, L226, L227, L228, L229.
Burada kanıtlanan parça: L224 ve L225 (telefon).
Şema etkisi: yok.
Bağımlılık: 36, 38, 40.
Kapsam dışı: telefonda bütçe değiştirme, dönem kapatma, ters kayıt, deneme alanı, "CSV indir" ve Yönetim; Finans'ın araması.

Girdi ön koşulu:
- **G41.1** Gerçek iPhone ve Android deneme için hazırdır.
- **G41.2** Tasarım kaynağı klasörü (`~/spendgate-kaynak/savak-41-<tarih>/`) hazırdır: notlar, dilimin satırları, bu bölümdeki levhalar ve stil dosyaları; `SHA256SUMS` tutar, tuval sürümü `docs/DESIGN.md`'dekiyle aynıdır.

Keşif ön koşulu:
- **K41.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K41.2** Telefonda Bütçe'nin tuvaldeki stil dosyası (`savak-butce-telefon.css`) okunur; hazırlık PR'ında okunmamıştı. Ölçüleri `docs/DESIGN.md` §10.7 ile karşılaştırılır.
- **K41.3** L56 bu dilimde kapanır: 28, 39 ve 40'ın telefon genişliği kanıtları yerindedir. Biri eksikse ■ DUR ve SOR.

- **AC41.1** (L170) Given telefonda OPERATOR, When şeritteki simgeye basılır, Then arama tam ekran açılır; simgenin ve kutunun adı "Belge ara" / "Search documents"tır, boşken "Fatura no, VKN, tedarikçi ya da dosya adı yazın." / "Type an invoice no, tax ID, supplier or file name." yazar. Sonuçta fatura no (okunamadıysa dosya adı), altında tedarikçi · departman, sağda grup adı durur; basınca Belge açılır ve "← Masa" belgenin satırına döner. "Belgeler yükleniyor…" ve "Belgeler alınamadı." Masa'dan ve Belge'den açılan aramada aynıdır.
- **AC41.2** (L171) Given her rol, When hesap menüsü açılır, Then e-posta, rol, dil ve "Çıkış yap" vardır. Finans'ta arama yoktur. Kaydedilmemiş değer varken sonuç seçmek ve "Çıkış yap" sorar; dil değişince değer kalır.
- **AC41.3** (L226) Given açık arama ya da menü, When telefonun geri hareketi yapılır, Then yalnız o kapanır (e2e geri ve gerçek telefon).
- **AC41.4** (L227) Given gerçek iPhone ve Android'de açık klavye, When arama yapılır, Then kutu ve sonuçlar görünür kalır.
- **AC41.5** (L172) Given 767 px ve altında FINANCE, When Bütçe açılır, Then aynı ayda masaüstüyle aynı rakam, sıra ve sözler görünür; defter toplamı tutar; değiştiren düğme, deneme ve "CSV indir" yoktur. Açılan departmanda sırayla onay bekleyenler, "Sunulamayanlar" / "Cannot be submitted" ("Toplama girmez." / "Not in the total.") ve defter durur. Birden çok departman açık kalabilir; ay değişince hepsi kapanır; dokunulan satır oynamaz. Sayfa sonunda bir kez "Bütçe değiştirme, dönem kapatma ve ters kayıt masaüstünde yapılır." / "Changing a budget, closing a period and reversing an entry are done on desktop." yazar. Departman yoksa "Henüz departman yok. Önce masaüstünde, Yönetim'de departman açın." / "No departments yet. Open one in Administration on desktop first." görünür.
- **AC41.6** (L228) Given telefonda defterden açılmış Belge, When "← Bütçe"ye basılır ya da telefonun geri hareketi yapılır, Then aynı ay, departman, süzgeç, sayfa ve satıra dönülür; satır açık ve ekrandadır (e2e 375 px).
- **AC41.7** (L229) Given gerçek iPhone ve Android, When ay listesine dokunulur, Then telefonun kendi listesi görünür ve sonraki ay, bu ay ve önceki bütün aylar seçilebilir.
- **AC41.8** (L49) Given telefonda FINANCE, When Yönetim adresi açılır, Then "Yönetim masaüstünde açılır." ve "← Bütçe" / "Administration opens on desktop." ve "← Budget" görünür (e2e 375 px).
- **AC41.9** (L224 ve L225 parçaları) Given telefonda kopyalanmamış onay linki, When arama ya da "Çıkış yap" denenir, Then çalışmaz ve odak "Linki kopyala"ya gider. Given aramadan açılan kapanmış belge, When Masa'ya dönülür, Then Kapandı aralığı AC32.9'daki gibi geçici genişler.
- **AC41.10** (L56) Given 320–767 px, When Onaycı, Masa, yükleme, Belge, fatura, Bütçe, arama ve hesap menüsü açılır, Then hiçbirinde sayfa yatay kaymaz. Dilim 375 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 42 — Temizlik

Kapsam: Eşik'ten iz kalmaz: `screens.css`, eski token'lar, iki eski yazı tipi ve eski bileşenler silinir; `docs/DESIGN.md`'nin geçiş tablosu kalkar.
Satırlar (4): L185, L188, L189, L205.
Şema etkisi: yok.
Bağımlılık: 25–41.
Kapsam dışı: yeni davranış.
Not: L214 (Safari ve Firefox), L215 (ekran okuyucu ve %200 yakınlaştırma) ve L216 (768–1199 dokunmatik tablet) sahipsizdir ve sayıma girmez. Bu dilimin canlı kontrolüne alınıp alınmayacaklarına ürün sahibi bu dilimin planında karar verir.

Keşif ön koşulu:
- **K42.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K42.2** Eşik sınıflarını, token'larını ve arşivdeki metni gösteren "DESIGN §" atıflarını hâlâ kullanan bütün yerler, `dosya:satır` ile.
- **K42.3** L214–L216 için ürün sahibinin kararı.

- **AC42.1** (L188) Given `screens.css`, Eşik token'ları, iki eski yazı tipi ve eski bileşenler silinmiş, When her sayfanın silmeden önceki ve sonraki ekran görüntüsü karşılaştırılır, Then fark yoktur ve bütün e2e yeşildir. Kodda arşivi gösteren "DESIGN §" atıfı kalmamıştır.
- **AC42.2** (L189) Given `e2e/design-audit.spec.ts`, When koşar, Then Savak'ın genişliklerinde ölçer (#46).
- **AC42.3** (L185) Given üretim paketi, When ana JS parçası ölçülür, Then boyutu 25'ten önceki ve sonraki değerleriyle yazılır; bölünüp bölünmeyeceği karara bağlanır (#93).
- **AC42.4** (L205) Given #111 ve #19, When dilim biter, Then ikisi de kanıtıyla kapanır.

## Dilim 42B — Mühür

Kapsam: `v4.0.0`: sürüm yazıları, `v3.0.0`'dan yükseltme ve geri dönüş provası, etiket. Üretim Savak'a v4.0.0 mührüyle geçer (ADR-0023 §7).
Satırlar (1): L222.
Şema etkisi: yok.
Bağımlılık: 42.
Kapsam dışı: yeni özellik; ad değişikliğinin 2., 3. ve 4. katmanı (44–46).

Girdi ön koşulu:
- **G42B.1** G25.2'de arşivlenen `v3.0.0` imajı ve yedeği yerindedir ve özetleri keşif dosyasındakiyle aynıdır.

Keşif ön koşulu:
- **K42B.1** 25–42'nin hiçbirinde migration uygulanmadığı `drizzle/` farkıyla gösterilir. Uygulandıysa geri dönüş yolu değişir (ADR-0021 §4b): ■ DUR ve SOR.
- **K42B.2** Bugünkü mühür tatbikatının (`npm run seal:drill`) `v3.0.0` → `v4.0.0` için neyi karşıladığı ve neyin eklenmesi gerektiği.

- **AC42B.1** (L222) Given `package.json`, imaj etiketleri ve `docs/PRODUCT.md` başlığı, When okunur, Then hepsi v4.0.0 yazar.
- **AC42B.2** (L222) Given arşivdeki `v3.0.0` yedeği, When boş ortama açılıp v4.0.0'a yükseltilir, Then açılış kapısı geçer; defter toplamları, yalnız-ekleme tablolarının satır sayısı ve dosya özetleri yedeğin manifest'iyle aynıdır.
- **AC42B.3** (L222) Given yükseltilmiş kurulum ve sonradan yazılmış bir kayıt, When `v3.0.0`'a dönülür, Then yolu eski kodun `db:check`'i belirler (ADR-0021 §4). Migration uygulanmadıysa arşivdeki `v3.0.0` imajı aynı veritabanında açılır ve kayıt durur.
- **AC42B.4** (L222) Given prova yeşil, When ürün sahibi onaylar, Then `v4.0.0` etiketlenir. Üretim yalnız ürün sahibinin açık komutuyla yükselir; 23:30–01:00 arasında yükseltilmez.

## Dilim 43 — Çıkarım Şeması

Kapsam: PDF ve görselden tedarikçi adı; okunamayan belgede neden ve alan dökümü. Son adımı `v4.1` mührüdür.
Satırlar (6): L1, L16, L190, L191, L192, L230.
Şema etkisi: ileri yönlü migration. Yeni alanlar boş geçilebilir. Sütunları bu dilimin kendi ADR'si belirler.
Bağımlılık: hazırlık PR'ı ve kendi ADR'si; sırası 42B'den sonradır. Dilim büyürse mühür 43B'ye ayrılır ve L230 orada kapanır.
`docs/PRODUCT.md` ve `docs/DATA.md` değişir.
Kapsam dışı: ad değişikliğinin hiçbir katmanı. Aynı mühürde 43 ile 45 birlikte bulunmaz.

Girdi ön koşulu:
- **G43.1** Çıkarım şeması ADR'si kabul edilmiştir. Şunları karara bağlar: "fatura değil" ayrı bir karantina nedeni mi, alan dökümü nerede durur, ad elle düzeltilebilir mi.
- **G43.2** Kayıtlı yanıtı yenileyecek tek gerçek sağlayıcı çağrısı için ürün sahibi anahtarı sağlar ya da çağrıyı kendisi yapar.

Keşif ön koşulu:
- **K43.1** Migration'ın `v4.0.0` verisinde etkisi ve ADR-0006 provasının planı.

- **AC43.1** (L190) Given bu dilim, When plan yapılır, Then G43.1'deki ADR `Accepted`'dır ve migration ona uyar.
- **AC43.2** (L1) Given adı okunan ve okunamayan PDF ve görsel, When belge oluşur, Then okunan ad saklanır ve Masa, Belge, Bütçe ve Onaycı'da görünür; okunamayanda başlık fatura no'dur. Ad güvenilmeyen metindir; kapıyı ve bütçeyi etkilemez.
- **AC43.3** (L16) Given fatura olmayan ya da okunamayan belge, When satır açılır, Then "Fatura değil" ya da okunan ve okunamayan alanların dökümü görünür.
- **AC43.4** (L191) Given yeni şema, When `npm run test:replay` ve `eval:ci` koşar, Then kayıtlı yanıt ve değerlendirme alanları yeni alanları kapsar ve yeşildir.
- **AC43.5** (L192) Given tedarikçi adı bir kişinin adı olabilir, When loglar taranır, Then ad loglarda yoktur ve `docs/DATA.md` yeni alanı ve saklama kuralını yazar.
- **AC43.6** (L230) Given dilimin son adımı, When `v4.1` mühürlenir, Then sürüm yazıları değişmiş, `v4.0.0`'dan yükseltme ve yedekten dönüş provası geçmiş (ADR-0021 §4b) ve etiket atılmıştır.

## Dilim 44 — Ad: Belgeler

Kapsam: Belgelerde ürünün adı Savak olur (ADR-0023 §1, katman 2).
Satırlar (1): L193.
Şema etkisi: yok.
Bağımlılık: 42B. 43'ü beklemez.
Kapsam dışı: `docs/archive/`, kabul edilmiş ADR'ler ve `docs/discovery/` (değişmez); komut, dosya, imaj, değişken ve veritabanı adları (45, 46).

Keşif ön koşulu:
- **K44.1** Eski adın belgelerde geçtiği yerler üç kümeye ayrılır: ürün adı, 45 ve 46'da değişecek teknik ad, tarihsel kayıt.

- **AC44.1** (L193) Given `docs/` ve `CLAUDE.md`, When eski ad aranır, Then yalnız arşiv, tarihsel kayıt ve henüz değişmemiş teknik adlar kalır. RUNBOOK'taki hiçbir komut değişmez; `check-product-refs` ve RUNBOOK kapsama testi yeşildir. Kilitli belgeler yamayla değişir.

## Dilim 45 — Ad: İmaj, Compose, Değişken, Betik

Kapsam: Ad değişikliğinin 3. katmanı. Son adımı `v4.2` mührüdür.
Satırlar (3): L194, L195, L231.
Şema etkisi: yok.
Bağımlılık: 44 ve `v4.1` etiketi. Dilim büyürse mühür 45B'ye ayrılır ve L231 orada kapanır.
`Durum:` satırı alan ADR'ler (ADR-0023 §10): ADR-0005 (§11), ADR-0007 (§8), ADR-0018 (§3), ADR-0019 (§3).
Kapsam dışı: üretimin hacim, veritabanı ve yedek adları (46); beş zorunlu CI işinin adı (değişmez).

Girdi ön koşulu:
- **G45.1** `v4.1` etiketlenmiştir ya da ürün sahibi 45'i öne almıştır ("Savak dilimlerinde ortak" bölümündeki not).

Keşif ön koşulu:
- **K45.1** Eski adın geçtiği imaj, compose, değişken, betik, test ve kilitli dosya yerleri `dosya:satır` ile; üretimin `.env` dosyasında bulunan değişkenler adlarıyla (değerleri okunmaz).
- **K45.2** Compose proje adı değişince üretimin boş hacimle açılmamasının nasıl sağlanacağı.
- **K45.3** Mühür betiklerinin ve arşivdeki eski sürümlerin eski adla aranmaya devam edeceği yerler.

- **AC45.1** (L194) Given yeni ve eski değişken adları, When uygulama açılır, Then ikisi de kabul edilir (ADR-0023 §5). Beş zorunlu CI işi adı değişmeden yeşildir; boş kurulum ve canlı kontrol çalışır.
- **AC45.2** (L195) Given `.claude/` ve `.githooks/` içindeki adlar, When yamayı ürün sahibi uygular, Then ajan izinleri ve kancalar yeni adla denenmiştir; hiçbir izin gevşemez.
- **AC45.3** (L194) Given üretim verisinin bir kopyası, When yeni compose adıyla açılır, Then aynı hacim, veritabanı ve yedek kullanılır; boş hacim oluşmaz.
- **AC45.4** (L231) Given dilimin son adımı, When `v4.2` mühürlenir, Then sürüm yazıları değişmiş, bir önceki sürümden yükseltme ve eski imajla dönüş provası (ADR-0021 §4a) geçmiş ve etiket atılmıştır. Prova eski imajın **aynı** `.env` ile açıldığını gösterir: eski imaj yeni adları tanımaz, bu yüzden eski adlar 46'ya kadar `.env`'den silinmez.

## Dilim 46 — Ad: Veri

Kapsam: Ad değişikliğinin 4. katmanı: veritabanı ve kullanıcı adları, depo yolu, yedek nesnesi, e-posta `Message-ID`. Eski değişken adları burada kalkar. Son adımı `v4.3` mührüdür.
Satırlar (2): L196, L232.
Şema etkisi: tablo değişmez; veritabanının adı değişir.
Bağımlılık: 45. Dilim büyürse mühür 46B'ye ayrılır ve L232 orada kapanır.
`Durum:` satırı alan ADR'ler (ADR-0023 §10): ADR-0004 (§6), ADR-0005 (§2), ADR-0006 (§3, §4), ADR-0007 (§10), ADR-0013 (§4).
Kapsam dışı: eski yedekleri yeniden adlandırma ya da silme; `~/spendgate-arsiv`.

Girdi ön koşulu:
- **G46.1** 46'nın kendi ADR'si kabul edilmiştir; ADR-0021 §4a'nın burada neden yetmediğini o ADR yazar.
- **G46.2** Ürün sahibi, GitHub deposunun ve bilgisayardaki klasörün adının değişip değişmeyeceğini söylemiştir.

Keşif ön koşulu:
- **K46.1** Ajan izinlerinin ve veritabanı korumalarının (`_test` eki, geliştirme veritabanı yasağı) eski ada bağlı olduğu yerler. Koruma hiçbir ara adımda kalkmaz.
- **K46.2** Geri yüklemenin eski ve yeni nesne adını nasıl bulacağı.

- **AC46.1** (L196) Given eski adlı ve yeni adlı yedek, When makine dışından geri yüklenir, Then ikisi de açılır ve tatbikatı geçer; eski nesneler yerindedir (ADR-0023 §4).
- **AC46.2** (L196) Given yeni veritabanı adı, depo yolu ve `Message-ID`, When yükseltme provası koşar, Then veri kayıpsızdır ve geliştirme veritabanı silinmemiştir.
- **AC46.3** (L232) Given dilimin son adımı, When `v4.3` mühürlenir, Then eski değişken adları kabul edilmez, sürüm yazıları değişmiş, `v4.2`'den yükseltme ve yedekten dönüş provası geçmiş ve etiket atılmıştır. Üretimin her adımı ürün sahibinin ayrı komutuyladır.

---

## Park Edilenler ve Kesin Hayır Listesi (v3.0)

**Fikir olarak park:** #29 (kapalı dönemi yeniden açma), `ISTISNA`/`OZELMATRAH`/`IHRACKAYITLI` tipleri, ek bedel (`ChargeIndicator=true`) desteği, e-Arşiv XML alımı, ZIP/zarf alımı, entegratör gelen kutusundan otomatik çekme.

**Kesin hayır (v3.0'da yapılmaz):**
- TİCARİFATURA kabul/red uygulama yanıtı: SpendGate'in `REJECT`'i GİB'e iletilmez.
- Canlı GİB / özel entegratör bağlantısı.
- Çok kiracılı SaaS, SSO.
- Banka ödeme talimatı, ERP/muhasebe aktarımı.
- Döviz; KDV ve KDV tevkifatı dışındaki vergiler (stopaj, ÖTV, ÖİV, damga).
- İade faturasının negatif gider olarak işlenmesi.
- Çok seviyeli onay, bütçe aşım onayı, bütçe devri (rollover).
- e-Fatura imzasında iptal (CRL/OCSP) kontrolü.
- Sentetik veriyle sağlayıcı seçimi.
- LLM isteklerinin kayıtsız bir üçüncü taraf geçidinden geçirilmesi.
