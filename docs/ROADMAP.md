# SpendGate — Dikey Dilim Yol Haritası (v3.0–v4.3)

> Kapsam açılışı ve v3.0 değişmezleri `docs/adr/0008-v3-scope-and-contract-consolidation.md` belgesindedir. `ADR-0001..0007`, ADR-0008'de açıkça değiştirilenler dışında aynen geçerlidir.
> v4 dilimlerinin (25–46) kuralları üç belgededir: `docs/adr/0022-savak-ui-governance.md`, `docs/adr/0023-product-rename-savak.md` ve `docs/adr/0024-savak-product-rules.md`.

Yön: **tek şirket kurulumu — ölç, e-Fatura al, işlet.** Çok kiracılı yapı yoktur; v2 mimarisi korunur. Kurulumun sahibi şirket e-Fatura mükellefi varsayılır. v4'ün yönü: **ürün Savak adını ve Savak arayüzünü alır.**
v3.0 planı 16 dilimdi (13A, 13B, 14–23, 23B, 23C, 23D ve 24) ve `v3.0.0` ile mühürlendi. v4 planı 23 dilimdir: 25–42, 42B ve 43–46. 1 dilim = 1 branch = 1 PR. Dilim kimliği harf taşıyabilir (`slice/13a-<slug>`).

