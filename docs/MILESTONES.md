# SpendGate — v3.0–v4.3 Dilim Haritası

v1/v2: docs/archive/MILESTONES-v1-v2.md

13A–24 `v3.0.0` ile mühürlendi. 25–46 ürünün Savak adını ve arayüzünü alır (ADR-0022, ADR-0023, ADR-0024); bu belgede adı Dilim 44 değiştirir.

| Dilim | Konu | Bitiş Kanıtı (Canlı Kontrol + CI) |
| :--- | :--- | :--- |
| 13A | Güncel kontrat (yalnız belge) | v1 metni arşivde bayt düzeyinde aynı; yeni `PRODUCT.md`'deki her kural makinece okunur bir ADR/AC referansı taşır; diff'te kod yok. |
| 13B | Süreç mekanizmaları | İzin listesinde olmayan atlanmış test `check`'i düşürür; ajanlar repoda; 18 kullanıcı skill'i projede kapalı; `/slice-finish` onay sormadan push etmez. |
| 14 | CI konteyner smoke testi + ilk kurulum E2E'si | CI'da build → compose up → healthz → ilk FINANCE girişi yeşil; boş veritabanından POSTED'a kadar E2E yeşil. |
| 15 | e-Fatura XML: ayrıştırma, güvenlik, yönlendirme, alıcı denetimi | Geçerli XML yapay zekâ çağrılmadan EXTRACTED; saldırgan XML ve izin listesi dışı her tip/vergi/para birimi karantinada. |
| 16 | e-Fatura XML: ETTN mükerrer, önizleme, ticari fatura uyarısı, kapı eşitliği | PDF ile XML birbirini engeller; XSLT hiçbir yerde çalışmaz; smoke testi XML ile uçtan uca onay akışını koşar. |
| 17 | Ayrıştırıcı değerlendirme düzeneği | Düzenek sentetik sette CI'da yeşil; rapor köken ve türe göre ayrı. Gerçek veri gelene kadar sağlayıcı seçilmez. |
| 18 | Onay dayanıklılığı (#33 + yedek onaycı) | Ölü e-posta ekranda görünür ve yeniden gönderilir; iki onaycıdan ilki karar verir, diğeri 410 alır. |
| 19 | Yönetim denetim izi ve geri alma (#22, #23) | Her yönetim işlemi silinemez kayıtta; pasif kullanıcı ve arşivli departman geri açılır. |
| 20 | Veri koruma | Loglarda TCKN/token taraması sıfır; saklama süresi ve sahipsiz dosya temizliği paylaşılan dosyayı silmez. |
| 21 | TLS ve yapılandırılmış log | Yerel ağdaki ikinci cihazdan HTTPS ile giriş; çerez `Secure`; düz HTTP'de oturum taşınmaz. |
| 22 | Zamanlanmış, şifreli, makine dışı yedek ve uyarılar | Yük altında alınan yedek S3 uyumlu depodan indirilip restore tatbikatını geçer; özel anahtar sunucuda yok. |
| 23 | e-Fatura imza doğrulaması (mali mühür) — park edilebilir | İçeriği değişmiş XML reddedilir; güvenilmeyen kök reddedilir. |
| 23B | Kapılar, testler ve CI | CI logunda `pull access denied` yok ve Docker Hub giriş adımı koştu; mailpit sürüm ve digest ile sabit; worktree'de pre-commit gerçek depoya dokunmaz; devir paketi ADR zincirini, `settings.local.json` durumunu ve `.claude/rules/`'u basar. |
| 23C | Şema ve işletim | İki ileri yönlü migration provadan geçer; `--livecheck up --tls --ops` canlı kontrolü onaylı; üretim yükseltmesi yalnız merge sonrası ve ürün sahibinin açık komutuyla. |
| 23D | Arayüz düzeltmeleri | Livecheck yığınında arayüz canlı kontrolü onaylı; e2e konsolunda DOM iç içelik uyarısı yok. |
| 24 | `v3.0.0` mührü: yükseltme ve geri dönüş tatbikatı | `~/spendgate-arsiv/` altındaki v2.0.0 yedeği v3'e kayıpsız yükselir; aynı yedek saklanan v2.0.0 imajıyla geri açılır. |
| 25 | Temel ve Giriş | Giriş Savak görünüşünde; arayüzde eski ad kalmadı; tarayıcı dışarıya yazı tipi isteği göndermez; Giriş dışındaki ekranlar değişmedi. |
| 26 | Okuma modelleri: Masa, Belge, Onaycı | Ekranlar aynı; yeni alanlar yanıtta; 200'den çok açık iş kesilmeden gelir ve sorgu süresi ölçülmüştür. |
| 27 | Onaycı masaüstü, e-posta ve uyarı adı | `--livecheck up --tls --ops` ile gerçek onay e-postası ve uyarı konusu Savak yazar; süre dolunca karar ve fatura bağı kapanır. |
| 28 | Onaycı telefon, fatura hata sayfası | Karar, PDF ve iki parmakla yakınlaştırma iOS Simulator'da, sonra gerçek iPhone'da denenir; açılamayan fatura sade sayfa gösterir. |
| 29 | Masa 1: liste | Gruplar ve açılan satır 768, 1024, 1200 ve 1440 px'te; dört sunma engelinin cümlesi; onay linki kopyalanmadan satır kapanmaz. |
| 30 | Masa 2: satırdaki işler | Araya giren sunma, kopan istek ve kaydedilmemiş değerle ayrılmanın her yolu e2e'de; hiçbir şey yer değiştirmez. |
| 31 | Yükleme akışı | Yükleme sürerken Masa çalışır; geciken, kopan ve başka sayfadayken biten yükleme kaybolmaz. |
| 32 | Belge 1: sayfa | Ayrı Belge sayfası 14 levhayla karşılaştırıldı; Finans salt okur; kapanmış belgeden dönüşte satır görünür. |
| 33 | Belge 2: düzeltme | Sekiz kontrol türünde "Hesaplananı yaz" birim testli; e-Fatura'da her alan, departman da 409. |
| 34 | Bütçe okuma modelleri ve CSV | CSV toplamı deftere kuruşu kuruşuna eşit; "=" ile başlayan hücre yok; dosya Excel'de açıldı. |
| 35 | Bütçe 1: grafik ve defter | Masa ile Bütçe'nin onay bekleyen toplamı eşit; defterden Belge'ye gidip aynı satıra dönülür. |
| 36 | Bütçe 2: bütçe, dönem, ters kayıt | İkinci istekte kopan dönem kapatmada kapananlar kapalı kalır ve sonuç satır satır yazar. |
| 37 | Yönetim | İki oturumla aynı departman düzenlendiğinde ikinci kayıt durur ve olay yazmaz. |
| 38 | Klavye ve palet | Dört sayfanın paleti ve yardımı 16 levhayla karşılaştırıldı; onay linki kopyalanmadan palet açılmaz. |
| 39 | Telefon 1: Masa ve yükleme | 320–767 px'te taşma yok; iPhone ve Android'de yükleme ve kamera denendi. |
| 40 | Telefon 2: Belge ve fatura | Telefonun geri hareketi aynı satıra döner; PDF'ten dönünce Belge yerindedir. |
| 41 | Telefon 3: Bütçe, arama, hesap menüsü | Finans telefonda hiçbir şeyi değiştiremez; rakamlar masaüstüyle aynı; ay listesi gerçek telefonda seçilir. |
| 42 | Temizlik | `screens.css` ve Eşik token'ları silindi; silmeden önceki ve sonraki ekran görüntüleri aynı; bütün e2e yeşil. |
| 42B | Mühür | v3.0.0'dan v4.0.0'a yükseltme ve geri dönüş provası geçti; `v4.0.0` etiketlendi; üretim yalnız ürün sahibinin açık komutuyla geçer. |
| 43 | Çıkarım şeması | PDF ve görselden tedarikçi adı okunur; migration provadan geçer; yükseltme ve yedekten dönüş provası, `v4.1` etiketi. |
| 44 | Ad: belgeler | Eski ad yalnız arşivde, kabul edilmiş ADR'lerde ve henüz değişmemiş komut adlarında kalır. |
| 45 | Ad: imaj, compose, değişken, betik | Beş zorunlu CI işi adı değişmeden yeşil; yükseltme ve aynı `.env` ile eski imaja dönüş provası, `v4.2` etiketi. |
| 46 | Ad: veri | Eski ve yeni adlı yedekten geri yükleme tatbikatı; yükseltme ve yedekten dönüş provası, `v4.3` etiketi. |
