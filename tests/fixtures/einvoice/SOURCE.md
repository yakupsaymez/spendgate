# e-Fatura fixture'ları — kaynak, düzenleme, şematron sonucu

Plan rev. 1 fixture haritası (Dilim 15). Şematron sonucu `tests/einvoice-oracle.test.ts` ile her koşuda doğrulanır (AC15.12); beklenen-başarısız mesajların tam metni ve sebebi `oracle-expected.ts`'tedir. "Beklenen", fixture'ın sınadığı sonuçtur; `after.causes[]` listesinin tamamı Pause 2 testlerinde sabitlenir (ADR-0010 §11). Ayrıştırıcı sonucu `tests/einvoice-safe-parse.test.ts`'tedir.

Kaynak kökü (repo dışı): `~/spendgate-kaynak/gib-20261209/` (G15.1). `UBLTR/` = `UBLTR_1.2.1_Paketi/xml/`, `eFatura/` = `e-FaturaPaketi/xml/`.

Satır biçimi: `dosya` — kaynak; düzenleme; şematron → beklenen.

## Düzen

- Kök: türetilmiş, Write ile yazılmış dosyalar. Şematron taraması kapsar.
- `gib/`: GİB örneklerinin bayt kopyaları (`cp` + sha256; özetler `SHA256SUMS`, test doğrular; `.gitattributes` `-text`). Şematron taraması kapsar.
- `reject/`: 413/415 girdileri. Eşlemeye hiç ulaşmaz; şematron taramasının dışındadır, çünkü kâhinin ayrıştırıcısına varlık saldırısı verilmez (ADR-0010 §1). `reject/gib/` bayt kopyalarıdır.
- `synthetic.ts`: sentetik negatifler (`VARIANTS`: taban fixture + tam metin düzenlemeleri; her düzenleme metinde tam bir kez geçmelidir) ve metin olarak yazılamayan bayt girdileri (`byteFixtures()`). Şematron taraması `VARIANTS`'ı kapsar.

## İmza (C2)

Kökteki türetilmiş dosyaların hiçbiri `ds:Signature` taşımaz (imza: yok). Bu yüzden hiçbiri Dilim 23'te imza örneği olarak kullanılamaz; "geçersiz türetilmiş imza" durumu oluşmaz. `gib/1_TEMEL_FATURA.xml` ve `gib/IHRACAT.xml` orijinal imza elemanlarını taşır (değiştirilmedi).

## İmza doğrulaması — `signing/` (Dilim 23, ADR-0016 §9)

