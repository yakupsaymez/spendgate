# ADR 0016 — e-Fatura İmza Doğrulaması (Mali Mühür)

- Durum: Accepted
- Tarih: 2026-12-19
- Kabul: 2026-12-21, ürün sahibi (`docs/discovery/slice-23.md`: plan rev. 2, kontrol noktaları #1–#3, "DUR #3 düzeltmeleri uygulaması", "Canlı kontrol sonucu (2026-12-21)"). Üretim `/healthz` `"signature":"production"` kanıtı merge sonrasıdır.

## Bağlam

Dilim 15'ten beri `source = EINVOICE_XML` belgeler yapay zekâ çağrılmadan eşlenir, ama gömülü XML imzası hiç okunmaz: imzadan sonra tek baytı değişmiş bir fatura da, imzasız bir dosya da normal akışa girer. Dilim 23 (AC23.1–AC23.9) imzanın kriptografik geçerliliğini ve imzalayan sertifikanın repoda sabitlenmiş KamuSM köklerine zincirlenmesini şart koşar. İptal denetimi (CRL/OCSP) kapsam dışıdır (ROADMAP "Kesin hayır").

Birincil kaynaklar ve ölçümler `docs/discovery/slice-23.md`'dedir: GİB profili XAdES-BES, Enveloped, C14N 1.0 `#WithComments`, `rsa-sha256`; KeyInfo yalnız yaprağı taşır; `xades:SigningTime` iskelette zorunludur. GİB'in fatura örneklerinin imzası imzadan sonra düzenlenmiş içerik yüzünden tutmaz; `KULLANICI_*` örnekleri gerçek bir mali mühürle tam geçerlidir.

ADR-0001..0015 bu belgede açıkça değiştirilenler dışında aynen geçerlidir. ADR-0002 §7'deki karantina önceliği (§4) ve ADR-0010'daki XML akışı (§5) genişler; `/healthz` sözleşmesi (ADR-0007 §5, ADR-0015 §6) yalnız sabit değerli bir alanla genişler (§9).

## Karar

1. **Doğrulama zamanı imza anıdır (`xades:SigningTime`).**
   - SigningTime imzalı özelliktir (SignedProperties referansıyla kapsanır). Yoksa ya da okunamıyorsa **INVALID**. Okunabilir olan `xsd:dateTime`'dır; ofset (`Z` ya da `±hh:mm`, en çok ±14:00) yazılmışsa ona göre okunur. Ofsetsiz zaman Europe/Istanbul yerel saati olarak yorumlanır: ofset o tarihteki tz verisinden alınır (2016-09-07 öncesi +02:00/+03:00 yaz saati dahil). Sonuç bu durumu taşır ve audit `after.signature.causes`'a `SIGNING_TIME_NO_OFFSET` yazılır. Gerekçe: karantinadaki XML'in tek çıkışı DISCARD'dır; meşru bir faturayı yalnız bu biçim yüzünden kalıcı reddetmek birkaç saatlik belirsizlikten daha pahalıdır, ve aşağıdaki gün aralığı ile 5 dakikalık pay bu belirsizliği emer (GİB örneklerinin tamamı ofset taşır). Saniyenin milisaniyeden küçük kesirleri (.NET'in 7 hanesi) kırpılır; ayrıştırma `Date(string)`'e dayanmaz.
   - SigningTime alım anından en çok 5 dakika ileride olabilir; daha ilerisi INVALID.
   - Europe/Istanbul takvim gününe göre `IssueDate − 1 gün ≤ SigningTime ≤ IssueDate + 7 gün`; aksi INVALID (`SIGNING_TIME_RANGE`). Gerekçe: VUK 231/5 faturayı teslimden en geç 7 gün içinde düzenletir ve imza düzenlemede atılır; −1 gün saat dilimi ve gece yarısı payıdır. GİB örneklerinde fark 0 gündür. Sonuç: SigningTime yalnız imzalayanın beyanıdır, ama geriye tarihlenmiş bir imza eski bir fatura tarihi de ister ve o tarih zarf ve dönem kapısına takılır.
   - Zincirin her halkası SigningTime anında geçerli olmalıdır. Bugün süresi dolmuş kök ve alt kökler listede kalır (Mali Mühür ESHS S2 2026-12-07'de doldu; o tarihten önce atılmış imzalar geçerli kalır).
   - Zaman doğrulayıcıya parametre olarak gelir (alım anı ve SigningTime); doğrulayıcı saat okumaz.
   - **Sınır:** zaman damgası (XAdES-T) ve iptal denetimi yoktur; çalınmış bir anahtarla geriye tarihlenmiş imza, fatura tarihi de geriye çekildiyse yakalanmaz.
2. **Yol doğrulaması imza döngüsünden fazlasıdır.**
   - Yol: KeyInfo yaprağı → sabitlenmiş listedeki alt kökler → sabitlenmiş kök. KeyInfo'daki ek sertifikalar yol kurmak için kullanılmaz; ara halkalar yalnız listeden gelir.
   - Her halkada issuer DN, üstteki halkanın subject DN'ine eşittir (`X509Certificate.checkIssued`) ve imza üstteki anahtarla doğrulanır (`verify`).
   - Ara halkalarda basicConstraints `CA:TRUE` ve varsa pathLen sınırı uyulur; yaprakta `CA:FALSE` (ya da basicConstraints yok); yaprak keyUsage `digitalSignature` ya da `nonRepudiation` taşır.
   - Herhangi bir yol hatası **UNTRUSTED**'dır: imza kriptografik olarak sağlamdır, ama güven yolu kurulamamıştır. INVALID yalnız belge ve imza bütünlüğü ile imza yapısı içindir. Örnek: CA bayrağı olmayan "ara" sertifikayla kurulan zincir UNTRUSTED'dır.
3. **Algoritmalar.**
   - İmza: `rsa-sha256/384/512` ve `ecdsa-sha256/384/512` (yeni kuşak kökler P-384'tür). Özet: `sha256/384/512`. Kanonikleştirme: C14N 1.0 (± `WithComments`) ve exc-c14n (± `WithComments`).
   - SHA-1 ile imza ya da özet **INVALID** (`WEAK_ALGORITHM`). Ek-3 SHA256'yı "önerir"; GİB örneklerinin tamamı SHA-256'dır. Gerçek bir SHA-1 faturası gelirse ayrı issue açılır.
   - Kütüphane `xml-crypto` 6.4.0 + `@xmldom/xmldom` 0.8.15 (sabit sürüm). ECDSA kütüphanede yoktur; Node `crypto.verify` (`dsaEncoding: "ieee-p1363"`) ile kaydedilen bir algoritmadır.
4. **Durumlar ve karantina.**
   - `signature_status`: `NOT_CHECKED | VALID | INVALID | UNTRUSTED | MISSING`.
   - INVALID, UNTRUSTED ve MISSING → `QUARANTINED (SIGNATURE_INVALID)`. Elle düzeltme yoktur (Q1); tek çıkış DISCARD'dır.
   - Öncelik (ADR-0002 §7 genişler): `PARSE_FAILED > SIGNATURE_INVALID > UNSUPPORTED_CONTENT > ARITHMETIC_MISMATCH > DUPLICATE_CONFLICT`.
   - Hesaplanan `signature_status` her XML satırına yazılır, PARSE_FAILED dahil; öncelik yalnız karantina sebebini belirler. 415 ile reddedilen dosya satır üretmez.
   - Her XML satırının audit'i `after.signature = { status, trust (yalnız VALID), causes }` taşır; `causes` ayrıntı kodudur (MISSING ve sorunsuz VALID'de boş). `after.causes` UNSUPPORTED sebeplerine (ADR-0010 §11, `{cause, value}`) ayrılmış kalır; iki liste karışmaz. Aralık dışı SigningTime UNTRUSTED'ın da önüne geçer (INVALID `SIGNING_TIME_RANGE`; imzalayan kolonları kalır, güven düşer); okunamayan IssueDate aralığı atlar, çünkü o satır PARSE_FAILED olur. Arayüz notları sebebe göre ayrışır: INVALID için kurcalama (özet ya da imza değeri tutmuyor), zayıf algoritma (SHA-1; "içerik değişmiş" demez) ve imza yapısı (profil, sarmalama, ayrıştırıcı uyarısı, SigningTime); UNTRUSTED ve MISSING için birer not. Her not "iptal durumu denetlenmedi" der (AC23.6).
5. **Sarmalama ve ayrıştırıcı farkı (AC23.5).**
   - Aynı baytlar önce Dilim 15'in güvenli ayrıştırıcısından (`safeParseXml`) geçer: boyut, derinlik, eleman, öznitelik, kodlama ve DOCTYPE sınırları kütüphaneden önce uygulanır. Ayrıştırıcı reddederse doğrulayıcı hiç çalışmaz.
   - Doğrulayıcının ayrıştırıcısı (xmldom) `errorHandler` ile koşar: her uyarı ve hata INVALID'dir. İkinci ayrıştırıcının sessizce "onardığı" girdi kabul edilmez.
   - Belgede tam bir `ds:Signature` bulunur ve yeri sabittir: `Invoice/UBLExtensions/UBLExtension/ExtensionContent/Signature`.
   - SignedInfo tam iki referans taşır: `URI=""` (yalnız `enveloped-signature`, isteğe bağlı olarak ardından tek bir C14N transformu) ve `Type=…#SignedProperties` olan `#Id` (Id belgede tektir ve aynı imzanın `QualifyingProperties/SignedProperties` elemanıdır).
   - Doğrulamadan sonra `getSignedReferences()`'ın belge referansı yeniden ayrıştırılır; kökü UBL ad alanında `Invoice` olmalıdır. Uygulama yalnız güvenli ayrıştırıcının ağacını okur; ikisi aynı baytlardan ve aynı köke bağlıdır.
   - `SigningCertificate` CertDigest ve IssuerSerial KeyInfo yaprağıyla eşleşir. Doğrulamaya anahtar olarak yalnız bu yaprak verilir; kütüphanenin KeyInfo'dan anahtar çekmesi kapalıdır. CertDigest yaprağı bayt düzeyinde bağlar; IssuerSerial'den yalnız seri numarası karşılaştırılır, çünkü düzenleyen adı farklı DN yazımlarıyla gelir (GİB: `CN=…, C=TR`). Yaprak, imza yöntemiyle aynı anahtar türünü taşımalıdır (RSA ↔ `rsa-*`, EC ↔ `ecdsa-*`).
   - Yaprakta keyUsage uzantısı hiç yoksa yol UNTRUSTED'dır (§2'nin keyUsage şartı karşılanmaz). Node `X509Certificate` keyUsage bitlerini ve pathLen'i vermez; ikisi DER'den okunur (`signature/asn1.ts`).
6. **Katman.** Kriptografi yalnız `src/server/einvoice/signature/` altındadır. `src/domain/einvoice-signature.ts` saftır: doğrulayıcı sonucu ve eşleme sonucundan sebebi, SigningTime–IssueDate aralığını ve arayüz notu grubunu türetir. `node:crypto` domain'e girmez (#57: sınır betiği bunu henüz yakalamaz).
7. **Şema (expand-only).**
   - `0028`: `quarantine_reason` enum'una `SIGNATURE_INVALID` (ayrı migration; `ADD VALUE` aynı işlemde kullanılamaz).
   - `0029`: `signature_status` enum `NOT NULL DEFAULT 'NOT_CHECKED'`; `signer_name` (sertifika konusunun CN'i, `serialNumber` özniteliği çıkarılmış), `signer_id` (konu `serialNumber`: VKN ya da TCKN), `signer_cert_serial` (sertifika seri numarası), `signature_trust` (`PRODUCTION | TEST`).
   - CHECK: `source <> 'EINVOICE_XML'` ⇒ `NOT_CHECKED` (AC23.9 ve bu ADR); `SIGNATURE_INVALID` ⇒ status ∈ {INVALID, UNTRUSTED, MISSING}; MISSING ve NOT_CHECKED ⇒ imzalayan kolonları ve `signature_trust` null; `signature_trust` yalnız VALID satırda doludur ve VALID satırda zorunludur (`PRODUCTION | TEST`): güven sınıfı yalnız kurulmuş bir yol için anlamlıdır, INVALID ve UNTRUSTED satırın imzalayan kolonları dolu olabilir ama güveni yoktur.
   - Dilim 23'ten önce alınmış XML satırları `NOT_CHECKED` kalır ve davranışları değişmez (AC23.9).
8. **İmzalayan kişisel veridir.**
   - NES ile imzalayan gerçek kişide konu `serialNumber` 11 haneli TCKN'dir. `signer_id` PRODUCT R1'e girer: 11 haneyse Masa'da, onaycı ekranında ve e-Fatura önizlemesinde `maskTaxId` ile maskelenir.
   - `signer_name`, `signer_id` ve `signer_cert_serial` loglara yazılmaz (R2) ve `docs/DATA.md`'de listelenir (R3). `signer_cert_serial` NES'te tek bir kişiye bağlanabildiği için dolaylı kişisel veridir ve onaycı ekranında gösterilmez.
   - Sistem imzalayanı tedarikçi VKN'siyle eşitlemez (AC23.7): özel entegratör faturayı kendi mali mührüyle onaylayabilir (Özel Entegrasyon Kılavuzu v1.14 s.10).
9. **Test kökü.**
   - Gerçek bir köke zincirlenen imzayı üretemeyiz; smoke (AC16.7), `load:xml` (#110) ve E2E geçerli imzalı XML ister. Repoda sabit bir test CA'sı durur (`tests/fixtures/einvoice/signing/`; sertifika ve anahtar). İmaja ve `dist-server`'a girmez (`.dockerignore`, `src/`'den `tests/`'e import yasağı).
   - Ek güven yalnız `SIGNATURE_TEST_ROOT_FILE` ile gelir. Bu ad yalnız `docker-compose.smoke.yml` ve `docker-compose.livecheck.yml`'de sabittir; varsayılan compose geçirmez ve `.env`'den okunmaz (`livecheck-env.mjs` izin listesinde yoktur).
   - Dosyanın SHA-256'sı `src/server/einvoice/signature/test-root.sha256` ile eşleşmezse açılış reddedilir: ad başka bir köke çevrilemez.
   - Test köküne zincirlenen belge `signature_trust = TEST` taşır: audit'te, imzalayan kartında ve onaycı ekranında "TEST KÖKÜ" görünür. `/healthz` `signature: "production" | "test-root"` alanını, açılış logu `signature: test root enabled` satırını (aksi halde `signature: production roots`) taşır. Kökler imajda `/app/src/server/einvoice/signature/` altındadır (Dockerfile runtime aşaması); süreç bunları çalışma dizinine göre okur.
   - İzleme koşulu `signature_test_root` yalnız test kökü etkin **ve** `ALERT_SUBJECT_TAG` yokken açılır (varsayılan yığın). Livecheck'te etiket sabit olduğu için açılmaz. Smoke etiket taşımaz (#124); orada koşul açılır ve uyarı yığının kendi Mailpit'ine gider, smoke bunu hata saymaz. Koşul açıkken nabız atılmaz (ADR-0015 §5).
   - secret-scan test anahtarını "test fixture" olarak tanır; imajda ya da hacimlerde bulursa düşer.
   - **Sınır:** compose override ya da `docker compose run -e` ile ad yine verilebilir (#126 deseni); bu durumda dosya yine sabitlenmiş test kökü olmak zorundadır, `/healthz` ve izleme uyarısı bunu gösterir. RUNBOOK'a yazılır.
10. **Kök listesi yalnız PR ile değişir (AC23.8).** Kökler `src/server/einvoice/signature/roots/` altındadır; özetleri `ROOTS.sha256`'dadır. `scripts/check-trust-roots.mjs` (`check` içinde) listede olmayan dosyayı, özeti tutmayan dosyayı ve bu klasörde bir repo test sertifikasını bulursa düşer. Test sertifikası, dosya baytlarıyla değil `src/server/einvoice/signature/test-certs.sha256`'daki iki özetle tanınır: sertifikanın DER özeti (her kodlama: PEM, DER, CRLF, başka ad) ve SubjectPublicKeyInfo özeti (aynı anahtarla yeniden düzenlenmiş sertifika). Liste `tests/fixtures/einvoice/signing/` altındaki her `.pem`'i (kökler, ara sertifikalar, yapraklar) taşır; `check` onu fixture'lardan yeniden hesaplar ve eksik, fazla ya da farklı satırda düşer. İmajda `tests/` olmadığından liste imaja kopyalanır. Uygulama açılışta aynı kuralları uygular ve tutmazsa açılmaz.
11. **Ağ yok (AC23.6).** Doğrulama ağ erişimi yapmaz: AIA, CRL ve OCSP adresleri okunmaz.

## Reddedilenler

- **Doğrulama zamanı = yükleme anı:** Mali Mühür ESHS S2 2026-12-07'de doldu; meşru eski faturalar reddedilirdi.
- **Doğrulama zamanı = yalnız `IssueDate`:** imzalı değildir (belge özetiyle kapsanır ama imza anını söylemez) ve imzalayan sertifikanın geçerliliğini tarihlemez. §1'de SigningTime'ın üst sınırı olarak kullanılır.
- **`xmldsigjs` + `xadesjs`:** doğrulanan düğümleri dışarı vermez (sarmalama denetimi kurulamaz), v3 yalnız ESM ve yeni, WebCrypto ve DOM kaydı ister.
- **Ayrı smoke imajı (test kökü gömülü):** smoke üretim imajını değil başka bir imajı sınardı (AC14.1).
- **Smoke'ta XML onay zincirinin kaldırılması:** AC16.7 ve #110 değişir, VALID yolu canlı kontrolde hiç kanıtlanmaz.

## Sonuçlar

- İmzasız ve imzası değişmiş XML artık karantinadadır; mevcut test, E2E, smoke ve `load:xml` fixture'ları çalışma anında test köküyle imzalanır.
- Gerçek KamuSM köküne zincirlenen VALID yalnız doğrulayıcı çekirdeği düzeyinde kanıtlıdır (`4_KULLANICI_ACMA.xml`); yükleme düzeyinde VALID yalnız test köküyle kanıtlıdır. Gerçek bir ECDSA örneği yoktur. İlk gerçek imzalı mükellef faturası canlı kontrolde denenir.
- Kök listesinin bakımı ürün sahibinindir: KamuSM yeni kök ya da alt kök yayımladığında dosya ve özet PR ile eklenir (RUNBOOK).
