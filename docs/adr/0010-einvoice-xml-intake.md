# ADR 0010 — e-Fatura (UBL-TR) XML Alımı: Ayrıştırma, Eşleme, Yönlendirme ve Kâhin

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0024 §1)
- Tarih: 2026-12-10
- Kabul: 2026-12-10, ürün sahibi

## Bağlam

ADR-0008 §3–§5 e-Fatura'yı LLM'siz ikinci alım yolu yaptı ve iki kararı Dilim 15 keşfine bıraktı: fazla hassasiyet kuralı (§3, (i) ya da (ii)) ve XML güvenliğinin somut sınırları (§4). Dilim 15 keşfi (`docs/discovery/slice-15.md`) bunları GİB'in birincil kaynaklarıyla ölçtü (G15.1 paketi: UBL-TR 1.2.1, şematron 2026-08-21, Kod Listeleri V1.43).

Ölçümlerin özeti:
- Hiçbir GİB örneği olduğu gibi `EXTRACTED` olmuyor (`TRL`, %18, %8); kabul fixture'ları türetilmiştir ve GİB şematronundan geçer.
- En büyük Invoice örneği 294.635 B, en derini 13 seviye (zarf 17, HR-XML 22); hiçbir örnekte `DOCTYPE`/`ENTITY` yok (keşif, "GİB örnek ölçümleri").
- Kapsam içi örneklerde 2'den fazla ondalıklı birim fiyat ya da 3'ten fazla ondalıklı miktar 0; bütün örneklerde 50 satırın 1'i (K15.3).
- M3 toleransı izin listesinden geçebilecek 9 örneğin 9'unu kabul ediyor (K15.5); ADR-0008 §3'teki risk gerçekleşmedi.
- GİB şematronu Node içinde birebir koşturulabiliyor, ama yalnız ISO Schematron iskeletiyle (N9; SchXslt ve node-schematron elendi).

