# ADR 0008 — v3.0 Kapsamı, Şartname Birleştirmesi ve e-Fatura Sınırı

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0010 §1, §9)
- Durum: Kısmen değiştirildi (ADR-0017 §1)
- Durum: Kısmen değiştirildi (ADR-0024 §1)
- Durum: Kısmen değiştirildi (ADR-0027 §1, §2, §3)
- Durum: Kısmen değiştirildi (ADR-0029 §1, §3, §6, §7)
- Tarih: 2026-12-08

## Bağlam

v2.0.0 mühürlendi. Dört sorun v3'ü şekillendiriyor:

- **Şartname gerçeği anlatmıyor.** `docs/PRODUCT.md` hâlâ v1.0 metnidir; ADR-0004..0007 onu birçok yerden değiştirdi. Güncel kuralı bulmak için tüm ADR'leri akılda birleştirmek gerekiyor. Her oturum sıfır bağlamla başladığı için bu, projenin kaçınmak istediği bağlam kaybını üretir.
- **Ürünün çekirdeği ölçülmedi.** Gerçek ayrıştırıcı yalnız kayıtlı fixture ile koştu.
- **Türkiye'de B2B faturanın ana biçimi e-Fatura'dır** ve yapılandırılmış XML'dir (UBL-TR). v2 yalnız PDF/görsel + LLM yolunu tanıyor.
- **Süreç kurallarının bir kısmı yalnız metin, ajan yapısı projenin dışında.** `.claude/` denetimi şunları gösterdi:
  - v2'de delinen kurallar (çalıştırılmamış test, canlı onaydan önce push, migration provası) hiçbir hook, komut adımı ya da betiğe bağlı değildi. `/slice-finish` onay sormadan push ediyor; `gate-runner` yeşil özetinde atlanan test sayısını vermiyor.
  - Komutların çağırdığı üç ajan (`gate-runner`, `adversarial-reviewer`, `xray-explorer`) kullanıcı klasöründe duruyor: git'te, devir paketinde ve CI'da yok.
  - 24 kullanıcı düzeyi skill her oturuma yükleniyor; 18'i proje kurallarıyla çakışıyor. Biri her LLM isteğini üçüncü taraf bir geçitten geçirmeyi öneriyor; kontrol edildi, etkin değil: ortam değişkenlerinde, kabuk profillerinde, kullanıcı ve proje `settings` dosyalarında etkin bir yönlendirme (`BASE_URL`/proxy) yok.
  - Devir paketi `.claude/` içeriğini taşımıyor; eleştirmen oturumu bu yapıyı göremiyor.

Proje ticari değildir, ancak gerçek bir şirketin verisini işleyecek titizlikte yürütülür. Müşteri yoktur; çok kiracılı yapı gerekçesizdir.

ADR-0001..0007 bu belgede açıkça değiştirilenler dışında aynen geçerlidir. Değiştirilen yerler: ADR-0004 §1 (şartname metni), ADR-0005 §4 (ham linkin çıktığı yanıt), ADR-0007 §3 (zorunlu ortam değişkenleri), PRODUCT A5 (rastgelelik).

## Karar

1. **v3.0 kapsamı.** Yön: tek şirket kurulumu — ölç, e-Fatura al, işlet. Kurulumun sahibi şirket e-Fatura mükellefi varsayılır. Dilim listesi `docs/ROADMAP.md` v3.0 bölümündedir (Dilim 13A, 13B, 14–24). Kapsam dışı kalanlar §10'dadır.

