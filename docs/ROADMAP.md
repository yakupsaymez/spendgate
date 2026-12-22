# SpendGate — Dikey Dilim Yol Haritası (v3.0)

> Kapsam açılışı ve v3.0 değişmezleri `docs/adr/0008-v3-scope-and-contract-consolidation.md` belgesindedir. `ADR-0001..0007`, ADR-0008'de açıkça değiştirilenler dışında aynen geçerlidir.

Yön: **tek şirket kurulumu — ölç, e-Fatura al, işlet.** Çok kiracılı yapı yoktur; v2 mimarisi korunur. Kurulumun sahibi şirket e-Fatura mükellefi varsayılır.
Plan 16 dilimdir: 13A, 13B, 14–23, 23B, 23C, 23D ve 24. 1 dilim = 1 branch = 1 PR. Dilim kimliği harf taşıyabilir (`slice/13a-<slug>`).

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
- **AC23D.3** (#81) Given her sebepten `UNSUPPORTED_CONTENT` karantinası (PDF ya da XML), When not gösterilir, Then not sebebi yanlış adlandırmaz: kaynaktan bağımsız bir cümle ve sebep listesi görünür.
- **AC23D.4** (#139) Given `PARSE_FAILED` e-Fatura XML satırı, When masada açılır, Then not yapay zekâdan söz etmez ve aynı cümle bölümde bir kez görünür.
- **AC23D.5** (#30) Given ayrıştırılamayan taslak alanı olan düzeltme formu, When `ProblemNotice` görünür, Then `<p>` içinde `<div>` ya da `<p>` yoktur.
- **AC23D.6** (#136) Given `npm run test:e2e`, When bütün spec'ler koşar, Then tarayıcı konsolunda DOM iç içelik uyarısı sıfırdır ve bunu bir e2e denetimi doğrular.
- **AC23D.7** (#139, #81; ADR-0020 §1) Given e-Fatura XML'i, When alanları saklanmadan `UNSUPPORTED_CONTENT` ya da `SIGNATURE_INVALID` ile karantinaya düşer ya da departmanı düzeltilir, Then Masa'daki "alan yok" satırı ve düzeltilen değerler başlığı (TR/EN) yapay zekâdan söz etmez; PDF'in düzeltme başlığı değişmez; `PARSE_FAILED` belgede (PDF ya da XML) "alan yok" satırı ayrıca çizilmez.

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

## Park Edilenler ve Kesin Hayır Listesi (v3.0)

**Fikir olarak park:** #19 (Eşik v4 cilalama), #29 (kapalı dönemi yeniden açma), `ISTISNA`/`OZELMATRAH`/`IHRACKAYITLI` tipleri, ek bedel (`ChargeIndicator=true`) desteği, e-Arşiv XML alımı, ZIP/zarf alımı, entegratör gelen kutusundan otomatik çekme.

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