ADR-0001..0008 bu belgede (ADR-0009 Dilim 17'ye ayrılmıştır, N6) açıkça değiştirilenler dışında aynen geçerlidir. Değiştirilen yerler: ADR-0008 §3 (fazla hassasiyet seçimi, §9) ve ADR-0008 §4 (XSLT yasağının kapsamı, §1).

## Karar

1. **GİB şematronu yalnız test kâhinidir.**
   - Motor SaxonJS 2.7.0 (`saxon-js`, `xslt3`; tam sürüm) ve ISO Schematron iskeletidir (GitHub `Schematron/schematron`, commit `77dcd36c53d12ed786c144ece3b2af7694abdc56`, MIT). İskelet ve GİB şematronu `tests/oracle/` altında bayt bayt durur; `SHA256SUMS` her test koşusunda doğrulanır.
   - Motor yalnız `devDependencies`'tedir. `dependencies`'e, imaja (`npm ci --omit=dev`) ve `src/`'ye girmez. `scripts/check-boundaries.mjs` bunu kanıtlar: `src/` altında motor adı geçemez, motor paketleri çalışma zamanı bağımlılık alanlarında bulunamaz (`tests/check-boundaries-oracle.test.ts`).
   - ADR-0008 §4'ün "gömülü XSLT çalıştırılmaz" kuralı faturanın taşıdığı güvenilmeyen XSLT içindir ve aynen geçerlidir. Kâhin yalnız repoya bayt bayt alınmış GİB şematronunu, yalnız commit'lenmiş fixture'lar üzerinde koşar. `reject/` altındaki 413/415 girdileri kâhine verilmez: kâhinin ayrıştırıcısı varlık saldırısına karşı sertleştirilmemiştir.
   - SaxonJS lisansı Saxonica'nın özel lisansıdır (Version 1.0, June 2020): ücretsiz, açık kaynak değil, tersine mühendislik yasak. Ürün sahibi bunu kabul etti (N9).
   - İskeletin XPath denetimi karakter başına özyineler; derleme `worker_threads` içinde `stackSizeMb: 64` ile koşar. GİB ve iskelet dosyaları değiştirilmez.
   - AC15.12'nin kapsamı: kökteki türetilmiş fixture'lar, `gib/` bayt kopyaları ve `synthetic.ts` varyantları. Bilerek geçmeyen her fixture `oracle-expected.ts`'te sebebi ve harfi harfine `svrl:text` kümesiyle durur; listede olmayan fixture geçmek zorundadır.
   - Süre bütçesi: kâhin `npm run check`'e en çok 10 sn ekler. Yerel taze derleme 9.253 ms. CI'da aşılırsa derlenmiş SEF, girdi özetiyle birlikte `tests/oracle/`'a commit'lenir; test önce özeti doğrular, sonra yalnız doğrulamayı koşar.

2. **Tür tespiti** `src/domain/file-signature.ts`'tedir (saf). İstemcinin Content-Type'ı ve dosya uzantısı okunmaz (bugünkü kural).
   - Sıra: önce ikili imzalar (PDF, PNG, JPEG), sonra XML adayı.
   - XML adayı: isteğe bağlı UTF-8 BOM'dan sonra, ilk 1 KiB içinde yalnız XML boşluğu gelir ve ilk anlamlı bayt `<` olur. Aday `application/xml` olarak işaretlenir; gerisi 415. ZIP (`PK\x03\x04`, kapsam dışı, ADR-0008 §3) bu kuralla aday olamaz → 415.
   - Kesin karar ayrıştırıcınındır (§5): kök elemanın yerel adı `Invoice` ve ad alanı `urn:oasis:names:specification:ubl:schema:xsd:Invoice-2` değilse 415. Zarf (`StandardBusinessDocument`), uygulama yanıtı, irsaliye ve ad alanı uyuşmayan `Invoice` bu yolla 415 olur (AC15.9).

3. **Kodlama: yalnız UTF-8.**
   - UTF-8 BOM (`EF BB BF`) kabul edilir ve atlanır. UTF-16/UTF-32 BOM'u ilk anlamlı baytı `<` yapmaz → 415.
   - XML bildirimindeki `encoding` ya yoktur ya da büyük/küçük harf duyarsız `UTF-8`'dir; başka her değer (ör. `ISO-8859-9`) 415.
   - Bayt dizisi ayrıştırmadan önce hatalı baytta duran bir UTF-8 çözücüyle (`TextDecoder("utf-8", { fatal: true })`) çözülür; geçersiz UTF-8 → 415.

4. **Boyut ve derinlik.**
   - XML için tür sınırı 5 MiB'dir (`MAX_BYTES_BY_MIME`); aşım ayrıştırmadan önce 413 olur. Gerekçe: en büyük örnek 294.635 B, payı 17 kat.
   - Eleman derinliği en çok 32'dir (kök = 1); 33. seviye açıldığı anda ayrıştırma durur → 415. Gerekçe: en derin Invoice 13, zarf 17, HR-XML 22.
   - Genişlik de sınırlıdır, çünkü derinlik sınırı tek başına yetmez. 5 MiB'lık düz `<a/>` dizisi (~1,3 milyon eleman) sınırsız ayrıştırıcıda heap'i +221 MB, tek elemanda 5 MiB nitelik +156 MB büyütür (ölçüm, sınır öncesi).
     - Belge başına en çok 50.000 eleman; aşıldığı anda ayrıştırma durur → 415 (`TOO_MANY_NODES`). Gerekçe: GİB paketindeki 76 XML'de en büyük Invoice 291 elemandır (172 kat pay). Satır başına en çok 48 eleman ölçüldü; 500 satırlık (çıkarım şeması sınırı) en yoğun belge ~24.300 eleman eder.
     - Eleman başına en çok 256 nitelik (ad alanı bildirimleri dahil) → 415 (`TOO_MANY_ATTRS`). Gerekçe: en çok 12 nitelik ölçüldü (21 kat pay).
     - İkisi de eleman nesnesi kurulmadan önce, `opentagstart` ve `attribute` olaylarında sayılır. Sınırla heap artışı +12 MB ve +0,1 MB'tır.
   - Satır sayısı ortak çıkarım şemasının sınırıdır (500); aşan belge `PARSE_FAILED` olur.

5. **Ayrıştırıcı ve 415 / `PARSE_FAILED` çizgisi.**
   - Ayrıştırıcı `saxes` 6.0.0'dır (ISC, tam sürüm, tek bağımlılık `xmlchars`); çalışma zamanı bağımlılığıdır. Saf JS'tir, G/Ç içe aktarmaz, DTD işlemez. Yedek aday `fast-xml-parser` (DOCTYPE işleme geçmişinde CVE'ler) seçilmedi. Ayrıştırma istek içinde, bellekteki tampon üzerinde, eşzamanlı yapılır.
   - `doctype` olayında ayrıştırma durur → 415. `saxes` bu olayı bildirim tamamen okunduktan sonra, kapanış `>`'unda yayar (`saxes.js:813-821`). İç alt küme ham metin olarak okunur ama işlenmez (`:845-861`); hiçbir varlık tanımlanmaz ya da genişlemez; 5 MiB sınırı geçerlidir. Bu, dış varlığı (`SYSTEM`), dış parametre varlığını ve varlık genişletmeyi (billion laughs) tek kuralla kapatır.
   - Yalnız XML'in 5 önceden tanımlı varlığı ve karakter referansları kabul edilir; başka her `&ad;` → 415.
   - İşleme talimatları (`<?xml-stylesheet?>` dahil) yok sayılır ve hiçbir yerde izlenmez. `cbc:EmbeddedDocumentBinaryObject` içeriği saklanmaz ve çözülmez (gömülü XSLT bu elemandadır).
   - **415** (satır yok, depo yazımı yok, LLM yok): iyi biçimli değil, `DOCTYPE`, tanımsız varlık, kodlama (§3), derinlik, eleman ve nitelik sayısı (§4), kök/ad alanı (§2).
   - **201 + `QUARANTINED (PARSE_FAILED)`**: dosya kabul edilebilir bir UBL Invoice'tur ama eşlenemez: zorunlu alan yok (`ProfileID`/`InvoiceTypeCode` dahil; profil ve tip kolonları NULL kalır), sayı okunamıyor, §6 taraf kuralı, §11 metin sınırı. 500 dönmez.

6. **Taraf kimliği ve `supplier_name`.**
   - Kimlik yalnız `cac:Party/cac:PartyIdentification/cbc:ID[@schemeID ∈ {VKN, TCKN}]`'den okunur; değer trim'lenir. `MERSISNO`, `TICARETSICILNO` ve diğer şemalar yok sayılır.
   - **Alıcı** (`AccountingCustomerParty`): tam olarak bir aday olmalı ve `COMPANY_TAX_ID`'ye eşit olmalıdır. Aday yok, birden çok aday ya da farklı değer → `UNSUPPORTED_CONTENT` (`RECIPIENT_MISMATCH`). `COMPANY_TAX_ID` tanımlı değilse → `RECIPIENT_UNCONFIGURED` (yalnız dev/test; production'da değişken zorunludur, ADR-0007 §3 listesine eklenir, AC15.10).
   - **Tedarikçi** (`AccountingSupplierParty`): aday yok ya da birden çok aday → `PARSE_FAILED`. Ortak şemanın `taxId` kuralı (10 ya da 11 hane) aynen uygulanır; uymayan değer → `PARSE_FAILED` (ör. `ISTISNA-1`, 9 haneli `870612534`).
   - `supplier_name`: `cac:PartyName/cbc:Name`; yoksa `cac:Person/cbc:FirstName` + `" "` + `cbc:FamilyName`; o da yoksa NULL. Sınırı §11'dedir.

7. **Tutar eşlemesi ve iskonto kaynağı.** Çıktı LLM yoluyla aynı Zod çıkarım şemasıdır; ardından aynı domain kapısı (`validateExtraction`, M2/M3/M7/M8) çalışır.
   - Başlık: net = `LegalMonetaryTotal/TaxExclusiveAmount` (bütçe esası, M4); KDV = başlık `TaxTotal` altındaki `0015` alt toplamlarının `TaxAmount` toplamı; brüt = `TaxInclusiveAmount`; tevkifat = başlıktaki tek `WithholdingTaxTotal/TaxAmount`. `TaxTotal/TaxAmount` okunmaz: tevkifatlı belgede KDV eksi tevkifattır (`TEVKIFAT.xml:112` = 360, `:115` = 3600).
   - Fatura no = `cbc:ID`, tarih = `cbc:IssueDate`, para birimi = `cbc:DocumentCurrencyCode`.
   - Satır: miktar = `InvoicedQuantity`, birim fiyat = `Price/PriceAmount`, satır iskontosu = satırdaki `ChargeIndicator=false` `AllowanceCharge/Amount` toplamı, KDV oranı = satırın `0015` `Percent`'i; satırda yoksa belgedeki tek oran; belgede birden çok oran varsa `LINE_TAX_AMBIGUOUS`.
   - **Belge iskontosu** yalnız belge düzeyindeki `cac:AllowanceCharge[ChargeIndicator=false]` elemanlarının `Amount` toplamıdır ve `document_discount_minor`'a yazılır (AC10.2 dağıtımı, M7). `AllowanceTotalAmount` okunmaz: `TicariFaturaOrnegi` onu satır iskontolarının tekrarı olarak taşır (K15.4). C1 simülasyonu (`belge-iskonto`) bu eşlemeyle `netSum` 0, `vatSum` 1 (tolerans 3), `headerGross` 0 farkla geçer.
   - Ondalık metin `src/domain/decimal-text.ts` ile float kullanılmadan ölçekli tam sayıya çevrilir. Kabul edilen biçim: XML boşluğu trim'lendikten sonra `rakamlar[.rakamlar]`. İşaret, üs, binlik ayırıcı ve boş metin → `PARSE_FAILED`.

8. **Vergi türü ve tevkifat izin listeleri** (ADR-0008 §5'in somut hali).
   - Başlıkta ve satırlarda `TaxTotal` altındaki her `TaxTypeCode` `0015` olmalıdır; gerisi `TAX_TYPE` (stopaj `0003`/`0011`, ÖTV `0071` dahil).
   - `WithholdingTaxTotal` altındaki her (`TaxTypeCode`, `Percent`) çifti, şematron `UBL-TR_Codelist.xml:17` `WithholdingTaxTypeWithPercent` listesinde olmalı ve `Percent / 10` `SUPPORTED_WITHHOLDING_TENTHS` kümesinde bulunmalıdır; gerisi `TAX_TYPE`. Liste 2026-08-21 şematronunun kopyasıdır; GİB yeni kod eklerse kod karantinaya düşer, liste ayrı bir commit'le güncellenir.
   - Tevkifat oranı: satırda `WithholdingTaxTotal` varsa satırın tek kodundan; yoksa başlıktaki tek koddan. Başlıkta birden çok kod varsa ve satır düzeyi yoksa `WITHHOLDING_AMBIGUOUS`. Satır kodu başlık kodlarından biri değilse `WITHHOLDING_INCONSISTENT`. Tutar farkını M3/M8 `withheldSum` yakalar.
   - Para birimi: `DocumentCurrencyCode` ve belgedeki her `@currencyID` `TRY` olmalıdır; gerisi `CURRENCY`.
   - KDV oranı: `Percent` ondalık metni tam sayıya eşit olmalı (`18.0` → 18) ve `SUPPORTED_VAT_RATES` `{0, 1, 10, 20}` içinde bulunmalıdır; gerisi `VAT_RATE`.

9. **Fazla hassasiyet: kural (ii).** Birim fiyatı 2'den ya da miktarı 3'ten fazla ondalık taşıyan satır belgeyi `UNSUPPORTED_CONTENT` (`PRECISION_UNSUPPORTED`) yapar. Eşlenen her para tutarı için de 2 ondalık sınırı geçerlidir: satır ya da belge düzeyinde 2'den fazla ondalık taşıyan para tutarı da belgeyi `UNSUPPORTED_CONTENT` (`PRECISION_UNSUPPORTED`) yapar (ör. `LineExtensionAmount` `136.505`, fixture `hassasiyet-tutar`).
   - Ondalık sayısı sondaki sıfırlar atıldıktan sonra sayılır: `45.5000` 2 ondalıktır ve kabul edilir; `45.5012` reddedilir. Değer hiçbir zaman yuvarlanmaz. Bu yorumu ürün sahibi kabul etti (2026-12-10).
   - Gerekçe: kural (i) satır tutarını esas alıp birim fiyatı yalnız gösterim için saklardı. M2 satırı miktar × birim fiyattan yeniden hesapladığı için ikinci bir hesap yolu açardı. Ölçümde kapsam içi örneklerde 0 satır etkileniyor (K15.3).
   - Sınır: gerçek fatura ölçülmedi (G15.2). 3–4 ondalıklı birim fiyat taşıyabilen akaryakıt/enerji faturaları gerçek veride görülürse kural yeni bir ADR ile yeniden değerlendirilir.

10. **Ek bedel.** Belge ya da satır düzeyinde tutarı sıfırdan büyük `ChargeIndicator=true` → `UNSUPPORTED_CONTENT` (`CHARGE`). Sıfır tutarlı ek bedel yok sayılır; sayısı çıkarım audit olayının `after` alanına yazılır (AC15.7). `ChargeIndicator` `true`/`false` dışında bir değer taşırsa → `PARSE_FAILED`. Şematronda `ChargeIndicator` kuralı yoktur ve örneklerde `true` hiç görülmez (K15.4); ek bedel fixture'ları sentetiktir.

11. **Karantina alt sebepleri ve güvenilmeyen metin sınırı.**
   - Sonuç önceliği: 415 → `PARSE_FAILED` → `UNSUPPORTED_CONTENT` → domain aritmetiği (`ARITHMETIC_MISMATCH`) → mükerrer kapısı. Önceki basamakta duran belge sonrakine geçmez.
   - `UNSUPPORTED_CONTENT` sebepleri ilkinde durmadan toplanır ve audit'te `after.causes[]` içinde bu sabit sırayla yazılır: `TYPE`, `PROFILE`, `CURRENCY`, `TAX_TYPE`, `VAT_RATE`, `WITHHOLDING_AMBIGUOUS`, `WITHHOLDING_INCONSISTENT`, `CHARGE`, `PRECISION_UNSUPPORTED`, `LINE_TAX_AMBIGUOUS`, `RECIPIENT_MISMATCH`, `RECIPIENT_UNCONFIGURED`. Her sebep ham değeri de taşır (ör. `TYPE: IADE`). Tanınmayan bir kod hiçbir zaman izinli bir kod gibi işlenmez (AC15.3).
   - XML'den DB'ye, `audit_events`'e ya da arayüze giden her ham değer sınırlıdır (E1). Kodlar (`ProfileID`, `InvoiceTypeCode`, her `TaxTypeCode`, `DocumentCurrencyCode` ve `@currencyID`) trim'lendikten sonra en çok 64 karakter ve yalnız `[A-Z0-9_]` olur. `supplier_name` en çok 256 Unicode kod noktasıdır.
   - Sınırı aşan değer → `PARSE_FAILED`. Audit'e değerin yalnız ilk 64 karakteri ve uzunluğu yazılır. Sınır izin listesinden önce uygulanır: 64 karakterlik bilinmeyen kod `TYPE`, 65 karakterlik kod `PARSE_FAILED` olur.

12. **Şema kısıtları ve `DROP DEFAULT`** (ADR-0003 Expand → Backfill → Contract).
   - Kolonlar: `documents.source` (`'LLM' | 'EINVOICE_XML'`), `supplier_name`, `einvoice_profile`, `einvoice_type`. `file_mime` CHECK'i `application/xml`'i kapsar (`UPLOAD_MIMES`'tan üretilir).
   - Kısıt (1), her satırda: `file_mime = 'application/xml'` ⇔ `source = 'EINVOICE_XML'`. NULL-güvenli iki CHECK olarak yazılır: `source <> 'EINVOICE_XML' OR file_mime = 'application/xml'` ve `file_mime IS DISTINCT FROM 'application/xml' OR source = 'EINVOICE_XML'`.
   - Kısıt (2): `einvoice_profile`/`einvoice_type`, `source = 'EINVOICE_XML'` ve durum ∈ {`EXTRACTED`, `RESERVED`, `EXPIRED`, `POSTED`, `REJECTED`, `REVERSED`} iken NOT NULL'dur; `QUARANTINED`, `DISCARDED` ve `UPLOADED` NULL taşıyabilir (ADR-0003 §4 deseni).
   - §11'in uzunluk sınırları DB'de de `char_length` CHECK'iyle tekrarlanır.
   - Migration'lar: `0018` expand (`source DEFAULT 'LLM'`, üç nullable kolon, `file_mime` CHECK'i), `0019` backfill, `0020` contract (`source SET NOT NULL`, `DROP DEFAULT`, kısıt (1) ve (2)).
   - **`DROP DEFAULT`:** contract'tan sonra her yazma yolu kaynağı açıkça yazar. `source`'u unutan bir XML yolu sessizce `'LLM'` etiketi alamaz; NOT NULL ihlali testte patlar. Tek sürüm dağıtımı olduğu için expand ile contract arasında eski kodun yazacağı pencere yoktur. `documents`'a satır ekleyen her yer keşif E2'de sayıldı.

13. **Ham XML sunumu ve önizleme yasağı.**
   - Belge dosyasını veren tek uç `GET /documents/:id/file`'dır; iki kimlikle çalışır: oturum ve `?approval=` token'ı. XML her ikisinde de şu başlıklarla döner: `Content-Type: application/octet-stream`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'`.
   - İstemci XML için `iframe`, `object` ya da `img` açmaz; yalnız indirme bağlantısı verir. Bu Masa'yı ve onaycı ekranını kapsar (E5).
   - XSLT ne sunucuda ne tarayıcıda çalışır (ADR-0008 §4). Ayrıştırılmış alanlardan önizleme Dilim 16'dadır (AC16.3).
   - XML kaynağında elle alan düzeltmesi kapalıdır. Karantinadaki XML belgesinde yalnız `department_id` Q1 kuralıyla değişir; `PARSE_FAILED` ve `UNSUPPORTED_CONTENT` için tek çıkış `DISCARD`'dır (ADR-0008 §3, AC15.11).

14. **Durum satırları.** Bu ADR `Accepted` olduğunda yalnız şu satırlar eklenir; karar ve gerekçe metinleri değişmez (ADR-0008 §2):
   - ADR-0008 → `Durum: Kısmen değiştirildi (ADR-0010 §1, §9)`.
   - ADR-0007 → `Durum: Kısmen değiştirildi (ADR-0008 §3)` (AC15.10: `COMPANY_TAX_ID` production zorunlu listesine girer).

## Doğrulama

- §1: `tests/einvoice-oracle.test.ts` (K1 derleme ve SHA256SUMS, K2 üç bozma, AC15.12 fixture taraması), `tests/check-boundaries-oracle.test.ts`.
- §2–§5: `tests/einvoice-safe-parse.test.ts` ve yükleme testi; `reject/` fixture'ları ve `byteFixtures()`; LLM çağrı sayısı 0.
- §6–§11: `tests/domain-einvoice-gate.test.ts` (E4: 20 `InvoiceTypeCode` ve her `ProfileID` tablo testi), `tests/einvoice-routing.test.ts`, `tests/einvoice-upload.test.ts`; fixture haritası `tests/fixtures/einvoice/SOURCE.md`.
- §12: `tests/schema-evolution-source.test.ts` (contract sonrası `source`'suz INSERT reddedilir; profil ve tipi NULL `QUARANTINED` XML satırı kabul edilir).
- §13: `tests/document-file.test.ts` (iki yolda dört başlık), `e2e/einvoice-upload.spec.ts` (önizlemede `iframe`/`object`/`img` sayısı 0).

## Reddedilen alternatifler

- **SchXslt 1.10.1:** soyut kuralın aynı desende olmasını şart koşar. GİB soyut kuralları Common'da tanımlayıp Main'den çağırır (`UBL-TR_Common_Schematron.xml:4-8`, `UBL-TR_Main_Schematron.xml:38`); derleme `XTMM9000` ile durur.
- **node-schematron 2.1.0:** kasten bozulmuş kopyada 0 bulgu verdi; kuralları uygulamıyor.
- **Kuralları elle seçip JS'e çevirmek:** E3 bunu yasaklar; fixture'lar gerçek kurallardan sessizce sapabilirdi.
- **`fast-xml-parser`:** DOCTYPE işleme geçmişinde CVE'ler; `saxes` DTD'yi hiç işlemez.
- **Fazla hassasiyette kural (i):** bkz. §9 gerekçe.
- **`source DEFAULT 'LLM'`'i contract'ta tutmak:** kaynağı unutan yazma yolunu sessizce LLM olarak etiketlerdi.
- **Belge iskontosunu `AllowanceTotalAmount`'tan okumak:** satır iskontosunu iki kez düşerdi (K15.4).
- **DOCTYPE'ı kabul edip varlıkları kapatmak:** ayrıştırıcı ayarına güvenir; DOCTYPE bildiriminde durmak hiçbir varlığın tanımlanmamasını ve genişlememesini garanti eder ve hiçbir GİB örneği DOCTYPE taşımaz.