2. **ADR-0004'te reddedilen alternatif geri alınıyor: `PRODUCT.md` düzenlenir.**
   - ADR-0004 "PRODUCT.md v1.0 metnini düzenlemek" seçeneğini iki gerekçeyle reddetmişti: (i) v1.0.0 tarihsel kontrat izini bozar, (ii) her doküman senkronunda gereksiz ADR üretir.
   - Bu ADR o reddi **geri alır.** Gerekçe: (i) v1 metni `docs/archive/PRODUCT-v1.0.md` yolunda bayt düzeyinde aynı korunur ve `v1.0.0` etiketi zaten onu taşır. (ii) Şartname artık kural **koymaz**, kuralları **özetler**: her kural bir ADR bölümüne veya AC'ye referans verir ve referanslar `npm run check` içinde denetlenir; senkron, davranışı değiştiren PR'ın parçasıdır, ayrı ADR gerekmez. (iii) Yedi ADR'den sonra "v1 metni + farklar" okuma biçiminin maliyeti, korunmak istenen izin faydasını aştı.
   - **ADR-0004 dosyasının başlığına tek satır eklenir:** `Durum: Kısmen değiştirildi (ADR-0008 §2)`. Karar ve gerekçe metni değişmez. (Durum satırı, ADR'lerin değiştirilemezliği kuralının tek istisnasıdır.)
   - **`CLAUDE.md` doğruluk kaynağı sıralaması şöyle güncellenir** (üstteki kazanır):
     1. Çalıştırılabilir şema: `src/contracts/` + `src/db/schema*.ts` + `drizzle/`
     2. Kabul edilmiş ADR'ler: `docs/adr/`
     3. Güncel ürün şartnamesi ve dilim kontratları: `docs/PRODUCT.md` (birleştirilmiş, güncel) ve `docs/ROADMAP.md`
     - `docs/archive/` tarihseldir; hiçbir zaman doğruluk kaynağı değildir.
     - Arşivdeki v1/v2 kabul kriterleri (`docs/archive/ROADMAP-v1-v2.md`) PRODUCT.md referansları ve test adları için atıf kaynağıdır; kural kaynağı değildir. Referans denetimi AC kimliklerini `docs/ROADMAP.md` ile bu dosyada arar.
   - Sıra değişmez; değişen, 3. sıradaki belgenin artık güncel tutulmasıdır. Şartname ile ADR çelişirse ADR kazanır ve çelişki bir hatadır.
   - **Koruma biçimi değişir.** `docs/PRODUCT.md` için ajan düzenleme yasağı kalkar ve `check-adr-gate` korunan listesinden çıkar; yerine iki denetim gelir: referans denetimi (`check-product-refs`, `npm run check` içinde) ve senkron denetimi (CI'da `product-sync`: şema, kontrat, `src/domain/` ya da `src/server/` değişen PR şartnameyi de değiştirir ya da gerekçeli "değişmedi" beyanı taşır; davranış şemaya dokunmadan da değişebilir). `ROADMAP.md`, `MILESTONES.md` ve `docs/archive/` ajan için yasaklı kalır: kabul kriterlerini yalnız ürün sahibi değiştirir.

3. **e-Fatura ikinci alım yoludur; kapı tektir.**
   - UBL-TR XML, `src/server/einvoice/` altında deterministik olarak ayrıştırılır ve LLM yoluyla **aynı** Zod çıkarım şemasına eşlenir. LLM çağrılmaz. Çıktı yine güvenilmez veridir: domain aritmetik ve mükerrer kontrolünden geçmeden bütçeye dokunamaz (ADR-0002 §7 aynen).
   - Yalnız tek `.xml` dosyası kabul edilir; ZIP ve zarf kapsam dışıdır.
   - `documents.source` (`LLM | EINVOICE_XML`) kaynağı kaydeder.
   - **Elle düzeltme XML kaynağında kapalıdır.** XML hukuki kayıttır; karantinaya düşen XML belgesi yalnız `DISCARD` edilir (`department_id` hariç). Bu, PRODUCT Q1'i kaynak bazında daraltır. Risk: UBL-TR'deki yuvarlama, M3 toleransının dışına düşen meşru faturalar üretebilir; Dilim 15 keşfi bunu ölçer. Bulgu çıkarsa çözüm operatör override'ı değil, yeni bir ADR'dir.
   - **Fazla hassasiyet sessizce yuvarlanmaz.** Veri modeli birim fiyatı kuruş (2 ondalık), miktarı binde (3 ondalık) tutar. Bunu aşan satırda iki seçenekten biri uygulanır ve hangisi olduğu Dilim 15 keşfindeki ölçümle bu ADR'ye eklenir: (i) satırın kendi tutarı (`LineExtensionAmount`) esas alınır, ya da (ii) belge açık alt sebeple karantinaya düşer. İkisinin karışımı yoktur.
   - **Ek bedel desteklenmez.** `ChargeIndicator=false` iskontodur ve mevcut iskonto alanlarına eşlenir. Tutarı sıfırdan büyük `ChargeIndicator=true` belgeyi karantinaya düşürür: veri modelinde ek bedel yoktur ve net'e sessizce eklemek M4'ü (başlık net'i esastır) bozardı.
   - **Mükerrer:** ETTN, canlı durumlarla sınırlı ek bir partial unique anahtardır. D1 anahtarı kaynaklar arasında ortaktır: aynı faturanın PDF'i ve XML'i birbirini engeller. `file_sha256` erken kapısı XML için de geçerlidir.
   - **Alıcı denetimi:** XML'deki alıcı kimliği `COMPANY_TAX_ID` ile uyuşmuyorsa belge karantinaya düşer. `COMPANY_TAX_ID` production'da zorunludur (ADR-0007 §3 listesine eklenir).

4. **XML güvenliği.** `DOCTYPE`, dış varlık ve varlık genişletme reddedilir; boyut ve derinlik sınırı vardır; ayrıştırma sırasında ağ ve dosya erişimi yoktur. Gömülü XSLT ne sunucuda ne tarayıcıda çalıştırılır. Önizleme yalnız ayrıştırılmış alanlardan çizilir; ham XML yalnız ek olarak, tarayıcının işlemeyeceği başlıklarla indirilir.

5. **Yönlendirme dört izin listesiyle yapılır.** Listede olmayan her değer — tanınmayan kodlar dahil — `QUARANTINED (UNSUPPORTED_CONTENT)` olur. GİB kod listelerini yılda birkaç kez günceller; yasak listesi yeni bir kodu sessizce desteklenmiş sayardı.
   - **Fatura tipi:** `SATIS`, `TEVKIFAT`.
   - **Senaryo:** `TEMELFATURA`, `TICARIFATURA`. `EARSIVFATURA` listede değildir: e-Fatura uygulamasına kayıtlı bir alıcıya e-Arşiv değil e-Fatura düzenlenmesi gerekir; e-Fatura mükellefi bir şirkete XML olarak e-Arşiv gelmesi beklenen durum değildir ve elde gerçek örnek yoktur. Kâğıt ya da PDF olarak gelen e-Arşiv faturalar mevcut PDF + LLM yolundan alınır.
   - **Vergi türü:** yalnız KDV ve KDV tevkifatı. ÖTV, ÖİV, damga, stopaj ve diğer her vergi türü kodu karantinadır.
   - **Para birimi:** yalnız `TRY`; belge para birimi ve her tutarın `currencyID` niteliği denetlenir.
   - **İade faturası (`IADE`) kararı: desteklenmez, karantinaya düşer.** SpendGate tedarikçiden gelen **gider** faturalarının kapısıdır. Şirkete gelen iade faturası, şirketin müşterisinden dönen satış iadesidir; gider değildir. Şirketin tedarikçiye yaptığı iade şirketin **kestiği** belgedir ve SpendGate'e girmez. Deftere işlenmiş bir giderin geri alınması yalnız `FINANCE` tam `REVERSE` kaydıyla yapılır (L3). İadeyi negatif gider olarak işlemek E2 ve L3'ü yeniden açardı.

6. **Ticari fatura yanıtı kapsam dışıdır.** `TICARIFATURA` senaryosunda alıcının kabul/red uygulama yanıtı için süre, faturanın alıcıya iletilmesinden itibaren 8 gündür; yanıt verilmezse fatura kabul edilmiş sayılır. SpendGate'in `APPROVE`/`REJECT` kararı **iç bütçe kararıdır**, GİB'e iletilmez ve bu süreyi izlemez (XML iletim tarihini taşımaz). Arayüz bunu her `TICARIFATURA` belgesinde sabit bir uyarıyla söyler.

7. **Tek onaycı kuralı değişir: yedek onaycı.**
   - PRODUCT §2 "departmanına atanmış tek kişi" ve §6 "onay delegasyonu/vekalet kapsam dışı" ifadeleri değişir: departman isteğe bağlı bir `backup_approver_email` taşır.
   - Bu çok seviyeli onay değildir. `SUBMIT` **tek rezervasyon** için iki token ve iki outbox mesajı üretir. **İlk karar rezervasyonu tüketir;** aynı transaction'da iki token da tüketilmiş sayılır ve **diğer token `410` döner.** Karar E3 kilit zinciri altında verilir; eşzamanlı iki karardan tam olarak biri kazanır.
   - Audit, kararı hangi adresin verdiğini kaydeder. Süre aşımı (A3/A4) iki token için ortaktır.
   - **Yeniden gönderim** eski token'ı geçersiz kılar, yeni token üretir ve 72 saatlik süreyi **uzatmaz.**
   - **Ham link (ADR-0005 §4'ü genişletir):** ADR-0005 "ham link sunucudan yalnız SUBMIT yanıtında bir kez çıkar" diyordu. Yeni kural: ham link, **token'ı üreten yanıtta** (SUBMIT ya da yeniden gönderim) operatöre bir kez gösterilir; başka hiçbir uç onu vermez. Outbox gövdesindeki linkin silinme kuralı değişmez.
   - Yedek onaycı tanımsızsa davranış v2 ile aynıdır.

8. **e-Fatura imza doğrulaması asgari kapsamlıdır ve park edilebilir.** Kapsam: kriptografik imza geçerliliği + zincirin repoda sabitlenmiş kök listesine bağlanması + imza sarmalama koruması. İptal (CRL/OCSP) denetlenmez; imzalayan özel entegratör olabilir ve tedarikçi kimliğiyle eşitlenmez. İkisi de şartnamede ve arayüzde yazılı sınırdır. Aynı sorunda iki başarısız denemede dilim park edilir ve v3 onsuz mühürlenir.

9. **Süreç kuralları mekanizmaya bağlanır; ajan yapısı projeye girer.** Bir kural ya hook, ya komut adımı, ya `check`/CI betiğidir; hiçbirine çevrilemeyen kural `CLAUDE.md`'de "yalnız metin" diye işaretlenir. Bağlantılar ROADMAP Dilim 13B'dedir. Kararlar:
   - **Birim dilimdir;** "Gün" kullanılmaz. Dilim 13 ikiye bölünür: 13A yalnız belge, 13B mekanizmalar.
   - **Ajan kendi yetki ayarını gevşetmez.** `.claude/settings.json` ajan için düzenleme yasağına girer. Bu dosyada ve `ROADMAP.md`, `MILESTONES.md`, `docs/archive/` altında gereken her değişikliği ajan patch olarak hazırlar; `git apply`'ı ürün sahibi çalıştırır.
   - **Canlı onay:** `/slice-finish` kapılar yeşil bittikten sonra açık bir soru sorar; kullanıcı sohbette onaylamadan push ve PR adımı çalışmaz. İkinci katman: `git push` ve `gh pr create` `settings.json`'da `ask` izin kuralındadır. `ask` kuralının otomatik onay kipinde de soru açtığı Dilim 13B keşfinde doğrulanır; açmıyorsa bu katman yalnız metindir ve öyle yazılır. `/slice-pause`'un Draft PR'ı komut düzeyindeki tek istisnadır.
   - **Çalıştırılmamış test commit'lenmez:** atlanan her test gerekçeli bir izin listesinde olmak zorundadır; `gate-runner` her çıktıda atlanan sayısını verir.
   - **Ön koşullar:** girdi (`G`) ve keşif (`K`) ön koşulları `/slice-start`'ın zorladığı adımdır; tek engelde dal açılmaz.
   - **Migration provası** `/slice-finish`'in adımıdır.
   - **Ajanlar repodadır:** üç ajan `.claude/agents/` altında sürümlenir; komutların andığı her ajan ve betiğin varlığı `check` ile denetlenir.
   - **Kullanıcı düzeyi skill'ler:** proje kurallarıyla çakışan 18 skill yalnız bu projenin `settings.json`'ında yasaklanır; kullanıcı düzeyine dokunulmaz. Proje kuralları kullanıcı düzeyi skill'lerin önündedir.
   - **Saf domain genişler (PRODUCT A5):** zaman **ve rastgelelik** domain'e parametre olarak gelir. `check-boundaries` `Date.now(`, `Math.random(` ve `https` içe aktarımını da yakalar.
   - **Devir paketi** `.claude/` özetini, betikleri, CI işlerini ve kullanıcı düzeyi ajan/skill adlarını (projede kapalı olup olmadıklarıyla) basar; dilim numarasıyla çağrılınca o dilimin ayrıntısını ekler; arşivi hiçbir zaman basmaz.
   - CI'da konteyner smoke testi ve boş veritabanından ilk kurulum E2E'si kapıdır (Dilim 14). Yeni CI işleri (`smoke`, `product-sync`, tuhaflık beyanı) ancak ürün sahibi GitHub ruleset'te zorunlu durum denetimi olarak eklediğinde merge'i durdurur; eklenene kadar "zorunlu" ifadesi yalnız metindir.
   - **Yalnız metin kalanlar:** fark edilen tuhaflığın eksiksiz kaydedilmesi (beyanı CI zorlar, eksiksizliğini zorlayamaz); bağlam %60 kuralı (uyaran bir hook kurulamazsa); para tutarlarının tam sayı kuruş olması; `Edit`/`Write` yasaklarının kabuktan aşılabilmesi.
   - `/advisor` v3 yüksek risk noktaları: Dilim 15 (XML güvenliği + eşleme kuralları), Dilim 18 (iki token'lı eşzamanlı karar), Dilim 22 (yük altında tutarlı yedek), Dilim 23 (imza doğrulama).

10. **Kapsam dışı (v3.0).** Ticari fatura uygulama yanıtı; canlı GİB/özel entegratör bağlantısı; çok kiracılı SaaS ve SSO; banka ödeme talimatı; ERP/muhasebe aktarımı; döviz; KDV ve KDV tevkifatı dışındaki vergiler; iade faturası; ek bedel; e-Arşiv XML ve ZIP alımı; çok seviyeli onay, bütçe aşım onayı, rollover; imzada iptal kontrolü; `ISTISNA`/`OZELMATRAH`/`IHRACKAYITLI` tipleri; LLM isteklerinin kayıtsız bir üçüncü taraf geçidinden geçirilmesi.

11. **Sağlayıcı kararı ertelenir ve sentetik veriyle verilmez.** Dilim 17 yalnız değerlendirme düzeneğini kurar. ADR-0009 `Proposed` olarak açılır ve en az 20 gerçek fatura (en az 5'i tarama/fotoğraf) ölçülmeden `Accepted` olamaz. Yurt dışına kişisel veri aktarımı (KVKK) sorusu açıktır; bu proje hukuki uygunluk iddia etmez.

12. **Yükseltme kaynağı sabittir ve repo dışındadır.** v3.0.0 mühür tatbikatı `~/spendgate-arsiv/20261207T234923Z` yedeğini (v2.0.0 şeması, 18 migration; `shasum -c` 7/7) ve `~/spendgate-arsiv/spendgate-v2.0.0-image.tar.gz` imajını (`v2.0.0` etiketi, `565100d`, temiz çalışma ağacı; SHA256 `197daf0cf1b603ceb5dbb14fc38912ee1780339bc83e628b5082d693efd3fe3e`) kullanır. `backups/` altındaki kopya kaynak değildir. Yol ve özetler `docs/RUNBOOK.md`'ye yazılır. Geri dönüşün yolu şema geri alma değil, yükseltme öncesi yedektir.

## Doğrulama durumu

Planlama sırasında `ebelge.gib.gov.tr` otomatik erişime kapalıydı; aşağıdakiler ikincil kaynaklardan gelir ve ilgili dilimin keşif ön koşulunda birincil kaynaktan doğrulanır: güncel paket sürümü (UBL-TR 1.2.1), tip ve senaryo kod listeleri, KDV vergi türü kodu, tevkifatın `WithholdingTaxTotal` altında kodlanışı, ondalık hassasiyet sınırları, ETTN alanı, imza profili. Ticari yanıt süresi (8 gün) ve "e-Fatura kullanıcısına e-Fatura düzenlenir" kuralı birden çok bağımsız kaynakta tutarlıdır. Claude Code tarafında skill yasak kuralının varlığı ve durum satırındaki bağlam yüzdesi belgelerden doğrulandı; tam sözdizimi ve hook'tan okunabilirlik Dilim 13B keşfindedir.

## Reddedilen alternatifler

- **`PRODUCT.md`'yi v1 metniyle bırakıp yanına `PRODUCT-v3.md` yazmak:** İki "şartname" doğruluk kaynağı sıralamasını bulanıklaştırır.
- **`PRODUCT.md`'yi `adr-gate` altında tutmak:** Şartnameyi güncelleyen her dilimi bir ADR'ye dokunmaya zorlar; ADR-0004'ün kaçınmak istediği gereksiz ADR'yi tam da bu üretir.
- **Süreç kurallarını yalnız `CLAUDE.md`'ye eklemek:** v2'de delinen kuralların hepsi bu türdendi.
- **Komutları baştan yazmak:** `/slice-merge` v2'de sorunsuz çalıştı; eksik olan yapı değil, birkaç adımdır.
- **Ajanın `settings.json`'ı kendisinin düzenlemesi:** Denetlenen, denetimin sınırını kendi çizmiş olur.
- **Ajanları kullanıcı klasöründe bırakmak:** Sürümlenmez, CI'da ve başka makinede yoktur, devir paketine girmez.
- **Çakışan skill'leri kullanıcı düzeyinde silmek:** Diğer projeleri etkiler; sorun yalnız bu projenin kurallarıyla çakışmadır.
- **`/slice-finish`'e onay argümanı eklemek:** Argüman alışkanlıkla yazılır; kapılar bittikten sonra sorulan açık soru, onayın canlı kontrolden sonra verildiğini garanti eder.
- **Çok kiracılı SaaS:** Müşteri yokken kimlik, oturum ve rate-limit tasarımını (ADR-0005 §10 dahil) baştan açar.
- **Canlı entegratör bağlantısı:** Ticari sözleşme ve test hesabı gerektirir; CI'da doğrulanamaz.
- **e-Fatura'yı LLM yolundan geçirmek:** Yapılandırılmış veriyi olasılıksal okuyucuya verip hata üretmektir.
- **XML kaynağında elle düzeltmeye izin vermek:** İmzalı hukuki kaydın içeriğinden sapan bir defter kaydı doğurur.
- **Fazla hassasiyeti yuvarlamak:** Satır tutarı ile hesaplanan tutar arasında açıklanamayan kuruş farkları üretir ve M3 toleransını gerçek hatalar için tüketir.
- **Ek bedeli net'e eklemek ya da yok saymak:** İlki veri modelinde izi olmayan bir tutar yaratır, ikincisi bütçeden eksik bloke eder.
- **Tip, vergi ya da para birimi için yasak listesi:** Yeni eklenen GİB kodları sessizce desteklenmiş sayılır.
- **`EARSIVFATURA`'yı listede tutmak:** Gerçek örneği olmayan ve beklenmeyen bir girdi yolunu test edilmeden açık bırakır.
- **İade faturasını negatif gider olarak işlemek:** E2 ve L3'ü yeniden açar.
- **Ticari yanıtı SpendGate'ten göndermek:** Mali mühürle imzalı belge üretimi ve entegratör bağlantısı gerektirir.
- **İki onaycının ikisinin de onayını istemek:** Çok seviyeli onaydır; amaç dayanıklılıktır, ek denetim değil.
- **Yedek onaycıya ayrı rezervasyon:** Bütçeyi iki kez bloke eder.
- **Yeniden gönderimde ham linki operatöre göstermemek:** E-posta zaten teslim edilememişken operatörün linki başka yoldan iletme imkânını keser; SUBMIT'te gösterilen linkten daha fazla yetki vermez.
- **İmzada iptal kontrolü:** Doğrulama anında ağ erişimi ve dış servis bağımlılığı getirir.
- **Sentetik veriyle sağlayıcı seçmek:** Kendi ürettiğimiz temiz belgede ölçülen doğruluk gerçek faturadaki doğruluğu göstermez.
- **Şema geri alma (down migration) ile geri dönüş:** Proje yalnız ileri yönlü migration kullanır (ADR-0003, ADR-0006); geri dönüş yedekle yapılır.