- `signing/gib/4_KULLANICI_ACMA.xml` — `~/spendgate-kaynak/imza-20261219/gib/e-FaturaPaketi/xml/` bayt kopyası (özet `SHA256SUMS`'ta ve G23.1 kaynak `SHA256SUMS`'ıyla aynı). Gerçek Mali Mühür (MMESHS S1 → Kurumsal Kök S1) ile tam geçerli tek GİB örneği; kökü `ProcessUserAccount` olduğu için yalnız doğrulayıcı çekirdeğinde kullanılır, şematron taramasının dışındadır.
- Test PKI (`*.pem`, `*.key`): 2026-12-20'de `openssl` 4.1.1 ile scratchpad'de üretildi; geçerlilik 2026-01-01 – 2046-01-01. Repoya scratchpad'deki `SHA256SUMS`'a karşı denetlenen bayt kopyasıyla alındı (N-notu, dosya yazım kuralının istisnası; `docs/discovery/slice-23.md`). Kök ve ara CA anahtarları atıldı; repoda yalnız iki yaprak anahtarı durur (`test-leaf-rsa.key` RSA 2048, `test-leaf-ec.key` P-384). Yeni bir test sertifikası gerekirse PKI baştan üretilir; `src/server/einvoice/signature/test-root.sha256` ve `test-certs.sha256` (her `.pem` için sertifika ve SPKI özeti; `check-trust-roots` fixture'lardan yeniden hesaplayıp karşılaştırır) güncellenir.
  - `test-root.pem` — ADR-0016 §9'un tek test kökü (RSA). `test-leaf-rsa.pem` ondan, konu `serialNumber` 9000000001.
  - `test-ec-root.pem` → `test-ec-sub.pem` (CA, pathLen 0) → `test-leaf-ec.pem` (P-384, konu `serialNumber` 10000000146: Dilim 20'nin uydurma TCKN'si). Testlerde gerçek P-384 kuşağının (Kurumsal Kök S2, Kök S7) yerine geçer.
  - Negatif yollar (yaprak anahtarları paylaşılır): `rogue-root.pem` + `leaf-rogue.pem` (listede olmayan kök), `test-nonca-sub.pem` (CA:FALSE) + `leaf-under-nonca.pem`, `test-ec-sub2.pem` (pathLen ihlali) + `leaf-under-sub2.pem`, `leaf-no-sign-usage.pem` (yalnız keyEncipherment), `leaf-is-ca.pem` (CA:TRUE yaprak).
- Sertifika bitiş tarihleri (UTC). `tests/einvoice-test-pki.test.ts` bu listeyi gerçek `notAfter` ile karşılaştırır ve bitişe bir yıldan az kalınca `check`'i düşürür. Yenileme adımı `docs/RUNBOOK.md` "Test PKI'sini yenileme"de.
  - `test-root.pem` bitiş 2046-01-01
  - `test-leaf-rsa.pem` bitiş 2046-01-01
  - `test-ec-root.pem` bitiş 2046-01-01
  - `test-ec-sub.pem` bitiş 2046-01-01
  - `test-ec-sub2.pem` bitiş 2046-01-01
  - `test-leaf-ec.pem` bitiş 2046-01-01
  - `test-nonca-sub.pem` bitiş 2046-01-01
  - `rogue-root.pem` bitiş 2046-01-01
  - `leaf-rogue.pem` bitiş 2046-01-01
  - `leaf-under-nonca.pem` bitiş 2046-01-01
  - `leaf-under-sub2.pem` bitiş 2046-01-01
  - `leaf-no-sign-usage.pem` bitiş 2046-01-01
  - `leaf-is-ca.pem` bitiş 2046-01-01
- `signing/sign.ts` — test imzalayıcı: GİB biçiminde XAdES-BES (Enveloped, SignedInfo C14N 1.0 `#WithComments`, iki referans). `src/` bunu hiçbir zaman içe aktarmaz; imaj bağlamında `tests/` yoktur.

## Türetilmiş — EXTRACTED (kök)

- `temel-satis.xml` — `UBLTR/TemelFaturaOrnegi.xml`; yeniden yazıldı: `xml-stylesheet` PI'si, `InvoicePeriod`, `PaymentTerms`, `WebsiteURI`, kişi/iletişim kaldırıldı; `ID` `SGF2026000000101`, yeni `UUID`, tarih 2026-11-20; alıcı `VKN` 1234567890 (G15.3); 2 satır (10×150,00 %20; 3×45,50 %10), `unitCode` C62; pass → EXTRACTED (AC15.1).
- `ticari-satis-iskonto.xml` — `temel-satis.xml`; `TICARIFATURA`; satır 1'e %10 satır iskontosu (150,00; `ChargeIndicator=false`); `AllowanceTotalAmount` 150,00 satır iskontosunu tekrar eder (`UBLTR/TicariFaturaOrnegi` kalıbı, K15.4); pass → EXTRACTED, satır `discount_minor` 15000 (AC15.7).
- `tevkifat.xml` — `UBLTR/TEVKIFAT.xml` yapısı + `temel-satis` tarafları; `TEVKIFAT`, 10×100,00 %20; başlıkta tek `WithholdingTaxTotal` 606/%90 = 180,00; `TaxTotal/TaxAmount` = KDV − tevkifat = 20,00 (`TEVKIFAT.xml:112` kalıbı, K15.2); satırda tevkifat yok; pass → EXTRACTED, AC10.1 aritmetiği, `withheld_vat_minor` 18000 (AC15.2).
- `temel-kdv-sifir.xml` — `eFatura/6_TEMEL_FATURA_KDV_SIFIR.xml` kalıbı (%0 + muafiyet); UBL 2.0 / imzalı örnek yerine `temel-satis` iskeleti; 4×250,00 %0, `TaxExemptionReasonCode` 351; pass → EXTRACTED (KDV oranı 0, AC15.5).
- `belge-iskonto.xml` — `temel-satis.xml`; C1 girdisi: 3×100,00 / 1×33,33 / 7×12,50 %20; belge düzeyi iskonto 10,00 (`cac:AllowanceCharge`, `ChargeIndicator=false`); `TaxExclusiveAmount` 410,83, KDV 82,17, brüt 493,00; pass → EXTRACTED, `document_discount_minor` 1000, M7 payları 713/79/208 (AC15.7, C1).
- `temel-satis-ettn-ikiz.xml` — `temel-satis.xml`; yalnız `ID` `SGF2026000000107` (aynı `UUID` 3B1F6E2A-…); pass → `temel-satis` canlıyken DUPLICATE_CONFLICT (ETTN), o DISCARD edilince EXTRACTED (AC16.1, Dilim 16 canlı kontrol P4 c).
- `temel-satis-tckn.xml` — `temel-satis.xml`; Dilim 20 (AC20.1, AC20.2): tedarikçi gerçek kişi, `PartyIdentification` `TCKN` 10000000146 (uydurma, kontrol haneleri geçerli), `PartyName` yerine `cac:Person` (Deneme Tedarikçi), imza tarafı da TCKN; `ID` `SGF2026000000108`, yeni `UUID` 7C2E4A91-…; tarih ve satırlar `temel-satis` ile aynı; pass → EXTRACTED. Maskeleme ve log taraması bu değeri arar; testler ETTN ikizini `ID` → `SGF2026000000109` tek düzenlemesiyle üretir.
- `xml-stylesheet.xml` — `temel-satis.xml`; 2. satıra `<?xml-stylesheet type="text/xsl" href="http://example.invalid/x.xsl"?>`; `ID` `SGF2026000000106`, yeni `UUID`, tarih 2026-11-25 (canlı kontrolde `temel-satis` ile mükerrer olmasın); pass → EXTRACTED; PI yok sayılır; ham dosya yalnız ek olarak iner (B3, canlı kontrol).

## GİB orijinalleri — `gib/` (bayt kopyası)

Özetler `SHA256SUMS`'ta; G15.1 `SHA256SUMS` satırlarıyla aynıdır. `YTB_Satis_Efatura.xml`'in kaynağı `UBLTR/YTB_Satçs_Efatura.xml`'dir (Safari'nin bozduğu ad); yalnız ad değişti. Biçim: profil / tip / para / KDV; şematron → beklenen (sınanan sebep).