- Ürünün yeni adı Savak'tır. Belgelerde adı Dilim 44 değiştirir; bu yüzden bu belgenin başlığı ve eski dilimleri o güne kadar eski adı taşır (ADR-0023 §1).
- Üretimde `v3.0.0` çalışırken acil düzeltme `hotfix/3.0.x` dalından, PR ile ve `v3.0.1` etiketiyle çıkar; `main`'e de işlenir (ADR-0023 §8).
- Birim dilimdir; "Gün" kullanılmaz.
- `v2.0.1` (#30) ve #37 bu yol haritasının dışındadır. #37 v3'ü bloklamaz; gerçek anahtar gelince ayrı yapılır. Dilim 16'dan sonra #37'ye yalnız LLM yolu kalır (AC16.7).
- Süreç kurallarının her biri Dilim 13B'de bir mekanizmaya bağlanır; bağlanamayanlar orada "yalnız metin" diye işaretlidir.
- **Ajan kendi yetki ayarını gevşetmez.** `.claude/settings.json`, `docs/ROADMAP.md`, `docs/MILESTONES.md` ve `docs/archive/` ajan için düzenleme yasağındadır. Bu dosyalarda değişiklik gereken her yerde ajan bir patch hazırlar, `git apply`'ı ürün sahibi çalıştırır.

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

## Özet (MILESTONES için)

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
| 28 | Onaycı telefon, fatura hata sayfası | iPhone ve Android'de karar, PDF ve iki parmakla yakınlaştırma denendi; açılamayan fatura sade sayfa gösterir. |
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

---

## Dilim 13A — Güncel Kontrat (Yalnız Belge)

Kapsam: `docs/PRODUCT.md` v1.0 metninin arşive taşınması; v2.0.0'ın gerçek davranışını anlatan tek güncel şartname; `CLAUDE.md`'deki eskimiş satırların düzeltilmesi. `src/`, `scripts/`, `.claude/`, `.githooks/` ve `.github/` altında değişiklik **yoktur.**
Şema etkisi: yok.

Girdi ön koşulu:
- **G13A.1** Hazırlık PR'ı merge edilmiş (H1–H4).

- **AC13A.1** Given `v1.0.0` etiketindeki `docs/PRODUCT.md`, When dilim biter, Then aynı içerik `docs/archive/PRODUCT-v1.0.md` yolunda bayt düzeyinde aynıdır (`git diff --no-index` yalnız yol farkı gösterir). Arşiv dosyası ajan için yasak olduğundan taşıma patch'ini ajan hazırlar, ürün sahibi uygular.
- **AC13A.2** Given yeni `docs/PRODUCT.md`, When okunur, Then yalnız `v2.0.0` etiketindeki davranışı anlatır; v3 davranışı kendi dilimlerinin PR'ında eklenir.
- **AC13A.3** Given yeni şartnamedeki her kural, When okunur, Then sabit ve makinece okunur biçimde en az bir referans taşır: `[ADR-000N §M]` ya da `[ACn.m]`. Referanssız kural yoktur. (Otomatik denetim AC13B.3 ile gelir; biçim burada sabitlenir.) İstisna: `PRODUCT.md`'nin "Ek — Kaynağı Henüz Bağlanmamış Davranışlar" bölümündeki satırlar kural değil, henüz bir ADR'ye ya da AC'ye bağlanmamış gözlenmiş davranıştır; her satır ADR/AC yerine açık bir GitHub issue referansı `[#N]` taşır.
- **AC13A.4** Given v1 metninde ADR-0004..0007 ile geçersiz kalan her ifade (ör. A2 "e-posta gönderilmez", §2 "kayıt akışı yoktur", §6 tevkifat/iskonto/dönem kapatma/erken mükerrer, AC1.7 tevkifat karantinası), When yeni şartname okunur, Then "v1'den farklar" tablosunda onu değiştiren ADR ile birlikte listelenir.
- **AC13A.5** Given `CLAUDE.md`, When dilim biter, Then: doğruluk kaynağı sıralaması ADR-0008 §2'deki haliyledir; Advisor kuralı v3 risk noktalarını (ADR-0008 §9) gösterir; "v2.0 feature branches" ifadesi sürümsüzdür; `docs/ICEBOX.md` atfı kalkmıştır; `npm run check` tanımı `test:replay` adımını içerir; "yeni API öneki proxy listesine eklenir" kuralı ADR-0007 §4'teki tek kaynakla (`src/contracts/api-prefixes.ts`) uyumludur.
- **AC13A.6** Given ADR-0004, When dilim biter, Then başlığında `Durum: Kısmen değiştirildi (ADR-0008 §2)` satırı vardır; karar ve gerekçe metni değişmemiştir. (Bu değişiklik aynı zamanda CI'daki `adr-gate` işini karşılar: korunan belge değişirken bir ADR de değişmiştir.)
- **AC13A.7** Given dilimin diff'i, When `git diff --stat main...HEAD` incelenir, Then yalnız `docs/` ve `CLAUDE.md` değişmiştir; `check`, `test:e2e` ve `adr-gate` yeşildir.

## Dilim 13B — Süreç Mekanizmaları

Kapsam: v3 süreç kurallarının hook, komut adımı ya da `check`/CI betiğine bağlanması; `.claude/` denetiminde bulunan boşlukların kapatılması. Ürün kodu yoktur. Komutlar baştan yazılmaz (`/slice-merge` olduğu gibi kalır); yalnız aşağıdaki adımlar eklenir ya da düzeltilir.
Şema etkisi: yok.

Girdi ön koşulu:
- **G13B.1** Ürün sahibi `~/.claude/agents/` altındaki `gate-runner.md`, `adversarial-reviewer.md` ve `xray-explorer.md` dosyalarını `.claude/agents/` altına kopyalar. Kullanıcı düzeyindeki kopyalara dokunulmaz.
- **G13B.2** Ürün sahibi, ajanın bu dilimde hazırlayacağı `.claude/settings.json` patch'ini uygular (AC13B.6, AC13B.9, AC13B.14). Patch canlı kontrolden önce uygulanır ki kanıtlar gerçek ayarla alınsın.
- **G13B.3** Ürün sahibi, `product-sync` ve tuhaflık beyanı işlerini (AC13B.4, AC13B.13) GitHub ruleset'te zorunlu durum denetimi olarak ekler. Eklenmezse bu iki iş kırmızıyken de merge edilebilir ve "zorunlu kapı" ifadesi **yalnız metindir.** Sıra: işler ruleset'e ancak Dilim 13B merge edildikten ve `product-sync` ile tuhaflık beyanı işleri en az bir PR'da sonuç bildirdikten sonra eklenir; hiç koşmamış bir iş zorunlu yapılırsa her PR merge'de takılır.

Keşif ön koşulu:
- **K13B.1** Aynı adlı proje ajanının kullanıcı düzeyindeki ajanın önüne geçtiği bir deneyle doğrulanır (bilinen davranış; kanıt dosyaya yazılır).
- **K13B.2** Durum satırı girdisindeki `context_window.used_percentage` değerini bir hook'un okuyup okuyamadığı (ör. durum satırının bir dosyaya yazması yoluyla) Claude Code belgelerinden doğrulanır. Sonuç AC13B.12'nin biçimini belirler; dilimi bloklamaz.
- **K13B.3** `Skill(...)` yasak kuralının tam sözdizimi belgelerden doğrulanır.
- **K13B.4** Vitest ve Playwright çalışma raporlarında "atlandı" sayısını veren alanlar belirlenir.
- **K13B.5** `ask` izin kuralının otomatik onay kipinde de kullanıcıya soru açtığı, Claude Code belgelerinden ve bir deneyle doğrulanır. Açmıyorsa bu sınır `CLAUDE.md`'ye yazılır ve AC13B.6'nın ikinci katmanı "yalnız metin" sayılır.

Kural → mekanizma eşlemesi:

| Kural | Mekanizma | AC |
| :--- | :--- | :--- |
| Çalıştırılmamış test commit'lenmez | `check` betiği + ajan çıktısı + komut adımı | AC13B.1, AC13B.2 |
| Şartname referansları geçerlidir | `check` betiği | AC13B.3 |
| Şartname davranış değişikliğinde güncellenir | CI işi | AC13B.4 |
| Girdi ve keşif ön koşulları atlanmaz | komut adımı + `check` betiği | AC13B.5 |
| Canlı kontrol onayından önce push/PR yok | komut adımı (açık soru) + `settings.json` `ask` kuralı | AC13B.6 |
| Şema değiştiren dilimde migration provası | komut adımı + `settings.json` | AC13B.7 |
| Komutların çağırdığı ajan ve betikler repoda vardır | `check` betiği | AC13B.8 |
| Kullanıcı düzeyi skill'ler proje kurallarını delmez | `settings.json` | AC13B.9 |
| Zaman ve rastgelelik domain'e parametre olarak gelir | `check` betiği | AC13B.10 |
| Devir paketi kör nokta bırakmaz | betik | AC13B.11 |
| Bağlam %60'ı geçince `/devir` | **K13B.2'ye bağlı; bulunamazsa yalnız metin** | AC13B.12 |
| Fark edilen tuhaflık anında issue olur | **kısmen:** beyan CI'da zorlanır, eksiksizliği yalnız metin | AC13B.13 |
| Ajan kendi yetkisini gevşetmez; merge'de `--admin` yok | `settings.json` | AC13B.14 |

- **AC13B.1 (atlama izin listesi)** Given test kodunda `skip`, `only`, `todo`, `fixme` ya da koşullu atlama (`skipIf`/`runIf`) kullanan bir test, When `scripts/check-skips.mjs` çalışır (`npm run check` içinde; dolayısıyla pre-commit kancasında ve CI'da), Then test `tests/skip-allowlist.json`'da dosya, test adı, gerekçe ve issue numarasıyla kayıtlı değilse kapı düşer. Vitest ve Playwright raporlarındaki "atlandı" sayısı izin listesindeki kayıt sayısından fazlaysa kapı yine düşer.
- **AC13B.2 (koşmayan test görünür olur)** Given `gate-runner`, When bir kapıyı koşar, Then yeşil özet dahil her çıktısı komut başına koşan / geçen / atlanan / başarısız sayılarını verir (bugün yeşilde atlanan sayısı ana ajana ulaşmıyor). Given `/slice-finish`, Then `git diff main...HEAD` ile eklenen ya da değişen her test dosyasının raporda "koştu ve geçti" göründüğünü doğrular; görünmeyen dosya varsa commit'lemeden durur ve dosyayı adıyla raporlar. İzin ya da ortam engeli bir testi koşturmuyorsa test commit'lenmez, engel raporlanır.
- **AC13B.3** Given `docs/PRODUCT.md`, When `scripts/check-product-refs.mjs` çalışır (`npm run check` içinde), Then her kural AC13A.3 biçiminde en az bir referans taşır ve gösterilen her ADR bölümü ile AC kimliği gerçekten vardır; kırık ya da eksik referans kapıyı düşürür. İstisna: "Ek — Kaynağı Henüz Bağlanmamış Davranışlar" bölümünde `[#N]` biçimi geçerli ve zorunludur; bu bölüm dışında `[#N]` tek başına referans sayılmaz ve kapıyı düşürür. Issue'nun açık olduğu bu betikte denetlenmez (yalnız metin).
- **AC13B.4** Given bir PR `src/contracts/`, `src/db/schema*`, `drizzle/`, `src/domain/**` veya `src/server/**` değiştiriyor (davranış şemaya dokunmadan da değişebilir: yeniden gönderim, maskeleme, TLS), When CI'daki `product-sync` işi çalışır (`adr-gate` gibi yalnız PR'da; Draft PR'da atlanır), Then aynı PR `docs/PRODUCT.md`'yi de değiştirmiyorsa ve PR gövdesinde `PRODUCT: değişmedi — <gerekçe>` satırı yoksa iş düşer. `scripts/check-adr-gate.mjs` korunan listesinden `docs/PRODUCT.md` çıkar (aksi halde şartnameyi güncelleyen her dilim ADR'ye dokunmak zorunda kalır); `ROADMAP.md` ve `MILESTONES.md` listede kalır; `docs/archive/` altında var olan bir dosyanın değiştirilmesi ya da silinmesi işi her koşulda düşürür.
- **AC13B.5 (ön koşullar)** Given dilimin `docs/ROADMAP.md` bölümünde `G…` ya da `K…` kimlikli ön koşullar var, When `/slice-start <n>` çalışır, Then plan çıktısı her kimlik için bir satır taşır (`KARŞILANDI: kanıt` / `ENGEL: eksik olan` / `İSTEĞE BAĞLI YOK: sonucu`); tek bir `ENGEL` varsa dal açılmaz ve plan onaya sunulmaz. Filtre 2'de dalın ilk commit'i `docs/discovery/slice-<n>.md`'dir; `scripts/check-slice-preconditions.mjs` `slice/<n>-*` dalında bu dosya yoksa ya da bir kimlik cevapsızsa `check`'i düşürür. `/slice-start` plan sınırı (35 satır, 15 dosya) ön koşul satırlarını saymaz; `xray-explorer`'ın 500 kelime sınırı ön koşul kanıtı için uygulanmaz.
- **AC13B.6 (canlı onay)** Given `/slice-finish`, When kapılar ve karşıt inceleme yeşil biter, Then komut canlı kontrol listesini verir ve **açık bir soru sorar** ("Canlı kontrol onaylandı mı?"); kullanıcı sohbette açıkça onaylamadan push ve PR adımı çalışmaz. İkinci katman olarak `settings.json` patch'i `git push` ve `gh pr create` komutlarını `ask` izin kuralına alır: komut hangi yoldan gelirse gelsin araç çağrısı kullanıcı onayı ister (K13B.5 sonucuna bağlı). `CLAUDE.md`, `/slice-pause`'un Draft PR açmasını bu kuralın tek istisnası olarak yazar; o adım da aynı `ask` sorusundan geçer.
- **AC13B.7 (migration provası)** Given dal `drizzle/` altına dosya eklemiş, When `/slice-finish` canlı kontrol listesini verecektir, Then önce ADR-0006 §3 provası adım olarak koşulur ve `npm run db:check` (`spendgate_dev` hedefli) yeşil çıktısı rapora girer; yeşil değilse liste verilmez. Prova için gereken `pg_dump`, `pg_restore`, `createdb spendgate_dev_copy`, `dropdb spendgate_dev_copy` izinleri ve `dropdb spendgate_dev` yasağı AC13B.14 patch'ine girer.
- **AC13B.8 (ajanlar repoda)** Given `.claude/agents/` altında üç ajan dosyası git'tedir, When `scripts/check-claude-refs.mjs` çalışır (`npm run check` içinde), Then `.claude/skills/` altındaki komutların andığı her ajan, komut ve `npm run` betiği repoda vardır; yoksa kapı düşer. `adversarial-reviewer` incelemeye başlamadan dilimin `ROADMAP.md` bölümünü ve `PRODUCT.md`'yi okur. K13B.1 kanıtı dosyadadır.
- **AC13B.9 (kullanıcı skill'leri)** Given proje `.claude/settings.json`, When dilim biter, Then şu 18 kullanıcı düzeyi skill `Skill(...)` yasak kuralıyla **yalnız bu projede** kapalıdır: `caveman`, `ultracave`, `megacave`, `caveman-commit`, `caveman-review`, `caveman-explore`, `cavecrew`, `caveman-compress`, `caveman-learn`, `caveman-setup`, `caveman-discover`, `caveman-manage`, `caveman-optimize`, `caveman-evidence-review`, `frontend-design`, `migration`, `find-skills`, `verify-and-stop`. Açık kalanlar: `caveman-stats`, `caveman-help`, `investigate-first`, `lean-build`, `safe-refactor`, `surgical-patch`. Kullanıcı düzeyindeki dosyalara dokunulmaz. Kanıt: SpendGate oturumunda kapalı bir skill çağrılamaz; `CLAUDE.md` "proje kuralları kullanıcı düzeyi skill'lerin önündedir" satırını taşır.
- **AC13B.10 (saf domain)** Given `src/domain/` ya da `src/contracts/` altında `Date.now(`, `Math.random(` ya da `https` içe aktarımı, When `scripts/check-boundaries.mjs` çalışır, Then ihlal `dosya:satır` ile raporlanır ve kapı düşer (bugün yalnız `new Date(` ve `http` yakalanıyor). Her yeni kural, betiğin kök dizin argümanıyla koşan bir ihlal fixture'ıyla test edilir. PRODUCT A5 "zaman **ve rastgelelik** parametre olarak gelir" diye genişler.
- **AC13B.11 (devir paketi)** Given `npm run handoff`, When argümansız çalışır, Then proje genel durumunu basar: dal ve çalışma ağacı, son commit'ler, açık PR ve issue'lar, v3 özet tablosu, ADR listesi (başlık + durum), `tests/skip-allowlist.json` özeti, `package.json` betikleri, CI iş adları ve `.claude/` özeti (skill adı + açıklaması, ajan adı + model + araçlar, hook'lar, `settings.json` yasak/izin/`ask` kuralları). Ayrıca kullanıcı düzeyindeki (`~/.claude/`) ajan ve skill **adlarını** ve her birinin bu projede kapalı olup olmadığını basar; kullanıcı düzeyi dosyaların içeriği basılmaz. Given `npm run handoff -- <n>`, Then bunlara ek olarak o dilimin `ROADMAP.md` bölümünü, `PRODUCT.md`'nin tamamını ve o bölümün andığı ADR'lerin tam metnini basar. Hiçbir kipte `docs/archive/` basılmaz; başlıkta sabit sürüm, "Gün" ya da belirli bir denetçi model adı yoktur.
- **AC13B.12 (bağlam)** Given K13B.2 sonucu, When dilim biter, Then proje durum satırı bağlam doluluk yüzdesini gösterir ve ya (i) yüzde %60'ı geçtiğinde bir hook bir kez uyarır, ya da (ii) kural `CLAUDE.md`'de "yalnız metin; izlemek ürün sahibinin işidir" diye işaretlidir. Her iki durumda `/slice-pause` son adım olarak `npm run handoff -- <n>` çalıştırır.
- **AC13B.13 (tuhaflıklar)** Given `/slice-finish`, When PR gövdesini yazar, Then "Gözlenen tuhaflıklar" başlığı altında ya issue numaraları ya da açıkça "yok" bulunur; CI'daki PR işi bu başlığı taşımayan (Draft olmayan) PR'ı düşürür. Beyanın eksiksizliği denetlenemez: **yalnız metin.**
- **AC13B.14 (yetki ayarı)** Given ajanın hazırladığı ve ürün sahibinin uyguladığı `settings.json` patch'i, When dilim biter, Then: `gh pr merge * --admin*` yasaktır; AC13B.6 `ask` kuralları, AC13B.7 izinleri ve AC13B.9 yasakları girmiştir; kendini tekrar eden `Bash(npx playwright *)` izni kalkmıştır. `.claude/settings.json` ajan için düzenleme yasağında kalır (hazırlık PR'ından).
- **AC13B.15 (temizlik)** Given `.claude/` ve `CLAUDE.md`, When dilim biter, Then: `rules/ui.md`'deki var olmayan `src/ui/**` yolu düzeltilmiştir; `/slice-finish`'te `check`'in zaten yaptığı 350 satır adımı kalkmıştır; `adr-new`'daki 35 satır sınırı kaldırılmış ya da gerçeğe uydurulmuştur (ADR-0005, 0007 ve 0008 sınırı aşar); `CLAUDE.md`'deki her süreç kuralı ya onu zorlayan mekanizmanın adını ya da "yalnız metin" işaretini taşır.

Bilinen sınır (yalnız metin, `CLAUDE.md`'ye yazılır): `settings.json` yasakları ve `guard-paths.sh` yalnız `Edit`/`Write` araçlarını keser; `Bash(node *)` ve `Bash(npm *)` izinliyken ajan aynı dosyaya kabuktan yazabilir. Para tutarlarının tam sayı kuruş olması da hiçbir betikle denetlenmez; testlere ve incelemeye dayanır.

## Dilim 14 — CI Konteyner Smoke Testi ve İlk Kurulum E2E'si

Kapsam: `ci.yml`'e ayrı bir `smoke` işi (imaj derleme + compose kalkışı + sağlık kontrolü); boş veritabanından başlayan "ilk kurulum" Playwright projesi; her ana ekran için tasarlanmış boş durum; v2 canlı kontrolünde yakalanan kusurların kalıcı testlere bağlanması.
Şema etkisi: yok.

Girdi ön koşulu:
- **G14.1** Ürün sahibi `smoke` işini GitHub ruleset'te zorunlu durum denetimi olarak ekler. Eklenmezse AC14.7'deki "zorunlu" ifadesi **yalnız metindir.** Sıra: `smoke` ruleset'e ancak Dilim 14 merge edildikten ve iş en az bir kez sonuç bildirdikten sonra eklenir.

- **AC14.1** Given temiz CI runner ve **yer tutucu** `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL` (ADR-0007 §7: production'da sahte adaptör açılamaz), When `smoke` işi `docker compose up --build -d` çalıştırır, Then `migrate` adımı biter, `GET /healthz` süre sınırı içinde `200` döner ve iş boyunca LLM sağlayıcısına hiçbir çağrı yapılmaz. Başarısızlıkta konteyner logları iş çıktısına basılır; iş sonunda `down -v` çalışır.
- **AC14.2** Given smoke ortamında production seed ile açılmış tek `FINANCE` hesabı, When HTTP üzerinden giriş yapılır ve her ana liste ucu çağrılır, Then giriş `200` döner ve hiçbir uç boş veride `5xx` vermez.
- **AC14.3** Given yalnız migration + production seed uygulanmış boş `spendgate_test` (`db:seed:demo` yok), When ilk kurulum E2E'si çalışır, Then arayüzden departman + onaycı + `OPERATOR` + zarf oluşturulur, belge yüklenip onaylanır ve `POSTED` olur.
- **AC14.4** Given veri içermeyen kurulum, When Masa, Bütçe, Yönetim ve defter ekranları açılır, Then her biri bir sonraki adımı söyleyen boş durum gösterir; ham çeviri anahtarı, boş tablo iskeleti veya hata görünmez (TR ve EN).
- **AC14.5** Given `docker compose config` çıktısı (her profil için), When port denetim betiği çalışır (`npm run check` içinde), Then yayınlanan her port yalnız `127.0.0.1`'e bağlıdır. **Tek istisna:** TLS profilindeki ters vekilin 443/80 portları loopback dışına açılabilir. API, PostgreSQL ve Mailpit portları hiçbir profilde loopback dışına açılamaz.
- **AC14.6** Given production seed, When `SPENDGATE_ADMIN_PASSWORD` eksik ya da 12 karakterden kısa, Then süreç değişkeni adıyla söyleyen bir hatayla sıfırdan farklı kodla çıkar ve kullanıcı oluşmaz.
- **AC14.7** Given CI, When PR açılır, Then `smoke` işi `check` ve `adr-gate` ile birlikte koşar ve G14.1 ile zorunlu durum denetimi olur; ilk kurulum projesi mevcut `test:e2e` adımının içinde koşar.

## Dilim 15 — e-Fatura (UBL-TR) XML: Ayrıştırma, Güvenlik, Yönlendirme, Alıcı Denetimi

Kapsam: `.xml` yükleme (**yalnız tek XML dosyası; ZIP ve zarf kapsam dışıdır**); güvenli XML ayrıştırma; UBL-TR alanlarının ortak Zod çıkarım şemasına deterministik eşlenmesi (LLM çağrısı yok); fatura tipi, senaryo, vergi türü ve para birimi için izin listesi; alıcı denetimi; tedarikçi adı (#20). GİB/entegratörden otomatik çekme yoktur.
Şema etkisi (Expand → Backfill → Contract, ADR-0003): `documents.source` (`'LLM' | 'EINVOICE_XML'`, mevcut satırlar `'LLM'`), `documents.supplier_name`, `documents.einvoice_profile`, `documents.einvoice_type`.

Girdi ön koşulu:
- **G15.1** Güncel UBL-TR paketi, e-Fatura paketi (şematron ve GİB örnek faturaları dahil) ve Kod Listeleri Kılavuzu `ebelge.gib.gov.tr`'den indirilip oturuma verilir. (Planlama sırasında bu site otomatik erişime kapalıydı; aşağıdaki kod değerleri ikincil kaynaklardandır.)
- **G15.2 (isteğe bağlı)** Gerçek e-Fatura XML'leri `eval/private/` altına konur. Yoksa K15.3 ve K15.5 yalnız GİB örnek faturalarıyla ölçülür ve bu, kanıt dosyasında sınır olarak yazılır.
- **G15.3** `COMPANY_TAX_ID` değeri (test değeri yeterlidir).

Keşif ön koşulu (her biri birincil kaynaktan, sayfa atfıyla):
- **K15.1** Paket sürümü ve tarihi; `InvoiceTypeCode` ve `ProfileID` için geçerli değerlerin tam listesi.
- **K15.2** KDV'nin vergi türü kodu (ikincil kaynaklarda `0015`) ve KDV tevkifatının kodlanışı (ikincil kaynaklara göre `WithholdingTaxTotal` altında 6 ile başlayan üç haneli kodlar; eski `9015` kullanılmıyor).
- **K15.3** Birim fiyat ve miktar için şemanın izin verdiği ondalık hassasiyet; örnek/gerçek XML'lerde 2'den fazla ondalıklı birim fiyat ya da 3'ten fazla ondalıklı miktar görülme sıklığı; bu satırlarda `LineExtensionAmount` ile `miktar × birim fiyat` arasındaki fark. AC15.6'daki seçim bu ölçümle yapılır.
- **K15.4** `AllowanceCharge` elemanının belge ve satır düzeyindeki kuralları; `ChargeIndicator=true` (ek bedel) kullanımının örneklerde görülme biçimi.
- **K15.5** Mevcut M3 toleransının (satır KDV'si ±1 kuruş, toplamlar satır sayısı kadar kuruş) örnek/gerçek XML'lerde reddettiği meşru fatura sayısı.
- **K15.6** Seçilen Node XML ayrıştırıcısının `DOCTYPE`/varlık çözümlemeyi kapatabildiği ve derinlik sınırı uygulayabildiği, kütüphane belgesi ve deneyle.

- **AC15.1** Given `SATIS` tipli, `TEMELFATURA` senaryolu, TRY, tutarlı bir UBL-TR XML, When `OPERATOR` yükler, Then LLM adaptörü hiç çağrılmaz (çağrı sayısı 0), belge `source = EINVOICE_XML` ile `EXTRACTED` olur ve tutarlar XML'deki ondalık metinden float kullanılmadan kuruşa çevrilir.
- **AC15.2** Given `TEVKIFAT` tipli geçerli XML, When doğrulanır, Then AC10.1 tevkifat aritmetiği aynen uygulanır ve bütçe esası başlık `net_minor` kalır.
- **AC15.3 (fatura tipi)** Given tipi izin listesinde (`SATIS`, `TEVKIFAT`) olmayan XML — `IADE`, `ISTISNA`, `OZELMATRAH`, `IHRACKAYITLI`, `TEVKIFATIADE` ya da listede bulunmayan herhangi bir kod — When ayrıştırılır, Then `QUARANTINED (UNSUPPORTED_CONTENT)` olur, ham kod audit'e yazılır, tek çıkış `DISCARD`'dır. Bilinmeyen kod hiçbir zaman `SATIS` gibi işlenmez.
- **AC15.4 (senaryo)** Given `ProfileID` izin listesinde (`TEMELFATURA`, `TICARIFATURA`) olmayan XML, When ayrıştırılır, Then `QUARANTINED (UNSUPPORTED_CONTENT)` olur. `EARSIVFATURA` listede **değildir** (ADR-0008 §5).
- **AC15.5 (vergi türü ve para birimi)** Given XML'de KDV dışı herhangi bir vergi türü kodu (ÖTV, ÖİV, damga vergisi, stopaj vb.) ya da KDV tevkifatı dışında bir kesinti, veya `DocumentCurrencyCode` ya da herhangi bir tutarın `currencyID` niteliği `TRY` değil, When ayrıştırılır, Then `QUARANTINED (UNSUPPORTED_CONTENT)` olur. KDV oranı M2'deki `{0, 1, 10, 20}` kümesinin dışındaysa sonuç aynıdır. Denetim izin listesiyledir: tanınmayan kod desteklenmiyor sayılır.
- **AC15.6 (fazla hassasiyet)** Given birim fiyatı 2'den ya da miktarı 3'ten fazla ondalık taşıyan bir satır, When eşlenir, Then değer **sessizce yuvarlanmaz.** K15.3 sonucuna göre ADR'ye yazılan tek kural uygulanır: ya (i) satırın kendi `LineExtensionAmount` tutarı esas alınır ve birim fiyat yalnız gösterim için saklanır, ya da (ii) belge açık bir alt sebeple (`PRECISION_UNSUPPORTED`, audit'te) `QUARANTINED (UNSUPPORTED_CONTENT)` olur. Seçilen kural için hem tam hassasiyetli hem fazla hassasiyetli fixture testi vardır; iki kuralın karışımı yoktur.
- **AC15.7 (iskonto ve ek bedel)** Given `ChargeIndicator=false` taşıyan `AllowanceCharge`, When eşlenir, Then satır düzeyindeki tutar `discount_minor`'a, belge düzeyindeki tutar `document_discount_minor`'a (AC10.2 dağıtımı) yazılır. Given tutarı sıfırdan büyük `ChargeIndicator=true` (ek bedel) belge ya da satır düzeyinde, Then belge `QUARANTINED (UNSUPPORTED_CONTENT)` olur (veri modelinde ek bedel yoktur; net'e sessizce eklenmez). Sıfır tutarlı ek bedel yok sayılır ve audit'e yazılır.
- **AC15.8 (XML güvenliği)** Given `DOCTYPE`, dış varlık, varlık genişletme (billion laughs) içeren, boyut ya da derinlik sınırını aşan XML, When yüklenir, Then hiçbir varlık çözümlenmeden reddedilir (`413` / `415` / `PARSE_FAILED`); ayrıştırma sırasında ağ ve dosya sistemi erişimi olmaz. Her saldırı türü için ayrı fixture vardır.
- **AC15.9** Given kök elemanı UBL `Invoice` olmayan ya da ad alanı uyuşmayan XML, ya da `.zip` dosyası, When yüklenir, Then LLM çağrılmadan `415` döner.
- **AC15.10 (alıcı denetimi)** Given XML'deki alıcı VKN/TCKN değeri `COMPANY_TAX_ID` ile uyuşmuyor, When ayrıştırılır, Then `QUARANTINED (UNSUPPORTED_CONTENT)` olur. `COMPANY_TAX_ID` production zorunlu ortam değişkenidir (ADR-0007 §3 listesine eklenir), `.env.example`'da ve CI `smoke` işinin ortam değişkenlerinde yer alır (aksi halde Dilim 14 smoke testi bu dilimle birlikte kırılır); eksikse açılış değişkeni adıyla söyleyip durur. Bu dilimin PR'ı ADR-0007 başlığına `Durum: Kısmen değiştirildi (ADR-0008 §3)` satırını ekler; karar ve gerekçe metni değişmez.
- **AC15.11 (elle düzeltme kapalı)** Given `source = EINVOICE_XML` belge herhangi bir karantina sebebindeyse, When alan düzeltme denenir, Then `409` döner; yalnız `department_id` Q1 kuralıyla değiştirilebilir. Çıkış `DISCARD`'dır.
  - **Dilim 33'ten itibaren (ADR-0024 §1):** Given aynı belge, When `department_id` dahil herhangi bir alan düzeltilmek istenir, Then `409` döner; tek çıkış `DISCARD`'dır. O dilime kadar yukarıdaki metin geçerlidir.
- **AC15.12** Given sentetik XML fixture'ları, When test koşar, Then her fixture G15.1'deki GİB şematronundan da geçer (ya da bilerek geçmediği işaretlidir); fixture'lar gerçek kurallardan sessizce sapamaz.

## Dilim 16 — e-Fatura XML: ETTN Mükerrer, Önizleme, Ticari Fatura Uyarısı, Kapı Eşitliği

Kapsam: ETTN ile ek mükerrer anahtarı; ayrıştırılmış alanlardan önizleme ve ham dosya sunumu; TİCARİFATURA bilgilendirme metni; XML kaynağının mevcut kapılarla eşitliği; smoke testine uçtan uca akış.
Şema etkisi: `documents.ettn` (`uuid`, nullable) + canlı durumlarla (`EXTRACTED, RESERVED, EXPIRED, POSTED`) sınırlı partial unique index.

Keşif ön koşulu:
- **K16.1** ETTN'nin UBL-TR'deki alanı ve biçimi, G15.1 paketinden sayfa atfıyla.

- **AC16.1** Given aynı ETTN canlı bir belgedeyse, When XML tekrar yüklenir, Then `QUARANTINED (DUPLICATE_CONFLICT)` olur; ETTN yalnız `DISCARDED`/`REJECTED`/`REVERSED` belgedeyse engellenmez. Aynı ETTN ile iki eşzamanlı yüklemede tam olarak biri `EXTRACTED` olur.
- **AC16.2** Given aynı fatura önce PDF olarak (LLM yolu) alınmış, When XML'i yüklenir (ya da tersi), Then D1 anahtarı (`VKN/TCKN + normalize fatura no`) üzerinden `DUPLICATE_CONFLICT` olur. `file_sha256` erken kapısı XML için de çalışır.
- **AC16.3** Given gömülü XSLT ya da `xml-stylesheet` yönergesi taşıyan XML, When belge önizlenir ya da ham dosya indirilir, Then önizleme yalnız ayrıştırılmış alanlardan çizilir; XSLT ne sunucuda ne tarayıcıda çalışır; ham dosya `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` ve tarayıcının işlemeyeceği bir içerik tipiyle verilir. AC9.5 yetki kuralları XML dosyası için de geçerlidir.
- **AC16.4** Given `TICARIFATURA` senaryolu belge, When Masa'da ve onaycı ekranında görüntülenir, Then sabit bir uyarı görünür (TR/EN): SpendGate'teki onay/ret GİB'e iletilmez; ticari faturaya kabul/red yanıtı, faturanın alıcıya iletilmesinden itibaren 8 gün içinde entegratör ya da GİB portalından ayrıca verilmelidir. SpendGate bu süreyi izlemez.
  - **Dilim 27'den itibaren:** Then uyarı iki satırdır, kapanmaz ve geçtiği her ekranda aynı metindir. TR: "Ticari fatura: Savak'taki karar GİB'e gitmez. Yanıtı 8 gün içinde ayrıca verin." / "Savak bu süreyi izlemez." EN: "Commercial invoice: Your decision in Savak does not reach GİB. Respond there separately within 8 days." / "Savak does not track this deadline." O dilime kadar yukarıdaki metin geçerlidir; Dilim 25'te içindeki ürün adı Savak olur (AC25.3).
- **AC16.5** Given onaycı ekranı, When XML kaynaklı belge görüntülenir, Then kaynak ("e-Fatura XML") ve fatura tipi görünür; `manually_corrected` her zaman `false`'tur.
- **AC16.6 (kapı eşitliği)** Given XML yolundan gelen belge, When Dilim 1–2 ve Dilim 10 kabul testleri XML kaynağıyla koşulur, Then aritmetik ve mükerrer kapıları LLM yoluyla aynı sonucu verir (kapı tektir, kaynak ikidir).
- **AC16.7 (smoke genişlemesi)** Given Dilim 14 smoke ortamı, When smoke betiği bir sentetik XML ile akışı koşar, Then yükle → `SUBMIT` → Mailpit'te onay e-postası → `APPROVE` → ikinci tıklama `410` zinciri yeşildir ve LLM sağlayıcısı çağrılmaz. #37'ye not düşülür: konteynerde uçtan uca onay akışı artık CI'dadır; #37'de yalnız gerçek anahtarla LLM yolu kalır.

## Dilim 17 — Ayrıştırıcı Değerlendirme Düzeneği

Kapsam: Uygulama veritabanından bağımsız `npm run eval` komutu; değerlendirme seti biçimi; ikinci sağlayıcı adaptörü (Gemini) aynı `LLMExtractorPort` arkasında; rapor. **Bu dilim yalnız düzeneği kurar.** Gerçek XML+PDF seti yoktur; sentetik veriyle sağlayıcı seçilmez ve ADR-0009 gerçek veri gelene kadar `Proposed` kalır.
Şema etkisi: yok.

Girdi ön koşulu:
- **G17.1 (isteğe bağlı)** Anthropic ve Gemini anahtarları. Yoksa gerçek koşu yapılmaz; dilim yine kapanır.
- **G17.2 (isteğe bağlı)** En az 5 taranmış ya da fotoğraflanmış gerçek fatura (ürün sahibinin kişisel faturaları olur), `eval/private/` altında. Yoksa tarama tablosu yalnız `synthetic-degraded` vakalarla dolar.
- **G17.3 (dilimi bloklamaz)** En az 20 gerçek fatura. Gelene kadar ADR-0009 `Proposed` kalır.

Keşif ön koşulu:
- **K17.1** İkinci sağlayıcının şemalı çıktı ve araçsız çağrıyı Anthropic adaptörüyle eşdeğer biçimde desteklediği, sağlayıcının güncel belgelerinden.
- **K17.2** Her iki sağlayıcının güncel birim fiyatları, kaynak adresi ve tarihiyle.

Set kuralları:
- **XML eşli vaka:** aynı faturanın XML'i ve PDF'i. Doğru cevap Dilim 15 ayrıştırıcısının XML çıktısıdır.
- **Elle etiketli vaka:** taranmış ya da fotoğraflanmış fatura + elle yazılmış doğru cevap. XML'den üretilmiş PDF temiz olduğu için iyimser sonuç verir; bu vakalar o yanlılığı ölçer.
- Uygulama XSLT çalıştırmaz (AC16.3). Sentetik eş PDF'ler, uygulamanın **dışında** duran bir geliştirici aracıyla, yalnız kendi ürettiğimiz XML'lerden üretilir.
- Gerçek faturalar `eval/private/` altında, git ve Docker bağlamı dışında kalır. Repoya yalnız `eval/synthetic/` girer.
- Her vaka manifestte bir **köken** taşır: `synthetic`, `synthetic-degraded` (yazdırılıp taranmış/fotoğraflanmış ya da programla bozulmuş), `gib-sample`, `real`.

- **AC17.1** Given bir set manifesti ve adaptör adı, When `npm run eval -- --adapter=<ad>` çalışır, Then her vaka üretimdeki aynı port, aynı Zod şeması ve aynı domain doğrulamasından geçer; rapor (JSON + Markdown) şunları içerir: düzeltmesiz `EXTRACTED` oranı, alan bazında doğruluk, karantina sebebi dağılımı, gecikme ve belge başı maliyet.
- **AC17.2** Given XML eşli vaka, When değerlendirilir, Then beklenen değerler XML ayrıştırıcıdan gelir ve karşılaştırma kuruş düzeyinde birebirdir.
- **AC17.3** Given rapor, When üretilir, Then sonuçlar köken ve tür ("dijital PDF" / "tarama-fotoğraf") bazında ayrı tablolardadır; harmanlanmış tek skor verilmez. Sette `real` kökenli vaka yoksa raporun başında "Bu rapor sağlayıcı seçimine dayanak olamaz" uyarısı basılır.
- **AC17.4** Given belge başı maliyet, When hesaplanır, Then kullanılan birim fiyatlar bir yapılandırma dosyasından okunur ve rapor her fiyatın **kaynağını (URL) ve alındığı tarihi** basar; kaynağı ya da tarihi olmayan fiyatla maliyet hesaplanmaz.
- **AC17.5** Given ikinci sağlayıcı adaptörü, When AC3.1–AC3.3 sözleşme testleri adaptör parametresiyle koşulur, Then zaman aşımı, şema dışı çıktı, ret ve prompt-injection izolasyonu iki adaptörde de aynı sonucu verir; modele araç verilmez.
- **AC17.6** Given CI, When düzenek `FakeLLMAdapter` ve sentetik setle koşar, Then dış ağa çıkılmaz ve rapor biçimi doğrulanır. Gerçek sağlayıcı koşusu elle yapılır; anahtar yoksa komut eksik değişkeni adıyla söyleyip durur.
- **AC17.7** Given `eval/` altında `eval/synthetic/` dışında git'e eklenmiş bir dosya, When `npm run check` çalışır, Then kapı düşer. `eval/private/` `.gitignore` ve `.dockerignore` içindedir.
- **AC17.8** Given dilim biter, When `docs/adr/0009-*` yazılır, Then durumu `Proposed`'dur, karar bölümü boştur ve "en az 20 `real` kökenli vaka (en az 5'i tarama/fotoğraf) ölçülmeden Accepted olamaz" koşulunu taşır; üretim adaptörü seçimi (`env.ts`) değişmez. Yurt dışına veri aktarımı (KVKK) sorusu açık olarak kayıtlıdır.

## Dilim 18 — Onay Dayanıklılığı (#33 + Yedek Onaycı)

Kapsam: Teslimatı tükenen onay e-postasının operatöre görünmesi ve yeniden gönderim; departman başına isteğe bağlı yedek onaycı. Çok seviyeli onay değildir: iki kişiden **biri** karar verir.
Şema etkisi: `departments.backup_approver_email` (nullable); `approval_tokens.approver_email` ve `approver_role` (`PRIMARY | BACKUP`); rezervasyon başına tek token varsayan kısıt varsa (rezervasyon, rol) tekilliğine çevrilir.

Keşif ön koşulu:
- **K18.1** Şemada rezervasyon başına tek token varsayan kısıt ya da kod yolu olup olmadığı, `dosya:satır` ile.

- **AC18.1** Given bir `APPROVAL_LINK` mesajı `OUTBOX_MAX_ATTEMPTS` denemeyi tüketmiş, When `OPERATOR` Masa'yı açar, Then belgede "onay e-postası teslim edilemedi" uyarısı, alıcı ve hata sınıfı görünür; liste bu duruma göre süzülebilir.
  - **Dilim 29'dan itibaren:** Then belge "E-posta ulaşmadı" grubunda görünür; kime ulaşmadığı (asıl onaycı, yedek onaycı ya da ikisi), alıcı adresi ve hatanın nedeni yazar. O dilime kadar yukarıdaki metin geçerlidir.
- **AC18.2** Given hâlâ `RESERVED` bir belge, When `OPERATOR` bir alıcı için "yeniden gönder" der, Then o alıcının eski token'ı `410` döner, yeni token ve yeni outbox mesajı oluşur; `expires_at` **değişmez** (yeniden gönderim 72 saatlik SLA'yı uzatmaz). Uç rate-limit altındadır.
- **AC18.3 (ham link)** Given yeniden gönderim yanıtı, When döner, Then yeni ham link operatöre **bir kez** gösterilir (SUBMIT yanıtıyla aynı kural); sonraki hiçbir okuma ucu ham linki vermez ve outbox gövdesindeki link ADR-0005 §4'teki gibi gönderim, kapanış ya da MAX denemede silinir. ADR-0005 §4'teki "yalnız SUBMIT yanıtında" ifadesi ADR-0008 §7 ile "token'ı üreten yanıtta" olarak genişler. Bu dilimin PR'ı ADR-0005 başlığına `Durum: Kısmen değiştirildi (ADR-0008 §7)` satırını ekler; karar ve gerekçe metni değişmez.
- **AC18.4** Given yedek onaycısı tanımlı departman, When belge `SUBMIT` edilir, Then tek rezervasyon, iki token ve iki outbox mesajı oluşur; SUBMIT yanıtı iki ham linki alıcı adlarıyla bir kez gösterir.
- **AC18.5** Given iki geçerli link, When onaycılardan biri `APPROVE` ya da `REJECT` eder, Then rezervasyon tüketilir, **iki token da** tüketilmiş sayılır, diğer link `410` döner ve audit kararı veren e-postayı kaydeder.
- **AC18.6** Given asıl onaycı `APPROVE`, yedek onaycı `REJECT` isteğini eşzamanlı gönderir, When ikisi de işlenir, Then E3 kilit zinciri altında tam olarak biri kazanır, diğeri `410` alır ve defterde en fazla bir kayıt oluşur.
- **AC18.7** Given yedek onaycısı olmayan departman, When v2 onay akışı koşulur, Then davranış v2 ile aynıdır (Dilim 4–5 ve 11 testleri değişmeden geçer).
- **AC18.8** Given yedek onaycı e-postası asıl onaycıyla aynı, When kaydedilir, Then `422` döner.
- **AC18.9** Given süresi dolmuş rezervasyon, When iki linkten biri tıklanır, Then A3 aynen çalışır: `410`, belge aynı transaction'da `EXPIRED`, iki token da geçersiz.

## Dilim 19 — Yönetim Denetim İzi ve Geri Alma (#22, #23)

Kapsam: Kullanıcı ve departman yönetimi işlemleri için silinemez `admin_events`; pasif kullanıcıyı yeniden açma; arşivli departmanı geri alma; `FINANCE` için olay listesi.
Şema etkisi: `admin_events` (yalnız ekleme; UPDATE/DELETE trigger ile engelli).

- **AC19.1** Given kullanıcı açma, pasife alma, yeniden açma, şifre yenileme, departman açma/güncelleme/arşivleme/geri alma, onaycı ya da yedek onaycı değişikliği, When işlem yapılır, Then `admin_events`'e aktör, hedef, olay ve `before`/`after` yazılır; şifre ve hash hiçbir biçimde yazılmaz.
- **AC19.2** Given `admin_events` satırı, When SQL ile UPDATE veya DELETE denenir, Then DB hata verir.
- **AC19.3** Given yönetim işlemi, When olay kaydı yazılamaz, Then işlem aynı transaction'da geri alınır.
- **AC19.4** Given pasif kullanıcı, When `FINANCE` yeniden açar, Then yeni şifre belirlemek zorunludur; eski şifre ve eski oturumlar `401` döner.
- **AC19.5** Given arşivli departman, When `FINANCE` geri alır, Then yeni belge yüklenebilir; geçmiş kayıtlar değişmez.
- **AC19.6** Given `FINANCE` oturumu, When olay listesi istenir, Then sayfalı ve süzülebilir liste döner; `OPERATOR` aynı isteği yaparsa `403` döner.

## Dilim 20 — Veri Koruma

Kapsam: TCKN maskeleme; loglarda kişisel veri ve gizli değer yasağı; sistem dışına çıkan verinin envanteri; atılmış belgeler için saklama süresi; sahipsiz içerik adresli dosya temizliği (#26).
Şema etkisi: `documents.file_purged_at` (`timestamptz`, nullable).

Girdi ön koşulu:
- **G20.1 (isteğe bağlı)** `DISCARDED_RETENTION_DAYS` değeri. Verilmezse 90 gün varsayılır.

İki iş ayrıdır: **saklama işi yalnız işaretler, temizlik işi yalnız siler.** İçerik adresli depoda aynı dosyayı birden çok satır gösterebilir; bu ayrım paylaşılan dosyanın yanlışlıkla silinmesini önler.

- **AC20.1** Given 11 haneli (TCKN) tedarikçi kimliği, When listelerde ve onaycı ekranında gösterilir, Then maskelenir; tam değer yalnız belge ayrıntısında `OPERATOR`/`FINANCE` oturumuna görünür. 10 haneli VKN maskelenmez.
- **AC20.2** Given yükleme → karantina → sunma → onay → ters kayıt akışının tamamı tohumlanmış bilinen bir TCKN, e-posta ve ham token ile koşulur, When API ve işçi logları taranır, Then bu değerlerin hiçbiri loglarda geçmez.
- **AC20.3** Given `docs/DATA.md`, When okunur, Then kişisel veri taşıyan her tablo/alan, saklama süresi ve sistem dışına çıkan her akış (LLM sağlayıcısı, SMTP, Dilim 22'den sonra yedek deposu ve nabız ucu) listelenir. Yurt dışına aktarım sorusu "hukukçuya sorulacak" olarak açık bırakılır; belge hukuki uygunluk iddia etmez.
- **AC20.4 (saklama işi: yalnız işaret)** Given `DISCARDED` ya da `QUARANTINED (PARSE_FAILED)` belge `DISCARDED_RETENTION_DAYS` süresini doldurmuş, When saklama işi çalışır, Then yalnız o satırın `file_purged_at` alanı yazılır ve audit kaydı oluşur; **hiçbir dosya silinmez.** `POSTED`, `REVERSED`, `REJECTED`, `RESERVED`, `EXPIRED` ve `EXTRACTED` belgeler hiçbir zaman işaretlenmez.
- **AC20.5 (temizlik işi: yalnız silme)** Given depodaki bir dosya, When temizlik işi çalışır, Then dosya ancak `file_purged_at IS NULL` olan **hiçbir** `documents` satırı onu göstermiyorsa ve bekleme süresinden eskiyse silinir. Varsayılan mod kuru çalıştırmadır; iş idempotenttir.
- **AC20.6 (paylaşılan dosya)** Given aynı `file_storage_key`'i gösteren iki satır: biri işaretlenmiş `DISCARDED`, diğeri `POSTED`, When saklama ve temizlik işleri art arda çalışır, Then dosya **silinmez** ve `POSTED` belgenin önizlemesi çalışır.
- **AC20.7 (yedek ve restore uyumu)** Given `file_purged_at` dolu satırlar içeren veritabanı, When yedek manifesti üretilir ve restore doğrulaması koşar, Then işaretli satırların dosyası "beklenen eksik" sayılır: yedek `INCOMPLETE` olmaz, restore doğrulaması düşmez. İşaretsiz bir satırın dosyası eksikse ADR-0007 §9 kuralı aynen işler (`INCOMPLETE`, çıkış kodu 3). İki durumun da testi vardır.
- **AC20.8** Given dosyası işaretlenmiş belge, When önizleme istenir, Then `410` ve açıklayıcı boş durum döner; aynı dosya AC9.4 kuralıyla yeniden yüklenebilir.

## Dilim 21 — TLS ve Yapılandırılmış Log

Kapsam: Compose'a isteğe bağlı TLS sonlandırıcı (ters vekil) profili; `Secure` çerezin yerel ağdan çalıştığının kanıtı; istek kimlikli JSON log. ADR-0007 §4'teki "arayüz için ayrı statik sunucu" reddi değişmez: vekil yalnız TLS sonlandırır, arayüzü yine API sunar. Bu ayrım yeni ADR ile kayda geçer.
Şema etkisi: yok.

Girdi ön koşulu:
- **G21.1 (isteğe bağlı)** Sertifika yöntemi (yerel sertifika makamı ya da alan adı) ve ana makine adı. Verilmezse yerel sertifika makamı seçilir; ikinci cihaza kök sertifikayı ürün sahibi yükler.
- **G21.2** Canlı kontrol için yerel ağda ikinci bir cihaz. Yoksa AC21.1 kanıtlanamaz ve dilim kapanmaz.

- **AC21.1** Given TLS profili açık kurulum, When yerel ağdaki **ikinci bir cihazdan** `https://<ana-makine-adı>` açılır, Then giriş başarılı olur ve oturum çerezi `Secure`, `HttpOnly`, `SameSite=Strict` taşır.
- **AC21.2** Given aynı kurulum, When düz `http://` ile istek atılır, Then istek HTTPS'e yönlendirilir ya da reddedilir; oturum çerezi düz HTTP üzerinden hiçbir zaman gönderilmez. AC14.5 gereği yalnız vekil portları ağa açıktır.
- **AC21.3** Given `APP_ORIGIN` HTTPS adresidir, When durum değiştiren oturumlu istek vekil üzerinden gelir, Then Origin denetimi (AC11.4) geçer; e-postadaki onay linki HTTPS'tir ve onay akışı uçtan uca çalışır.
- **AC21.4** Given `TRUST_PROXY=true` ve vekil arkası kurulum, When farklı istemcilerden istek gelir, Then rate-limit gerçek istemci IP'sine göre sayar; istemcinin kendi yazdığı `X-Forwarded-For` değeri sayacı atlatamaz.
- **AC21.5** Given herhangi bir istek, When işlenir, Then tek satır JSON log (zaman, düzey, istek kimliği, yol, durum, süre) yazılır; hata yanıtı aynı istek kimliğini taşır. AC20.2 taraması yeşil kalır.
- **AC21.6** Given sertifika süresi dolmak üzere, When sağlık denetimi çalışır, Then kalan gün sayısı raporlanır (uyarı Dilim 22 kanalından gider).

## Dilim 22 — Zamanlanmış, Şifreli, Makine Dışı Yedek ve Uyarılar

Kapsam: `scripts/backup.sh`'in zamanlanması; yedeğin makineden çıkmadan önce istemci tarafında şifrelenmesi; **S3 uyumlu depoya** kopyalama (CI'da MinIO); içeriden uyarılar ve dışarıdan nabız kontrolü. ADR-0007 §9'daki "yedek uygulama sessizken alınır" koşulu zamanlanmış yedekle çelişir; bu dilim çelişkiyi yeni ADR ile çözer.
Şema etkisi: yok.

Girdi ön koşulu:
- **G22.1** Canlı kontrol için S3 uyumlu bir depo ve yalnız yazma/listeleme yetkili kimlik. Yoksa dilim CI'da MinIO ile geçer ama canlı kanıt alınamaz ve kapanmaz.
- **G22.2** Yedek anahtar çifti: ürün sahibi üretir, sunucuya **yalnız açık anahtarı** verir; özel anahtarın saklandığı yeri runbook için bildirir.
- **G22.3** İşletim uyarı e-posta adresi.
- **G22.4 (isteğe bağlı)** Dış nabız servisi adresi. Yoksa AC22.8'deki sınır belgelenir.

Keşif ön koşulu:
- **K22.1** Yük altında tutarlı yedek için yöntem seçilir (dump ile manifestin aynı anlık görüntüden alınması ya da kısa bakım kipi) ve ADR'ye yazılır.
- **K22.2** Seçilen depoda "yazabilen ama eski yedeği silemeyen" kimliğin mümkün olduğu, sağlayıcının belgelerinden. Mümkün değilse AC22.4'ün son cümlesi belgelenmiş sınıra döner.

- **AC22.1** Given çalışan ve yazma alan uygulama, When zamanlanmış yedek tetiklenir, Then üretilen yedek restore tatbikatını (ADR-0007 §10) geçer; yük altında alınan yedek `INCOMPLETE` ya da tutarsız çıkmaz.
- **AC22.2** Given tamamlanmış yedek, When makineden çıkar, Then istemci tarafında açık anahtarla şifrelenmiştir; S3 uyumlu depoya şifresiz hiçbir parça yazılmaz (depo tarafı şifrelemesi buna sayılmaz).
- **AC22.3** Given sunucu ve konteynerler, When dosya sistemi ve ortam değişkenleri taranır, Then yedek **özel anahtarı sunucuda yoktur**; yalnız açık anahtar bulunur. Özel anahtarın nerede saklandığı `docs/RUNBOOK.md`'de yazılıdır; özel anahtar olmadan restore'un başarısız olduğu testle kanıtlanır.
- **AC22.4** Given zamanlanmış koşu bitmiş, When S3 uyumlu depo denetlenir (CI'da MinIO), Then şifreli yedek oradadır ve özeti yerel `SHA256SUMS` ile eşleşir; yükleme başarısızsa koşu başarısız sayılır. Depo kimlik bilgileri yalnız yazma/listeleme yetkilidir; sunucudaki kimlikle eski yedek silinemez.
- **AC22.5** Given depodan indirilen şifreli yedek, When özel anahtarla açılıp restore tatbikatı koşulur, Then tatbikat yeşildir (yedeğin varlığı değil, geri dönebilirliği kanıtlanır).
- **AC22.6 (içeriden uyarı)** Given son başarılı yedek eşik süreden eski, outbox teslimatı tükenmiş, işçi turu üst üste hata vermiş ya da sertifika bitmek üzere, When izleme turu çalışır, Then işletim adresine tek bir uyarı e-postası gider (aynı arıza için tekrar göndermez); teslimat testte yakalayıcıyla doğrulanır.
- **AC22.7 (dışarıdan nabız)** Given `HEARTBEAT_URL` yapılandırılmış, When her başarılı yedekten ve her sağlıklı izleme turundan sonra, Then o adrese giden bir nabız isteği atılır; sunucu kapalıyken, SMTP arızalıyken ya da izleme turu ölmüşken nabız **kesilir** ve alarmı dışarıdaki servis üretir. CI'da yerel bir alıcıyla hem nabzın atıldığı hem arıza durumunda atılmadığı doğrulanır.
- **AC22.8 (belgelenmiş sınır)** Given `HEARTBEAT_URL` yapılandırılmamış, When uygulama açılır, Then açılış logu ve `/healthz` ayrıntısı "dış nabız yok" der; `docs/RUNBOOK.md` ve `docs/PRODUCT.md` şu sınırı açıkça yazar: içeriden uyarı SMTP'ye ve makinenin ayakta olmasına bağlıdır; makine tamamen kapanırsa ya da SMTP arızalanırsa hiçbir uyarı gitmez.
- **AC22.9** Given saklama politikası, When eski yedekler budanır, Then en son başarılı yedek hiçbir koşulda silinmez.

## Dilim 23 — e-Fatura İmza Doğrulaması (Mali Mühür) — Park Edilebilir

Kapsam: `source = EINVOICE_XML` belgelerde gömülü XML imzasının doğrulanması. **Asgari kapsam:** kriptografik imza geçerliliği + sertifika zincirinin repoda sabitlenmiş kök listesine bağlanması. **İptal kontrolü (CRL/OCSP) yapılmaz;** belgelenmiş sınırdır.
Şema etkisi: `documents.signature_status` (`NOT_CHECKED | VALID | INVALID | UNTRUSTED | MISSING`), imzalayan sertifika konusu ve seri numarası; yeni karantina sebebi `SIGNATURE_INVALID` (öncelik sırasında `PARSE_FAILED`'den sonra, `UNSUPPORTED_CONTENT`'ten önce).

**Park kuralı:** Aynı sorunda 2 başarısız denemeden sonra yama yapılmaz; dal silinir, bulgular issue'ya yazılır, Dilim 24 bu dilim olmadan mühürlenir ve `PRODUCT.md` "e-Fatura imzası doğrulanmaz" cümlesini açıkça taşır. K23.3 olumsuz çıkarsa dilim hiç başlamadan park edilir.

Girdi ön koşulu:
- **G23.1** GİB'in güncel imza kılavuzu ve Kamu SM'nin yürürlükteki kök/alt kök sertifikaları indirilip oturuma verilir. Yoksa dilim başlamaz ve park edilir.
- **G23.2 (isteğe bağlı)** Canlı kontrol için en az bir gerçek imzalı e-Fatura XML'i. Yoksa dilim yalnız test köküyle imzalanmış fixture'larla kanıtlanır ve bu sınır `PRODUCT.md`'ye yazılır.

Keşif ön koşulu:
- **K23.1** İmza profili (ikincil kaynaklara göre UBL içine gömülü XAdES), kanonikleştirme ve özet algoritmaları birincil kaynaktan doğrulanır.
- **K23.2** Sabitlenecek köklerin tam listesi ve özetleri çıkarılır (Kamu SM Eylül 2025'te yeni bir kök sürümü kurmuştur; liste birden çok kuşak içermelidir).
- **K23.3** Node'da bu imza profilini (kanonikleştirme dahil) doğrulayabilen, bakımı süren bir kütüphane olup olmadığı. Asıl park riski budur.

- **AC23.1** Given sabitlenmiş köke zincirlenen geçerli imzalı XML, When yüklenir, Then `signature_status = VALID` olur ve belge normal doğrulamaya devam eder.
- **AC23.2** Given imzalandıktan sonra tek baytı değiştirilmiş XML, When yüklenir, Then `INVALID` → `QUARANTINED (SIGNATURE_INVALID)` olur; tek çıkış `DISCARD`'dır.
- **AC23.3** Given kriptografik olarak geçerli ama sabitlenmiş köklere zincirlenmeyen XML, When yüklenir, Then `UNTRUSTED` → karantina olur.
- **AC23.4** Given imzasız XML, When yüklenir, Then `MISSING` → karantina olur.
- **AC23.5** Given imza sarmalama saldırısı, When yüklenir, Then reddedilir: doğrulanan referans, ayrıştırıcının okuduğu kök belgeyi kapsamak zorundadır.
- **AC23.6** Given doğrulama, When çalışır, Then ağ erişimi yoktur; iptal durumu sorgulanmaz ve bu sınır `PRODUCT.md` ile arayüzde ("iptal durumu denetlenmedi") yazılıdır.
- **AC23.7** Given imzalayan sertifika tedarikçiye değil özel entegratöre ait, When belge görüntülenir, Then imzalayan kimlik gösterilir; sistem imzalayanı tedarikçi VKN'siyle **eşitlemez** (belgelenmiş sınır).
- **AC23.8** Given kök listesi, When güncellenir, Then değişiklik yalnız PR ile yapılır; sertifika özetleri repoda listelidir ve listede olmayan bir dosya `check`'i düşürür.
- **AC23.9** Given Dilim 23'ten önce alınmış XML belgeler, When migration uygulanır, Then `NOT_CHECKED` kalır ve davranışları değişmez.

## Dilim 23B — Kapılar, Testler ve CI

Kapsam: Mühürden önce kapı betiklerinin, devir paketinin, testlerin ve CI'ın bilinen açıkları kapanır (ADR-0017 §1–§3). Uygulama davranışı değişmez.
Şema etkisi: yok. `docs/PRODUCT.md` değişmez.
Bitiş kanıtı (CI ve betik çıktısı, ADR-0017 §2): CI logunda `pull access denied` yoktur ve Docker Hub giriş adımı koşmuştur; mailpit sürüm ve digest ile sabittir; bağlı bir worktree'de pre-commit gerçek depoya dokunmaz; devir paketi ADR zincirini, `.claude/settings.local.json` durumunu ve `.claude/rules/`'u basar.
Mailpit varsayılan compose'da da vardır: üretim yığınındaki mailpit yalnız merge sonrası ve ürün sahibinin açık komutuyla yenilenir.

Girdi ön koşulu:
- **G23B.1** `DOCKERHUB_USERNAME` ve `DOCKERHUB_TOKEN` repo secret'ları tanımlıdır; ürün sahibi `gh secret list` çıktısıyla gösterir. Yoksa AC23B.10 kanıtlanamaz ve dilim kapanmaz.

Keşif ön koşulu:
- **K23B.1** #138 takılmasının nedeni düzeltmeden önce yeniden üretilir; tam vitest çıktısı saklanır.
- **K23B.2** #127'nin soğuk başlangıç tahmini (`offsite:fetch`, `age`) tam kapı yükü altında ölçülür.

- **AC23B.1** (#104, #88) Given ROADMAP'te kalın kimliğin hemen ardından parantezli ek gelen önkoşul (ör. G17.1, "isteğe bağlı" ekiyle) ve ekin kalın metnin içinde olduğu eski biçim, When `check-slice-preconditions` çalışır, Then iki biçimdeki kimlik de toplanır ve discovery dosyasında cevapsızsa kapı düşer; test iki biçimi fixture ile kapsar.
- **AC23B.2** (#57) Given `src/domain/` içinde `crypto.randomUUID(`, `getRandomValues(` ya da `node:crypto` importu, When `check-boundaries` çalışır, Then kapı düşer; kırmızı test önce yazılır.
- **AC23B.3** (#69) Given bağlı bir git worktree, When `.githooks/pre-commit` tam kapıyı koşar, Then geçici git deposu kuran testler hook'un `GIT_DIR`/`GIT_INDEX_FILE` değerlerini devralmaz, sonuç elle koşulan `npm run check` ile aynıdır ve gerçek deponun index'i, ref'leri ve `.git/config`'i değişmez (`core.bare=true` yazılmaz). `.githooks/` değişmesi gerekirse patch'i ürün sahibi uygular.
- **AC23B.4** (#78) Given seçilen bir ADR'nin `Durum: Kısmen değiştirildi (ADR-000N …)` satırı, When `npm run handoff -- <n>` çalışır, Then zincirdeki her ADR, zincir bitene kadar tam metniyle basılır.
- **AC23B.5** (#86) Given `.claude/settings.local.json` var ya da yok, When devir paketi üretilir, Then paket dosyanın varlığını ve varsa yalnız `allow`/`deny`/`ask` kurallarını basar.
- **AC23B.6** (#142) Given `.claude/rules/` altındaki kural dosyaları, When devir paketi üretilir, Then her dosya adıyla ve tam metniyle pakettedir.
- **AC23B.7** (#134) Given alt sürecin stderr'i, When `secret-scan` hata satırı basar, Then yalnız çıkış kodu ve stderr uzunluğu basılır; stderr metni basılmaz.
- **AC23B.8** (#127) Given K23B.2 ölçümü, When `tests/restore-offsite.test.ts` tam kapıda koşar, Then soğuk başlangıç ölçüme göre ele alınmıştır ve ardışık üç tam kapıda zaman aşımı yoktur.
- **AC23B.9** (#138) Given K23B.1'de bulunan neden (tam kapı sırasında kapak uykusu), When `docs/RUNBOOK.md` ve `CLAUDE.md` okunur, Then RUNBOOK açıklanamayan süre ya da zaman aşımında koşu penceresinin uyku kayıtlarına bakma tarifini verir, CLAUDE.md kapak satırını yalnız metin olarak taşır; kod ve test değişmez.
- **AC23B.10** (#113) Given G23B.1 secret'ları, When `ci.yml` `check` ve `smoke` işleri koşar, Then her iki işte Docker Hub çekimleri girişlidir: `smoke`'ta giriş adımı CI logunda koşmuştur, `check`'in adımlardan önce çekilen `postgres:18` servis konteyneri `credentials:` ile G23B.1 secret'larını kullanır.
- **AC23B.11** (#63) Given `docker-compose.smoke.yml` ve `docker-compose.livecheck.yml`, When `spendgate:smoke` ve `spendgate-ops:smoke` etiketli servisler başlar, Then compose imajı çekmeye çalışmaz: build bölümü olan servisler (`migrate`, `ops`) kendi build bölümünden derlenir ve `pull_policy` taşımaz, build bölümü olmayanlar `pull_policy: build` taşır; CI logunda `pull access denied` yoktur ve `tests/smoke.test.ts` bunu birleşik yapılandırmada doğrular.
- **AC23B.12** (#109) Given compose dosyaları, When mailpit imajı okunur, Then imaj sürüm ve digest ile sabittir (`:latest` yok); bir test bunu doğrular.

## Dilim 23C — Şema ve İşletim

Kapsam: Yalnız-ekleme güvencesi, eksik indeks, ops ve yedek dayanıklılığı, TLS vekil tutarlılığı ve güvenli ayrıştırıcının red sebebi (ADR-0017 §1–§3).
Şema etkisi: iki yeni ileri yönlü migration: yalnız-ekleme tablolarına `TRUNCATE` tetikleyicisi (#99) ve `approval_tokens(reservation_id)` düz indeksi (#92). Mevcut migration'lar değişmez (ADR-0006).
`docs/PRODUCT.md` değişir: L1 (TRUNCATE), X14/X16 (bozuk `run.json`), X15 (bağlantı girdisi reddi), H2/X12 (`SPENDGATE_TLS_HOST` + `SPENDGATE_TRUST_PROXY`), F1 (413/415 sebebi loglanır).
Bitiş kanıtı (ADR-0017 §2): migration provası (`spendgate_dev_copy`); `npm run smoke -- --livecheck up --tls --ops` canlı kontrolü. Üretim yükseltmesi yalnız merge sonrası ve ürün sahibinin açık komutuyla yapılır.

Girdi ön koşulu:
- **G23C.1** #82 yaması uygulanmıştır (yama PR'ı 23B'den önce gelir, ADR-0017 §5).

Keşif ön koşulu:
- **K23C.1** #108'in iki yolu kanıtla karşılaştırılır: açılışta red (`SPENDGATE_TLS_HOST` var, `SPENDGATE_TRUST_PROXY` `true` değil) ve vekil güveninin `tls` profilinden türetilmesi. Seçilen yol ve gerekçesi discovery dosyasına yazılır.
- **K23C.2** Testlerin (`tests/`, `tests/db-guard.ts`, sıfırlama yardımcıları) ve restore tatbikatının yalnız-ekleme tablolarını nasıl temizlediği (`TRUNCATE` mı). `TRUNCATE` tetikleyicisi bunları kırıyorsa çözüm discovery dosyasına yazılır; `spendgate_dev` ya da üretim tetikleyicisi gevşetilmez.

- **AC23C.1** (#99) Given `ledger_entries`, `audit_events` ve `admin_events`, When `TRUNCATE` çalışır, Then tetikleyici reddeder ve satırlar kalır.
- **AC23C.2** (#92) Given yeni migration uygulanmış şema, When `approval_tokens` indeksleri okunur, Then `reservation_id` üzerinde düz bir btree indeksi vardır ve `approval_tokens_usable_role_idx` değişmemiştir.
- **AC23C.3** (#132) Given bozuk `run.json`, When ops turu ve izleme turu çalışır, Then ops çökmez ve yeniden başlatma döngüsüne girmez, `ops.state_corrupt` loglar, `stale_backup` koşulu `unknown` kalmadan açılır ve işletim adresine tek uyarı gider. X16 değişiyorsa `docs/PRODUCT.md`'ye girer.
- **AC23C.4** (#125) Given gelecekte tarihli `runningSince`, When izleme turu çalışır, Then değer `lastSuccessAt` gibi tolerans dışında güvenilmez ve `stale_backup` bastırılmaz.
- **AC23C.5** (#130) Given beş addan birini taşıyan sembolik ya da sabit bağlantı girdili yedek kabı, When `scripts/restore-offsite.sh` ya da `decryptBackup` kabı denetler, Then kap açılmadan reddedilir; yalnız düz dosya girdileri kabul edilir. Fazla girdi, `../` içeren ad ve sembolik/sabit bağlantı girdisi için testler `restore-offsite.sh` ve `decryptBackup` yollarının ikisinde de vardır.
- **AC23C.6** (#108) Given `SPENDGATE_TLS_HOST` verilmiş kurulum, When K23C.1'de seçilen yol uygulanır, Then `SPENDGATE_TRUST_PROXY` `true` değilken bütün istemciler tek rate-limit kovasına düşmez: kurulum ya açılmaz ya da vekil güveni profilden gelir.
- **AC23C.7** (#73) Given 5 MiB sınırını aştığı için yükleme denetiminin (`src/server/upload-intake.ts`) ayrıştırmadan önce 413 ile reddettiği ya da güvenli ayrıştırıcının 415 ile reddettiği XML, When yükleme reddedilir, Then red sebebi (413'te `TOO_LARGE`; 415'te `DOCTYPE`, `TOO_MANY_NODES` …) yapılandırılmış logda istek kimliğiyle yazılır; 10 MiB üstü dosya türü okunmadan reddedilir ve sebebi loglanmaz (ADR-0019 §4); satır üretilmez (ADR-0010 §5); log ne dosya içeriğini ne dosya adını taşır (R2).

## Dilim 23D — Arayüz Düzeltmeleri

Kapsam: Masa ve onaycı ekranlarındaki not, metin ve DOM açıkları (ADR-0017 §1–§3). Tasarım kaynağı bugünkü `docs/DESIGN.md`'dir; Eşik v4 ASCII taslak plan onayında verilir.
Şema etkisi: yok.
Bitiş kanıtı (ADR-0017 §2): livecheck yığınında arayüz canlı kontrolü; e2e konsolunda DOM iç içelik uyarısı yoktur.

Girdi ön koşulu: yok.

Keşif ön koşulu:
- **K23D.1** #30 düzeltmesinin dondurulmuş `src/client/screens/screens.css`'e dokunmayı gerektirip gerektirmediği. Gerektiriyorsa stil, `design-lock.mjs`'e uyan bir modül `.css` dosyasına taşınır.

- **AC23D.1** (#83) Given departmanı düzeltilmiş belge, When onaycı düzeltme geçmişini görür, Then satır eski ve yeni departman adlarını gösterir (`— · —` değil); onay görünümü yalnız adları taşır, kimlikleri taşımaz.
- **AC23D.2** (#84) Given `ARITHMETIC_MISMATCH` ile karantinadaki e-Fatura XML'i, When masada açılır, Then XML'e özgü TR/EN karantina notu görünür: tedarikçinin rakamları tutmuyor; elden çıkar ya da düzeltilmiş fatura iste; burada yalnız departman değişir.
  - **Dilim 33'ten itibaren (ADR-0024 §1):** Then not şunu söyler: tedarikçinin rakamları tutmuyor; elden çıkar ya da düzeltilmiş fatura iste. Departman değişikliğinden söz etmez, çünkü hiçbir alan değişmez. O dilime kadar yukarıdaki metin geçerlidir.
- **AC23D.3** (#81) Given her sebepten `UNSUPPORTED_CONTENT` karantinası (PDF ya da XML), When not gösterilir, Then not sebebi yanlış adlandırmaz: kaynaktan bağımsız bir cümle ve sebep listesi görünür.
- **AC23D.4** (#139) Given `PARSE_FAILED` e-Fatura XML satırı, When masada açılır, Then not yapay zekâdan söz etmez ve aynı cümle bölümde bir kez görünür.
- **AC23D.5** (#30) Given ayrıştırılamayan taslak alanı olan düzeltme formu, When `ProblemNotice` görünür, Then `<p>` içinde `<div>` ya da `<p>` yoktur.
- **AC23D.6** (#136) Given `npm run test:e2e`, When bütün spec'ler koşar, Then tarayıcı konsolunda DOM iç içelik uyarısı sıfırdır ve bunu bir e2e denetimi doğrular.
- **AC23D.7** (#139, #81; ADR-0020 §1) Given e-Fatura XML'i, When alanları saklanmadan `UNSUPPORTED_CONTENT` ya da `SIGNATURE_INVALID` ile karantinaya düşer ya da departmanı düzeltilir, Then Masa'daki "alan yok" satırı ve düzeltilen değerler başlığı (TR/EN) yapay zekâdan söz etmez; PDF'in düzeltme başlığı değişmez; `PARSE_FAILED` belgede (PDF ya da XML) "alan yok" satırı ayrıca çizilmez.
  - **Dilim 33'ten itibaren (ADR-0024 §1):** "ya da departmanı düzeltilir" koşulu kalkar, çünkü e-Fatura'da departman değişmez. Dilim 33'ten önce departmanı düzeltilmiş belgenin başlığı korunur ve yapay zekâdan söz etmez. O dilime kadar yukarıdaki metin geçerlidir.

## Dilim 24 — v3.0.0 Mührü: Yükseltme ve Geri Dönüş Tatbikatı

Kapsam: v2.0.0 yedeğinden v3'e yükseltme tatbikatı; aynı yedekle v2.0.0'a geri dönüş tatbikatı; runbook; `v3.0.0` etiketi. Tatbikat yerel bir betiktir ve kaynak yolunu argüman olarak alır; kaynak yedek ve imaj repo dışında durduğu için CI'da koşmaz, kanıtı canlı kontrolde alınır.
Şema etkisi: yok.

Girdi ön koşulu:
- **G24.1** Kaynak yedek ve imaj repo dışında, `~/spendgate-arsiv/` altındadır ve Dilim 24'e kadar silinmez. `backups/` altındaki kopya kaynak olarak **kullanılmaz.**
  - Yedek: `~/spendgate-arsiv/20261207T234923Z` (v2.0.0 şeması, 18 migration; `POSTED`, `REVERSED`, `RESERVED`, `EXPIRED` belgeler içerir; `shasum -c` 7/7 geçer).
  - İmaj: `~/spendgate-arsiv/spendgate-v2.0.0-image.tar.gz`, `v2.0.0` etiketinden (`565100d`) temiz çalışma ağacıyla derlenmiştir. SHA256: `197daf0cf1b603ceb5dbb14fc38912ee1780339bc83e628b5082d693efd3fe3e`.
  - Yol ve özetler `docs/RUNBOOK.md`'ye yazılır.

- **AC24.1 (yükseltme)** Given G24.1 yedeği, When `shasum -c` 7/7 geçtikten sonra boş ortama restore edilir, Then tam 18 uygulanmış migration kaydı görünür. When v3 migration'ları uygulanır, Then açılış kapısı geçer; zarf başına defter toplamı, yalnız-ekleme tablolarının satır sayısı ve her dosyanın özeti yedeğin manifest'iyle birebir aynıdır.
- **AC24.2** Given yükseltilmiş veritabanının ayrı kopyaları, When v2'den kalan veriler elle değiştirilmeden kullanılır, Then eski belgeler `source = LLM` ve `NOT_CHECKED` taşır. Uygulamanın saati (`createApp`'in `now` parametresi) yedekteki token'ın `expires_at` değerinden (2026-12-11 02:49 +03) önceye sabitlenince tek token'lı `RESERVED` belge eski linkiyle onaylanır; başka bir kopyada gerçek saatle aynı link `410` verir ve belge `EXPIRED` olur; yedekteki `EXPIRED` belge yeniden sunulur. Bu AC konteyner imajını değil uygulama kodunu kanıtlar (ADR-0021 §1).
- **AC24.3** Given yükseltilmiş veritabanının adı `_test` ile biten ayrı bir kopyası, When `npm run check` ve `npm run test:e2e` bu kopyada ardışık koşar, Then ikisi de yeşildir. Konteyner smoke testi yükseltilmiş veriyi kullanmaz; ardından kendi boş yığınında koşar ve yeşildir (ADR-0021 §2).
- **AC24.4 (eski imaj yeni şemada açılmaz)** Given v3 şemasına yükseltilmiş veritabanı, When SHA256 özeti G24.1 ile eşleşen saklanan v2.0.0 imajı açılmak istenir, Then açılış kapısı `UNKNOWN` ile durur. Özet eşleşmiyorsa tatbikat imajı yüklemeden durur.
- **AC24.5 (geri dönüş tatbikatı)** Given aynı G24.1 yedeği, When boş bir ortama restore edilip saklanan v2.0.0 imajıyla açılır, Then açılış kapısı geçer, `/healthz` `200` döner, manifest doğrulaması yeşildir ve `v2.0.0` etiketinin `npm run check`'i yeşildir. Şema hiçbir yolda geri alınmaz; yolu eski kodun `db:check`'i belirler ve runbook ikisini de yazar (ADR-0021 §4). (a) Yükseltme yeni migration uygulamadıysa eski commit ve eski imaj aynı veritabanında açılır, yedek açılmaz: `cb167d7` → `v3.0.0` → `cb167d7` tatbikatında yükseltmeden sonra yazılan kayıt geri dönüşten sonra durur. (b) Uyguladıysa yükseltme öncesi yedeğe dönülür: `v2.0.0` → `v3.0.0` → `v2.0.0` tatbikatında yükseltmeden sonra yazılan kayıt kaybolur ve runbook bunu açıkça söyler.
- **AC24.6** Given `docs/RUNBOOK.md` (kurulum, yükseltme, geri dönüş, yedek, restore, anahtar ve kök sertifika değişimi; yükseltme adımında `COMPANY_TAX_ID` ve diğer yeni zorunlu değişkenler), When tatbikat koşar, Then runbook'taki her komutu tatbikat ya da adı ve satırı verilen başka bir betik gerçekten çalıştırır ya da komut kayıtlı bir istisnadır. İstisna gerekçesini ve son gerçek koşusunun git'teki kanıtını (dilim ve dosya) taşır; kanıt yoksa `KANIT YOK` yazılır. Kurulum, yükseltme, geri dönüş ve restore bölümlerinde istisna yoktur; dış yedekten geri dönüşte yalnız gerçek B2 kovası ve gerçek özel anahtarla koşu istisnadır. Haritada olmayan ya da hedef veritabanını adlandırmayan komut `check`'i düşürür (ADR-0021 §3).
- **AC24.7** Given `docs/PRODUCT.md`, When mühür öncesi denetlenir, Then AC13A–AC23 ve AC23B–AC23D ile gelen her davranış şartnamede yer alır, referans ve senkron denetimleri yeşildir, `tests/skip-allowlist.json` boştur ya da her kaydı açık bir issue'ya bağlıdır ve `v3.0.0` etiketlenir.

---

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

**Bitti ölçütü (arayüz dilimleri).** İlgili satırların kanıtı; önce `npm run check`, ardından `npm run test:e2e`; sayfanın e2e'leri yeni ekrana göre yazılmış; ekranda ham çeviri anahtarı ve konsolda DOM iç içelik uyarısı yok; TR ve EN; canlı kontrol onayı; her levha için ekran görüntüsüyle yan yana karşılaştırma ve sapma listesi. Masaüstü sayfa dilimi 768 ve 1024 px'te dokunulan öğeleri ölçer (L221). Her sayfa dilimi kendi düğmelerini de ölçer (L234; satır 25'te kapanır, bu ölçüm sayıma girmez). Telefon dilimlerinin (28, 39, 40, 41) canlı kontrolünde gerçek iPhone ve Android denemesi yapılır. Ana JS parçasının boyutu PR'da önce ve sonra yazılır (L185).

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
Kapsam dışı: 767 px ve altı (AC27.14 dışında); yeni sekmedeki hata sayfası (28).

Girdi ön koşulu:
- **G27.1** Ürün sahibi, uyarı e-postasının konusuna bağlı bir posta kuralı olup olmadığını söylemiştir.
- **G27.2** Bakım PR'ı (#183: kısa devir paketi ve kural dosyaları) birleşmiştir.

Keşif ön koşulu:
- **K27.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K27.2** Fatura bölmesi bugün Masa ile ortaktır; değişikliğin eski Masa'yı nasıl bozmayacağı yazılır.
- **K27.3** Görsel yakınlaştırmanın satır içi stil olmadan nasıl yapılacağı (ADR-0022 §8).
- **K27.4** ■ DUR ve SOR: İngilizcede bu yılın kısa tarih biçimi nedir (L9)? Kaynak yalnız yıllı örnek verir (`2026-12-13 09:40`). Cevap `docs/DESIGN.md` §11.1'e işlenir.

- **AC27.1** (L9) Given bu yıla ve başka yıla ait tarihler, When gösterilir, Then bu yılınki kısa ("17.12 11:02"), başka yılınki yılıyla yazar; kural tek yardımcıdadır ve yıl sınırı birim testlidir.
- **AC27.2** (L10, L21) Given dosyalı, dosyası hiç saklanmamış ve saklama süresi dolmuş belgeler, When bölme açılır, Then dosya bilgisi "PDF · 240 KB" biçimindedir (sayfa sayısı ve miktar birimi yoktur); ötekilerde tek cümle yazar: "Bu belgenin dosyası saklanmadı." ya da "Saklama süresi dolduğu için dosya kaldırıldı."
- **AC27.3** (L18) Given `TICARIFATURA` senaryolu belge, When karar sayfası, makbuzlar ve e-Fatura görüntüleyicisi açılır, Then AC16.4'ün 27'den itibaren geçerli iki satırlık metni TR ve EN birebir, kapanmadan görünür. Eski Masa'daki uyarı da aynı metne geçer.
- **AC27.4** (L23, L41, L156) Given PDF, görsel ve e-Fatura, When bölme açılır, Then çerçeve Savak'ındır; PDF'i tarayıcı gösterir, görselde Savak'ın yakınlaştırması çalışır, e-Fatura alan görüntüleyicisi ve "Ham XML'i indir" ile açılır. `design-lock` yeşildir.
- **AC27.5** (L42) Given onaycı sayfası, When dil değişir, Then dil seçici üst şerittedir ve sayfa yeni dile döner.
- **AC27.6** (L44) Given arşivli departman ve tevkifatlı fatura, When karar sayfası açılır, Then departmanın yanında "(arşivli)", tutarlarda "Ödenecek" görünür.
- **AC27.7** (L69) Given karar isteği yanıtsız koptu, When sayfa bunu fark eder, Then "Sunucudan yanıt gelmedi; karar kaydedilmiş olabilir. Yeniden deneyin." yazar; teyit ve Vazgeç açık kalır.
- **AC27.8** (L70) Given 429 yanıtı, When sayfa açılırken ya da karar gönderilirken gelir, Then "Kısa sürede çok fazla deneme yapıldı. Birkaç dakika bekleyip yeniden deneyin." yazar.
- **AC27.9** (L71) Given açık karar sayfası, When onay süresi dolar, Then Onayla ve Reddet kapanır, "Faturayı göster" kalkar, açık fatura kapanır, altındakiler yerinden oynamaz ve "Onay süresi doldu; operatörden belgeyi yeniden onaya sunmasını isteyin." yazar.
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
- **G28.1** Denemede kullanılacak bir iPhone (Safari) ve bir Android (Chrome) bellidir.

Keşif ön koşulu:
- **K28.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K28.2** Onaycının dosya adresinde token sorgu dizesindedir (#105); PDF yeni sekmede açılınca adres çubuğunda da görünür. Yolları karşılaştırılır ve biri önerilir; en azından log ve yönlendirme sızıntısı testle kapanır.
- **K28.3** Hata sayfasının yalnız gezinme isteğinde dönmesi, veri isteğinde bugünkü JSON'un kalması ve içerik güvenlik başlığı.

- **AC28.1** (L145) Given yeni sekmede açılan fatura isteği, When 401, 404, 410 ya da 500 olur, Then ham JSON ya da boş sayfa yerine sade sayfa çıkar: "Fatura alınamadı." ve "Yeniden dene"; "Oturumunuz kapandı."; "Saklama süresi dolduğu için dosya kaldırıldı." Aynı adrese giden veri isteği bugünkü JSON'u alır.
- **AC28.2** (L148) Given onaycının yeni sekmesi, When fatura açılamaz, Then iki hâl vardır: "Fatura alınamadı." (altında "Yine olmazsa bu sekmeyi kapatıp karar sayfasına dönün.") ve "Link geçersiz". Oturum cümlesi yoktur; sayfanın dili karar sayfasınınkiyle aynıdır (TR ve EN).
- **AC28.3** (L217) Given açık görsel görüntüleyici, When link geçersiz olmuştur, Then görüntüleyicide AC27.10'un metni çıkar ve "Yeniden dene" yoktur; kapatınca karar sayfasına dönülür.
- **AC28.4** (L146) Given telefonda açık görsel, When iki parmakla ya da çift dokunuşla yakınlaştırılır, Then yalnız görsel büyür, parmakların altındaki nokta yerinde kalır; e2e ve gerçek telefonda denenir.
- **AC28.5** (L149) Given onaycı PDF'i yeni sekmede açtı, When karar sayfasına döner, Then sayfa aynı yerde, açık onay ya da ret penceresi yerindedir (gerçek iPhone ve Android).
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

Keşif ön koşulu:
- **K33.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K33.2** Sunucunun e-Fatura'da departman değişikliğini reddetmesinden önce, onu gönderebilen eski ekranın kalktığı.

- **AC33.1** (L29) Given karantinadaki PDF, When 768 px ve üstünde "Bütün alanları düzelt"e basılır, Then kalemler ve başlık tutarları yerinde açılır; kalem eklenmez, silinmez, oranlar listeden seçilir. İlk açılışta yalnız tutmayan değer ve dört başlık alanı açıktır.
- **AC33.2** (L30) Given sekiz kontrol türünün her biri, When tutmaz, Then "Hesaplananı yaz" yalnız sonuç tarafına yazar (satır KDV'si, ara toplam, başlık KDV, tevkifat, KDV dahil toplam, ödenecek). Satır net ya da belge iskontosu tutmuyorken düğme hiçbir kontrolde çıkmaz. Bir kontrol ötekini kendiliğinden düzeltmez. Her tür birim testlidir; hesap tam sayı kuruştur.
- **AC33.3** (L81) Given birden çok değişmiş alan, When kaydedilir, Then tek istekle kaydolur ve her alan eski ve yeni değeriyle ayrı yazılır.
- **AC33.4** (L79) Given `source = EINVOICE_XML` belge, When departman dahil herhangi bir alan düzeltilmek istenir, Then `409` döner ve ekranda düzeltme yolu yoktur; AC15.11, AC23D.2 ve AC23D.7'nin 33'ten itibaren geçerli metinleri sağlanır.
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
Satırlar (10): L46, L48, L88, L89, L90, L91, L111, L174, L175, L202.
Burada kanıtlanan parça: L221 (Yönetim).
Şema etkisi: yok.
Bağımlılık: 25.
`docs/PRODUCT.md` değişir: departman güncellemesi (ADR-0024 §3) ve yeni hata kodu.

Keşif ön koşulu:
- **K37.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K37.2** Eşzamanlılık denetiminin istemciyle birlikte nasıl değişeceği; eski istemcinin isteğine ne olacağı.
- **K37.3** L111 bu dilimde kapanır: Masa (30), Belge (33) ve Bütçe (36) kanıtları yerindedir. Biri eksikse ■ DUR ve SOR.

- **AC37.1** (L90) Given iki FINANCE oturumu aynı departmanı açtı, When biri kaydettikten sonra öteki kaydeder, Then ikincisi yeni bir hata koduyla reddedilir, olay yazılmaz ve "Kaydedilmedi; departman bu arada değişmiş." görünür. Karşılaştırma formun açıldığı andaki ad, onaycı ve yedekledir (ADR-0024 §3); eşzamanlı istek testlidir.
- **AC37.2** (L88) Given hiçbir şeyin değişmediği form, When "Kaydet" denenir, Then istemci istek göndermez.
- **AC37.3** (L89) Given güncel ama değişiklik içermeyen istek sunucuya geldi ya da eskiden gelmiş, When olay kaydı okunur, Then olay yazılmıştır ve "Değişiklik yok" diye okunur (ADR-0012 §3).
- **AC37.4** (L46, L91, L202) Given olay kaydı, When okunur, Then yapan e-postasıyla, sistemin yaptığı "sistem" diye yazar; "Departman açıldı" yedek onaycıyı da gösterir; olay kaydının dört kusuru kapanmıştır (#97, #98, #101, #102).
- **AC37.5** (L48) Given yedek onaycı asılla aynı adres, When kaydedilir, Then hata alanın altında yazar.
- **AC37.6** (L174) Given son aktif FINANCE hesabı, When satır açılır, Then "Pasife al…" baştan kapalıdır ve nedeni yanındadır.
- **AC37.7** (L175) Given üç bölümden birinin isteği düşer, When Yönetim açılır, Then ötekiler çalışır ve düşen bölüm kendi yerinde "Yeniden dene" gösterir.
- **AC37.8** (L111) Given Masa, Belge, Bütçe ve Yönetim'de kaydedilmemiş değer, When "Çıkış yap" ya da üst menü denenir, Then dördünde de sorulur (e2e dördünde).
- **AC37.9** (L221 parçası) Given 768 ve 1024 px, When dokunulan öğeler ölçülür, Then hepsi en az 40 px'tir ve alanları üst üste binmez. Dilim 768 ve 1440 px'te kendi düğmelerini ölçer: boylar `docs/DESIGN.md` §6.3'teki gibidir (L234).

## Dilim 38 — Klavye ve Palet

Kapsam: Dört sayfanın paleti, yardımı ve kısayolları.
Levhalar (16): `KlavyeYardimi`, `KlavyeYardimi768`, `KlavyeYardimiBelge`, `KlavyeYardimiButce`, `KlavyeYardimiYonetim`, `KomutPaleti`, `KomutPaleti768`, `KomutPaletiIngilizce`, `KomutPaletiHaller`, `KomutPaletiBelge`, `KomutPaletiBelgeHaller`, `KomutPaletiButce`, `KomutPaletiButce768`, `KomutPaletiFinansHaller`, `KomutPaletiYonetim`, `KomutPaletiYonetimHaller`.
Satırlar (23): L52, L53, L92, L93, L94, L95, L96, L97, L99, L100, L101, L102, L103, L104, L105, L106, L114, L115, L116, L117, L118, L221, L224.
Şema etkisi: yok.
Bağımlılık: 33, 36, 37.
Kapsam dışı: üretime geçiş (38'de üretime geçilmez; üretim Savak'a 42B'nin v4.0.0 mührüyle geçer, ADR-0023 §7); telefonda arama ve hesap menüsü (41).

Keşif ön koşulu:
- **K38.1** Plan migration gerektirmiyor; gerektirirse ■ DUR ve SOR.
- **K38.2** L221 bu dilimde kapanır: 27, 29, 30, 31, 32, 33, 35, 36 ve 37'nin 768 ve 1024 ölçümleri yerindedir. Biri eksikse ■ DUR ve SOR.
- **K38.3** Aramadaki Türkçe harf eşlemesinin, sunucudaki fatura no normalleştirmesinden ayrı durduğu.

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