- `IadeFaturasiOrnegi.xml` — TICARIFATURA / IADE / TRY / %18; expected-fail (2) → UNSUPPORTED, TYPE `IADE`; canlı kontrolde ham kod görünür.
- `ISTISNA-1.xml` — TICARIFATURA / ISTISNA / USD; expected-fail (5) → PARSE_FAILED, tedarikçi VKN'si 9 hane (B5).
- `ISTISNA-2.xml` — TICARIFATURA / ISTISNA / USD; expected-fail (2) → PARSE_FAILED `XML_MISSING_FIELD` (`TaxTypeCode`): başlık alt toplamının `TaxScheme`'i boş (`:148-154`, P2-2). ISTISNA tipinin kapsamı E4 tablosundadır.
- `OZELMATRAH.xml` — TICARIFATURA / OZELMATRAH / TRY / %18; expected-fail (1) → UNSUPPORTED, TYPE `OZELMATRAH`.
- `OTV.xml` — TICARIFATURA / SATIS / TRY / %18, vergi 0015+0071; expected-fail (1) → UNSUPPORTED, TAX_TYPE `0071`.
- `IHRACAT.xml` — IHRACAT / ISTISNA / TRY / %0; expected-fail (4) → UNSUPPORTED, PROFILE `IHRACAT`.
- `SARJ.xml` — ENERJI / SARJ / TRY / %20; pass → UNSUPPORTED, PROFILE `ENERJI`, TYPE `SARJ`.
- `HKS-Ornek1.xml` — HKS / SATIS / TRY / %8; pass → UNSUPPORTED, PROFILE `HKS`.
- `HASTANE.xml` — TICARIFATURA / SATIS / TRY / %8; expected-fail (1) → UNSUPPORTED, VAT_RATE 8 (alıcı 1234567890 eşleşir).
- `1_TEMEL_FATURA.xml` — TEMELFATURA / SATIS / TRL / %1; expected-fail (5) → UNSUPPORTED, CURRENCY `TRL`.
- `YTB_Satis_Efatura.xml` — YATIRIMTESVIK / SATIS / TRY / %20; pass → UNSUPPORTED, PROFILE `YATIRIMTESVIK`.
- `TicariFaturaOrnegi.xml` — TICARIFATURA / SATIS / TRY / %18; pass → UNSUPPORTED, RECIPIENT_MISMATCH (9205121120) ve VAT_RATE 18.

## Sentetik negatifler — `synthetic.ts` `VARIANTS`

Taban `T` = `temel-satis.xml`, `W` = `tevkifat.xml`. Tutar tutarlılığı yalnız sınanan sebebe kadar korunur: izin listesi ve sınır sebepleri aritmetikten önce gelir.

- `earsiv` — T; `ProfileID` → EARSIVFATURA; expected-fail → UNSUPPORTED PROFILE (AC15.4).
- `bilinmeyen-tip` — T; `InvoiceTypeCode` → YENITIP; expected-fail → UNSUPPORTED TYPE (AC15.3).
- `stopaj` — T; başlık `TaxTotal`'a `0003` alt toplamı; pass → UNSUPPORTED TAX_TYPE (AC15.5).
- `para-birimi-uyusmaz` — T; satır 2 `PriceAmount@currencyID` → USD; pass → UNSUPPORTED CURRENCY (AC15.5).
- `satir-vergi-belirsiz` — T; satır 2'nin `TaxTotal`'ı silindi, belgede iki oran; pass → UNSUPPORTED LINE_TAX_AMBIGUOUS.
- `tevkifat-satir-vergisiz` — W; satırın `TaxTotal`'ı silindi, belgede tek oran %20; pass → EXTRACTED, satır KDV'si M2 ile 200,00, audit `lineTaxMissing: [1]` (P2-4).
- `belge-iskonto-satir-vergisiz` — `belge-iskonto.xml`; üç satırın `TaxTotal`'ı silindi; pass → EXTRACTED, satır KDV'leri 60,00 / 6,67 / 17,50, audit `lineTaxMissing: [1, 2, 3]` (P2-4).
- `tevkifat-kod-disi` — W; 606 → 699; expected-fail → UNSUPPORTED TAX_TYPE (AC15.5).
- `tevkifat-belirsiz` — W; başlığa ikinci alt toplam 613/%70, satır düzeyi yok; pass → UNSUPPORTED WITHHOLDING_AMBIGUOUS.
- `tevkifat-tutarsiz` — W; satıra `WithholdingTaxTotal` 613/%70, başlık 606; pass → UNSUPPORTED WITHHOLDING_INCONSISTENT.
- `ek-bedel-pozitif` — T; belge düzeyi `ChargeIndicator=true` 50,00 + `ChargeTotalAmount`; pass → UNSUPPORTED CHARGE (AC15.7).
- `ek-bedel-sifir` — T; aynı, tutar 0,00; pass → EXTRACTED + audit (AC15.7).
- `ek-bedel-satir` — T; satır 1'e `ChargeIndicator=true` 25,00; pass → UNSUPPORTED CHARGE (AC15.7).
- `hassasiyet-fiyat` — T; satır 2 fiyatı 45.5012; pass → UNSUPPORTED PRECISION_UNSUPPORTED (AC15.6).
- `hassasiyet-miktar` — T; satır 2 miktarı 3.0005; pass → UNSUPPORTED PRECISION_UNSUPPORTED (AC15.6).
- `hassasiyet-sinirda` — T; miktar 3.000, fiyat 45.5000 (sondaki sıfırlar); pass → EXTRACTED, tam hassasiyet (AC15.6, ADR-0010 §9).
- `hassasiyet-tutar` — T; satır 2 `LineExtensionAmount` 136.505 (para tutarında 3 ondalık); pass → UNSUPPORTED PRECISION_UNSUPPORTED (AC15.6, ADR-0010 §9; ADR incelemesi A3).
- `alici-uyusmaz` — T; alıcı VKN → 9205121120; pass → UNSUPPORTED RECIPIENT_MISMATCH (AC15.10).
- `alici-cift` — T; alıcıya ikinci aday TCKN 12345678901; expected-fail → UNSUPPORTED RECIPIENT_MISMATCH (AC15.10).
- `alici-kimliksiz` — T; alıcı `schemeID` → MERSISNO; expected-fail → UNSUPPORTED RECIPIENT_MISMATCH (AC15.10).
- `tedarikci-cift` — T; tedarikçiye ikinci aday TCKN; expected-fail → PARSE_FAILED (B5).
- `profil-tip-eksik` — T; `ProfileID` ve `InvoiceTypeCode` silindi; expected-fail → 201 + PARSE_FAILED, 500 değil (plan rev. 1 d).
- `vergi-kodu-bos` — T; başlığa `TaxTypeCode`'u boş alt toplam; expected-fail → PARSE_FAILED `XML_MISSING_FIELD` (P2-2).
- `tevkifat-kodu-bos` — W; 606 → boş; expected-fail → PARSE_FAILED `XML_MISSING_FIELD` (P2-2).
- `uzun-tip` — T; `InvoiceTypeCode` 10.240 × `A`; expected-fail → PARSE_FAILED; audit'e ilk 64 karakter + uzunluk (E1).
- `tip-64` — T; `InvoiceTypeCode` 64 × `A`; expected-fail → UNSUPPORTED TYPE, sınırda geçer (E1).
- `tip-karakter` — T; `InvoiceTypeCode` `SATİS` (Türkçe İ); expected-fail → PARSE_FAILED, `[A-Z0-9_]` dışı (E1).
- `uzun-profil` — T; `ProfileID` 65 × `T`; expected-fail → PARSE_FAILED (E1).
- `uzun-para-birimi` — T; `DocumentCurrencyCode` 65 × `T`; expected-fail → PARSE_FAILED (E1).
- `uzun-vergi-kodu` — T; başlığa `TaxTypeCode` 65 × `0`; expected-fail → PARSE_FAILED (E1).
- `uzun-tevkifat-kodu` — W; 606 → 65 × `6`; expected-fail → PARSE_FAILED (E1).
- `uzun-tedarikci-adi` — T; tedarikçi adı 257 × `Ş`; pass → PARSE_FAILED (E1; uzunluk Unicode kod noktasıyla).
- `tedarikci-adi-256` — T; tedarikçi adı 256 × `Ş`; pass → EXTRACTED, sınırda geçer (E1).

### Dilim 16 — ETTN (AC16.1, K16.1) ve kapı eşitliği (AC16.6)

ETTN = `cbc:UUID` (Fatura V1.0 §2.3.7, zorunlu, GUID; şematron Common:225-227 `UUIDCheck`). Bir dosyada canlı kalan iki yükleme farklı ETTN taşımak zorundadır; testler `keys.ts` (`withKeys`, `freshEttn`) ile fatura no ve ETTN'i değiştirir. Bu çalışma zamanı değişikliği yalnız geçerli bir no ve geçerli bir UUID yazar; şematron sonucunu değiştirmez.

- `ettn-eksik` — T; `cbc:UUID` silindi; **pass** (şematronda UUID'nin varlığını arayan kural yok, eksikliği yalnız XSD'nin 1..1'i yakalar) → PARSE_FAILED `XML_MISSING_FIELD` `UUID`.
- `ettn-bos` — T; `cbc:UUID` boş; expected-fail (`UUIDCheck`) → PARSE_FAILED `XML_MISSING_FIELD`.
- `ettn-bicim` — T; tiresiz 32 hex; expected-fail (`UUIDCheck`) → PARSE_FAILED `XML_ETTN_FORMAT` (N2).
- `ettn-bosluklu` — T; geçerli UUID'nin iki yanında boşluk; expected-fail (`UUIDCheck` boşluğa izin vermez) → EXTRACTED, trim + küçük harf (ADR-0010 §6, madde 10). Bilinen sapma: GİB'in reddedeceği biçimi SpendGate kırpıp kabul eder.
- `tedarikci-adi-html` — T; tedarikçi adı `&lt;img src=x onerror=alert(1)&gt;` (XML kaçışlı; okunan değer `<img src=x onerror=alert(1)>`); pass → EXTRACTED; arayüzde düz metin, `img` = 0 (AC16.3, E6/P3).
- `ettn-kucuk-harf` — T; aynı UUID küçük harfle; pass → büyük harfli kopyayla aynı anahtar.
- `parite-satir-kdv-1` — T; satır 2 KDV'si 13.66 (1 kuruş); pass → EXTRACTED (AC1.2).
- `parite-satir-kdv-2` — T; satır 2 KDV'si 13.67 (2 kuruş); pass → ARITHMETIC_MISMATCH (AC1.3).
- `parite-net-2` — T; başlık net 1636.52, brüt/ödenecek 1950.17 (satır toplamından 2 kuruş, 2 satır); pass → EXTRACTED (AC1.4).
- `parite-net-3` — T; başlık net 1636.53, brüt/ödenecek 1950.18; pass → ARITHMETIC_MISMATCH (AC1.4).
- `parite-brut-1` — T; brüt 1950.16 (net + KDV'den 1 kuruş); pass → ARITHMETIC_MISMATCH (AC1.5).
- `parite-usd` — T; `DocumentCurrencyCode` USD; expected-fail (kur bilgisi) → UNSUPPORTED CURRENCY (AC1.7).
- `parite-kdv-18` — T; satır 1 oranı %18; pass → UNSUPPORTED VAT_RATE (AC1.7).
- `parite-odenecek-1` — W; ödenecek 1020.01; pass → ARITHMETIC_MISMATCH (AC10.1).
- `parite-iskonto-kdv` — D; başlık KDV 82.27, brüt/ödenecek 493.10 (dağıtılmış KDV'den 10 kuruş); pass → ARITHMETIC_MISMATCH (AC10.2).

## 415 / 413 — `reject/` ve `byteFixtures()`

- `reject/gib/1_TEMEL_FATURA_ZARF.xml` — `eFatura/` bayt kopyası → 415, kök `StandardBusinessDocument` (AC15.9).
- `reject/gib/KabulUygulamaYanitiOrnegi.xml` — `UBLTR/` bayt kopyası → 415, kök `ApplicationResponse`.
- `reject/gib/Irsaliye-Ornek1.xml` — `UBLTR/` bayt kopyası → 415, kök `DespatchAdvice`.
- `reject/gib/7_UYGULAMA_YANITI_IADE.xml` — `eFatura/` bayt kopyası → 415, iyi biçimli değil (satır 2).
- `reject/yanlis-ad-alani.xml` — yazıldı → 415, kök `Invoice`, ad alanı `…:Invoice-1`.
- `reject/ad-alanisiz.xml` — yazıldı → 415, kök `Invoice`, ad alanı yok.
- `reject/doctype.xml` — yazıldı → 415, iç alt kümesiz `DOCTYPE` (AC15.8).
- `reject/xxe-file.xml` — yazıldı → 415, `file:///etc/passwd` dış varlığı; dosya okunmaz.
- `reject/xxe-network.xml` — yazıldı → 415, dış parametre varlığı + `http://example.invalid`; ağ isteği yok.
- `reject/billion-laughs.xml` — yazıldı → 415, 10 seviyeli varlık genişletme; genişletme yok.
- `reject/iso-8859-9.xml` — yazıldı → 415, UTF-8 dışı `encoding=` bildirimi (ADR-0010 §3).
- `utf-16le-bom` — `byteFixtures()` → 415, UTF-16 BOM.
- `invalid-utf8` — `byteFixtures()` → 415, `temel-satis` içinde geçersiz UTF-8 baytı `0xFF`.
- `zip` — `byteFixtures()` → 415, `PK\x03\x04`.
- `depth-32` — `byteFixtures()` → kabul edilir, derinlik sınırında (32); eşlemede PARSE_FAILED.
- `depth-33` — `byteFixtures()` → 415, derinlik 33.
- `size-5mib-plus-1` — `byteFixtures()` → 413, 5 MiB + 1 bayt, ayrıştırmadan önce.

`general.xslt` ve GİB örneklerine gömülü XSLT ayrıca repoya alınmaz.
