# Dilim 23 — Keşif ve Ön Koşul Kanıtı

Dal: `slice/23-einvoice-signature`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; sonradan tamamlanacak kanıt `| KALAN: <adım>` ile yazılır.
Keşif 2026-12-19'da `main` (`910880c`) üzerinde, `0 diff` iken yapıldı. Plan rev. 2 ürün sahibince onaylandı (rev. 1'e dokuz düzeltme ve bir ek not; aşağıda "Ürün sahibi kararları").

## Ön koşullar

- **G23.1** KARŞILANDI: kaynaklar `~/spendgate-kaynak/imza-20261219/` altında (`KAYNAK.txt`; `shasum -a 256 -c SHA256SUMS` → 99/99, 2026-12-19). `gib/`: e-Fatura Uygulaması Entegrasyon Kılavuzu v1.10, Ek-3 Yazılım Standartları ve Nesne Yapısı v1.4, Özel Entegrasyon Kılavuzu v1.14 (PDF) ve e-FaturaPaketi. `kamusm-kok/`: 26 kök ve alt kök (`https://sertifikalar.kamusm.gov.tr`; SSL, EYP, şifreleme, ÖKC alınmadı). `kamusm-test/`: 12 test sertifikası; hiçbir zaman sabitlenmez. Ek kaynak `~/spendgate-kaynak/gib-20261209/` (UBL-TR 1.2.1 paketindeki örnekler imzasızdır; imzalı örnekler yalnız e-FaturaPaketi'ndedir). `~/Downloads` kullanılmadı.
- **G23.2 (isteğe bağlı)** satırı aşağıdadır; betik bu biçimi yakalamaz (#88, #104), yine de yanıtlanır.
- **G23.2** İSTEĞE BAĞLI YOK: gerçek imzalı mükellef faturası yok. Yükleme düzeyinde VALID yalnız repodaki test köküyle imzalanmış fixture'larla kanıtlanır; gerçek köke zincirlenen VALID yalnız doğrulayıcı çekirdeği düzeyinde kanıtlanır (aşağıda "Kanıt sınırı"). Sınır `docs/PRODUCT.md`'ye yazılır.
- **K23.1** KARŞILANDI: birincil kaynak Ek-3 v1.4 s.6–7 ve Entegrasyon Kılavuzu v1.10 s.17: asgari biçim XAdES-BES, teknik "Enveloped" (Enveloping ve Detached kabul edilmez); SHA256 "önerilir"; iskelette `xades:SigningTime`, `SigningCertificate` (CertDigest + IssuerSerial), `KeyInfo/X509Data/X509Certificate` zorunlu; KeyInfo yalnız yaprak sertifikayı taşır, zincir taşımaz. Kılavuz kanonikleştirme URI'si vermez; GİB örneklerinin tamamı C14N 1.0 `#WithComments`, `rsa-sha256`, `xmlenc#sha256` kullanır. Ref1 `URI=""` + tek transform `enveloped-signature`; Ref2 `Type="http://uri.etsi.org/01903#SignedProperties"`, `URI="#<Id>"` (Id sabit değildir: `SignedProperties`, `Prop_Id_TST2013…`). İmza konumu örneklerden: `Invoice/ext:UBLExtensions/ext:UBLExtension/ext:ExtensionContent/ds:Signature`. Merkez imzanın varlığını denetler, doğrulamaz (v1.10 s.19, s.21). Özel entegratör faturayı kendi mali mührüyle onaylayabilir (v1.14 s.10) → AC23.7.
- **K23.2** KARŞILANDI: sabitlenecek 26 dosya ve SHA-256 özetleri aşağıdaki "Kök listesi"ndedir. Zincirler (`openssl x509 -subject -issuer -dates`): KamuSM Kurumsal Kök S1 (RSA 4096, 2009–2030) → Mali Mühür ESHS S1 (2009–2019), S2 (2016–**2026-12-07**, doldu); Kurumsal Kök S2 (P-384, 2022–2042) → Mali Mühür ESHS S3 (P-384, 2023–2033); Kök S6 (2019–2029) → NES S6, Mobil S4; Kök S7 (P-384, **2025-09-24**–2035) → NES S7, Nitelikli Elektronik Mühür S1, Mobil S5; eski kuşaklar Kök v1–v5, NES v2–v5, Mobil Kök S1/S2, Mobil S2/S3. Süresi dolmuş kök ve alt kökler listede kalır (doğrulama zamanı imza anıdır, ADR-0016 §1).
- **K23.3** KARŞILANDI: `xml-crypto` 6.4.0 (2026-10-14, MIT, haftalık ~10M; CVE-2024-32962 ve CVE-2025-29774/29775 düzeltmelerinin üstünde) + `@xmldom/xmldom` 0.8.15 (2026-08 advisory'lerinin düzeltildiği sürüm), lockfile'da sabit. C14N 1.0 ± WithComments ve exc-c14n var; RSA-SHA1/256/512 var, **ECDSA yok** → Node `crypto.verify` (`dsaEncoding: "ieee-p1363"`) ile özel algoritma kaydı. `getSignedReferences()` doğrulanmış kanonik referansları verir (sarmalama denetimi için). Zincir için Node `X509Certificate` (`checkIssued`, `verify`, `ca`, `keyUsage`, tarih) ile pinli kök döngüsü. `xmldsigjs`/`xadesjs` 3.1.0 elendi: kapsanan düğümleri vermez, ESM-only, WebCrypto kaydı ister. Diğer adaylar npm'de yok. Scratchpad provası aşağıda ("Çekirdek provası").

`docs/ROADMAP.md` Dilim 23 bölümünde (`:305-329`) başka `G…`/`K…` kimliği yoktur.

## Çekirdek provası (scratchpad, repoya dokunmadan)

xml-crypto 6.4.0 + xmldom 0.8.15 scratchpad'e kuruldu; yalnız gömülü yaprak anahtarı verildi (`getCertFromKeyInfo: () => null`).

| GİB örneği | Belge özeti (`URI=""`) | SignedProperties | SignatureValue |
|---|---|---|---|
| `4_KULLANICI_ACMA`, `5_KULLANICI_SILME`, `8_…ACMA`, `9_…SILME` | doğru | doğru | doğru |
| `1_TEMEL_FATURA`, `2_/3_/7_TICARI_FATURA`, `6_…KDV_SIFIR`, `7_TEMEL_FATURA_IADE`, `3_UYGULAMA_YANITI_RED` | **tutmuyor** | doğru | doğru |
| `*_ZARF` | tutmuyor | doğru | tutmuyor (zarf içinde kapsayıcı C14N bağlamı değişir; zarf alımı kapsam dışı) |

- Bütün imzalı örneklerde aynı yaprak: `CN=e-Fatura Deneme A.Ş., serialNumber=9999999999`, issuer Mali Mühür ESHS S1, 2010-02-04 – 2015-02-03, RSA 2048, SHA-256 parmak izi `E2:90:90:1F:…:C7:C6`. `openssl verify -attime <2013-06-19>` Kurumsal Kök S1 + MMESHS S1 ile **OK**; bugüne göre "certificate has expired".
- `1_TEMEL_FATURA` için bağımsız `xmllint --c14n` (enveloped transform uygulanmış kopya) xml-crypto ile aynı özeti verdi (`5nzl9AyL…`); imzadaki `DigestValue` `mlTwy1zN…`. Eleştirmen aynı sonucu lxml ve 4 C14N varyantıyla bağımsız buldu (hiçbiri DigestValue'ya eşit değil). Sonuç: GİB fatura örnekleri imzalandıktan sonra düzenlenmiştir; kanonikleştirme hatası değildir.
- `tests/fixtures/einvoice/gib/1_TEMEL_FATURA.xml` GİB dosyasıyla bayt düzeyinde aynıdır (SHA-256 `083e4b11…`).

### Kanıt sınırı

- Gerçek KamuSM köküne zincirlenen VALID yalnız doğrulayıcı çekirdeği düzeyinde kanıtlanır (`4_KULLANICI_ACMA.xml`): kökü `Invoice` değildir, yüklense 415 `NOT_UBL_INVOICE` olur.
- Yükleme düzeyinde VALID yalnız test köküyle kanıtlanır (ADR-0016 §9).
- Gerçek kaynaklı INVALID yükleme düzeyinde kanıtlanır: GİB `1_TEMEL_FATURA.xml` → INVALID (kurcalama).
- Gerçek bir ECDSA (P-384) imzalı örnek yoktur; ECDSA yalnız test zinciriyle kanıtlanır.

## Ürün sahibi kararları (2026-12-19)

1. **Test kökü (seçenek 1, a–e koşullarıyla):** a) `SIGNATURE_TEST_ROOT_FILE` yalnız smoke/livecheck compose'unda sabit; varsayılan compose geçirmez, `.env`'den okunmaz; override/`run -e` yolu #126 gibi bilinen sınır. b) Uygulama yalnız repoda özeti sabitlenmiş tek test kökünü kabul eder; özet tutmazsa açılış reddedilir. c) Test CA anahtarı ve imzalama kodu imaja ve `dist-server`'a girmez; secret-scan anahtarı test fixture'ı olarak tanır, imajda ya da hacimde bulursa düşer. d) Test köküne zincirlenen belge `signature_trust=TEST` taşır: audit, imzalayan kartı, onaycı ekranı "TEST KÖKÜ"; `/healthz` ve açılış logu "imza: test kökü etkin". e) Gerçek kök kanıtı yukarıdaki "Kanıt sınırı"dır.
2. Plan düzeltmeleri: AC23.9/ADR-0016 dayanağı; SigningTime–IssueDate aralığı (−1…+7 gün); yol doğrulaması (CA bayrağı, keyUsage, ad zinciri) → UNTRUSTED; xmldom uyarı/hata → INVALID; imzalayan kişisel veridir (R1 maskeleme, R2, R3); INVALID notu sebebe göre ayrışır; X16 koşulu yalnız varsayılan yığında; kanıt sınırı; PARSE_FAILED satırında da hesaplanan `signature_status` yazılır.
3. Ek not: `signer_cert_serial` NES'te tek bir gerçek kişiye bağlanabildiği için dolaylı kişisel veridir: `docs/DATA.md`'de listelenir, R2 log yasağı uygulanır, onaycı ekranında gösterilmez.

## Keşif olguları (`dosya:satır`)

### XML alımı
- `src/server/einvoice/safe-parse.ts:4,60` saxes `SaxesParser({ xmlns: true })`; `:113` `safeParseXml(bytes)`; boyut `MAX_EINVOICE_XML_BYTES` 5 MiB (`src/contracts/documents.ts:170`), derinlik 32 (`:9`), eleman 50 000 (`:12`), öznitelik 256 (`:13`), UTF-8 zorunlu (`:49-57`), DOCTYPE reddi (`:73-75`); kök `Invoice` + UBL ns değilse 415 `NOT_UBL_INVOICE` (`:118-119`). Ağaç ham bayt ya da kanonik biçim tutmaz (`:17-25`).
- Akış: `extract.ts:13` `extractEinvoice` → `safeParseXml` → `mapInvoice`; sonuç `REJECTED | PARSE_FAILED | MAPPED` (`:8-11`); kalıcılaştırma `persist.ts:12`; rota `src/server/documents.ts:134-136`.
- `src/` içinde imza, `ds:` ya da `UBLExtensions` işleyen kod yok.

### Durum makinesi ve sebepler
- `QUARANTINE_REASONS` `src/contracts/documents.ts:19-26`; öncelik `docs/PRODUCT.md:48`.
- XML kapısı `src/server/extraction-gate.ts:14-28`; `src/server/document-store.ts:225-227` (XML nedeni aritmetikten önce; PARSE_FAILED → `insertParseFailed`).
- `canCorrect` yalnız ARITHMETIC_MISMATCH ve DUPLICATE_CONFLICT (`src/domain/document.ts:188-197`) → yeni sebep CORRECT'siz doğar; tek çıkış DISCARD (`PRODUCT.md:71`).
- Arayüz: `src/client/screens/desk/einvoice.tsx:46-62` `XmlCauses` audit `after.causes`'tan okur; etiketler `src/client/i18n/{tr,en}/labels.ts:16-30`; açık #81/#84 not sorunları.

### Şema
- `documents` `src/db/schema-documents.ts:38-190`; `status`/`quarantine_reason` pg enum (`:34-36`); `source` text + CHECK (`:138-173`).
- Son migration `drizzle/0027_file_purge.sql` (28 dosya). Enum'a değer ekleme deseni ayrı dosyada `ALTER TYPE … ADD VALUE` (`0023:1`).

### İmzasız XML tüketicileri (MISSING etkisi)
- `scripts/smoke-chain.mjs:8,120-126`: üretim imajında `temel-satis.xml` → EXTRACTED bekler (AC16.7).
- `scripts/load-xml.mjs:14,63-74,111-115`: şablonu her istekte değiştirir, EXTRACTED bekler (#110).
- `e2e/einvoice-upload.spec.ts:58,93` (`temel-satis.xml`, `ticari-satis-iskonto.xml`, `synthetic` varyantları).
- `eval/synthetic/manifest.json:10-26`: XML yalnız oracle'dır, yüklenmez → etkilenmez.
- Vitest yükleme testleri: `tests/einvoice-upload.test.ts`, `einvoice-ettn.test.ts`, `einvoice-correct.test.ts`, `load-xml.test.ts`, `file-retention-race.test.ts`, `log-privacy.test.ts`, `data-inventory.test.ts`, `smoke.test.ts`.
- İmzalı fixture'lar: `gib/1_TEMEL_FATURA.xml`, `gib/IHRACAT.xml`, `reject/gib/1_TEMEL_FATURA_ZARF.xml`, `reject/gib/7_UYGULAMA_YANITI_IADE.xml`; geri kalan 27 fixture imzasız.

### Sınırlar ve paketleme
- `scripts/check-boundaries.mjs:19-28` saf çekirdekte `fs/http/https` yasak; `node:crypto` yakalanmaz (#57) → kripto yalnız `src/server/einvoice/signature/`.
- `.dockerignore`: `tests/`, `e2e/`, `eval/`, `docs/` imaj bağlamına girmez.
- `docker-compose.livecheck.yml:16` `ALERT_SUBJECT_TAG: livecheck` (sabit ad deseni); `src/server/env.ts:115` enum doğrulaması.
- `src/server/app.ts:42-50` `createApp(..., intake: { companyTaxId? })` — güven listesi buradan geçer.
- `src/server/ops.ts:31-44` `/healthz` ayrıntısı; `src/server/monitor.ts` izleme koşulları.
- `src/domain/tax-id.ts:8` `maskTaxId`.

### Satır bütçesi (`wc -l`)
`env.ts` 293 (ön bölme: işletim değişkenleri `env-ops.ts`'e), `pane.tsx` 282 ve `document-store.ts` 275 (dokunulmaz), `schema-documents.ts` 237, `domain/document.ts` 238, `einvoice-upload.test.ts` 266, `monitor.ts` 220, `labels.ts` 224, `PRODUCT.md` 277, `safe-parse.ts` 125, `extract.ts` 25, `persist.ts` 27, `desk/einvoice.tsx` 101.

## Kök listesi (`src/server/einvoice/signature/roots/`, dosya baytlarının SHA-256'sı)

```
f999dd7ac45a6eb9c213abea68b00d3aef2c50f21ee666784189f8967eac691d  KAMUESHS.crt
398fe578e3185e7924387a18f18b9de049d65480b79b576014a35ae16e6659bc  KOKSHS.crt
560ce5016645b9a96000ae3069131a10c18514afd9951b1e15ce5f3a155eb612  KOKSHS.v2.crt
e4c73430d7a5b50925df43370a0d216e9a79b9d6db8373a0c69eb1cc31c7c52a  KOKSHS.v3.cer
fb3d224bbc9b70b0d11929865e23d3993145b0d45b0cc54a3b8db0b55cd7c90c  kokshs.v4.crt
0f41d3bdb0687fd825303974cd052ccaca0a03b4125a2fd4a18f5063512318f3  KOKSHS.V5.crt
aa466d3b528dc947c7e1dca594c0deb4a1d2b987c119125fcd7435de92a23c60  kokshs.v6.crt
23044f859844c23a2d082e518627fe8d69f5b21a7f7af30ce204434c4055387d  KOKSHS.V7.crt
dc2c797ead271a061178fbf554f56a53bdbf8d54727d7c3a885e209a73d52aa8  Kurumsal-s1.crt
ef0b1afc7fd53aeaea7302155e9c1c5997a0967df50edbf6e6271d3442a45f87  kurumsal-s2.crt
1da842ec5b0fa6b937d84bf7fa968da166cda61c73d3bbd71626297faee6bfe7  mmeshs-s1.crt
508e72a7bb212923fb034c3e75299255a0e54fcff4b0c70e3bb33faf633f03c1  mmeshs-s2.crt
474535093ec3c25aa30f182eafe2f901879d55a881eb524ee80aa5a09f5d8487  mmeshs-s3.crt
203173df542f993eb46beeb18a7746287351e5bbb293c6fe742a24b701899e64  mobil-s2.crt
face2150aed7648e979707fc888fcf5fc0a644ebd17c2000215ca57bb1bcc577  mobil-s3.crt
4df916232899b9ceecef3dab4167a85f0c9487a193e0693acece09700b9b667f  mobil-s4.crt
ed9a702f0e1d619077ab04a69af9c79f2ee644e835b39f23a48addc83eca28b0  mobil-s5.crt
5389509e125a7fc9e5c5f43288682904604a779b219120c0c3e5a158ed2e576b  mobilkok-s1.crt
617a0c024936be638fcb2c88f861f25a90b9e196d91d2f09c53de3a183cb8b51  mobilkok-s2.crt
ec5add2ae46a2a169fcc04088beea6c3ad92da62beb8100d569560374fe076f4  nemuhur.v1.crt
ab80f53a37ff7d0ba7baf2026f46e10e59d2ea89db983fa39758697eb25304c2  NESHS.v2.crt
9e7fe22e887fa8ba40ab0c274e0e39b533d69400cf91ae2baba1f860a56f2215  NESHS.v3.cer
84f4f64dff20540661165eae45cb03fede2faa503b82437996f00a94218af435  neshs.v4.crt
13d392f4d66d3635383caee51ddc82141457de2ed6ccf5810b392a5371228609  NESHS.v5.crt
313874c305c5c071335be7a7404866b1310b5709f6bf80db0e29391fc437bfa7  NESHS.v6.crt
1df4c49bf6b884e50af324023885e932946d64d1b9eadd55162b5aeb108653da  NESHS.v7.crt
```

Kökler `~/spendgate-kaynak/imza-20261219/kamusm-kok/`'tan bayt kopyasıyla alınır ve kaynak `SHA256SUMS`'a karşı denetlenir (N-notu, dosya yazım kuralının istisnası; Dilim 15 N12 deseni).

## Commit sırası ve kontrol noktaları

C1 bu dosya → C2 ADR-0016 + `env-ops.ts` ön bölmesi → **■ DUR ve SOR #1** → C3 doğrulayıcı çekirdeği, pinli kökler, `check-trust-roots` → **■ DUR ve SOR #2** → C4 migration'lar 0028/0029, kapı, kalıcılaştırma, arayüz, smoke/load/compose, PRODUCT/RUNBOOK/DATA → `gate-runner` + `adversarial-reviewer` (test koşmaz, #128) → **■ DUR ve SOR #3** → `/slice-finish`.

## Devam noktası (2026-12-19)

- Yapılan: C1 `d3f53a3` (bu dosya), C2 `32485c3` (`env.ts` → `env-ops.ts` ön bölmesi, davranış değişmedi; ADR-0016 taslağı). İkisinde de pre-commit'teki tam `npm run check` yeşil.
- **Kontrol noktası #1 ürün sahibince onaylandı.** Oturum burada `npm run handoff -- 23` ile devredildi.
- Eleştirmen ADR-0016'yı onaylı planla karşılaştırdı. 26 kök özetini indirilen dosyalardan bağımsız hesapladı: yukarıdaki "Kök listesi" ile 26/26 eşleşti.
- ADR-0016 **Proposed** kalır; kabulü dilimin sonundadır.
- (C3 aşağıda "C3 — doğrulayıcı çekirdeği" bölümündedir.) Bu oturumdan önceki plan: C3: doğrulayıcı çekirdeği (`src/server/einvoice/signature/{verify,chain,ecdsa}.ts`), pinli kökler (`roots/` + `ROOTS.sha256`, kaynak `SHA256SUMS`'a karşı bayt kopyası) ve `scripts/check-trust-roots.mjs`. Önce kırmızı testler: çekirdek düzeyinde `4_KULLANICI_ACMA.xml` → VALID, `1_TEMEL_FATURA.xml` → INVALID, AC23.3/AC23.5, zaman aralığı ve xmldom testleri. Bağımlılıklar `xml-crypto@6.4.0`, `@xmldom/xmldom@0.8.15` (sabit sürüm) C3'te eklenir. Ardından **■ DUR ve SOR #2**.

### Devam noktası (2026-12-20, C3 sonrası)

- Yapılan: C3 `fbddd0e` (pre-commit tam `check` yeşil: 1533 geçti, 1 atlandı; `test:replay` 34). **Kontrol noktası #2 ürün sahibince onaylandı.** C4 bu oturumda başlamadı (bağlam %65); oturum `npm run handoff -- 23` ile devredildi.
- **Süreç (C4, #60):** AC testleri uygulamadan önce kırmızı koşturulur ve kırmızı çıktının özeti (test dosyası, beklenen hata) bu dosyaya yazılır. Pre-commit kırmızı commit'e izin vermediği için kanıt yolu budur.
- **C4'ün ilk işleri (ürün sahibi kararları, 2026-12-20):**
  1. **Ofsetsiz SigningTime:** INVALID değil, Europe/Istanbul yerel saati olarak yorumlanır; audit `after.causes`'a `SIGNING_TIME_NO_OFFSET` yazılır. Gerekçe: karantinadaki XML'in tek çıkışı DISCARD; meşru bir faturayı yalnız bu biçim yüzünden kalıcı reddetmek, birkaç saatlik belirsizlikten daha pahalıdır; −1…+7 gün aralığı ve 5 dk payı bu belirsizliği emer. ADR-0016 §1 buna göre düzeltilir (Proposed; C3'te eklenen "ofsetsiz INVALID" cümlesi geri alınır). Testler: ofsetsiz → VALID ve audit'te not; ofsetli davranış aynı kalır. Doğrulayıcı saat okumaz; Istanbul ofseti tarihe göre hesaplanır (2016 öncesi yaz saati dahil) ve sonuçta "ofsetsiz" bilgisi taşınır.
  2. **Kesirli saniye:** .NET tabanlı entegratörler 7 haneli kesir yazar (`2026-12-20T10:00:00.1234567+03:00`). 2026-12-20 ön kontrolü: `parseSigningTime` bunu Node 26'da okuyor (`2026-12-20T07:00:00.123Z`, milisaniyeye kırpılır); yine de bu V8'in `Date` ayrıştırmasına dayanır. Test eklenir; okumuyorsa kesir ayrıştırıcıda 3 haneye kırpılarak düzeltilir.
  3. **WRAPPING savunması test edilir:** `isUblInvoice` (ya da `coversDocument`) kökü `Invoice` olmayan bir kanonik metinle doğrudan birim testinden geçer (yanlış ad alanı, başka kök, ayrıştırılamayan metin).
  4. **Test PKI geçerliliği:** smoke, `load:xml` ve E2E "şimdi" ile imzalar; yaprak ya da ara sertifikanın süresi dolunca bütün kapı kırmızıya döner. Bugünkü bitiş: tümü 2046-01-01 (20 yıl, en az 10 yıl şartını karşılar). Bitiş tarihleri `tests/fixtures/einvoice/SOURCE.md`'ye sertifika bazında yazılır; bitişe 1 yıl kala `check`'i düşüren (ya da uyaran) bir test eklenir; yenileme adımı (PKI'yi yeniden üretmek, `test-root.sha256`'yı güncellemek) `docs/RUNBOOK.md`'ye yazılır.
- **C4 iş 1–2 kırmızı kanıtı (2026-12-20, #60).** Uygulamadan önce `vitest run tests/einvoice-signature-core.test.ts tests/einvoice-signature.test.ts`: 6 başarısız, 33 geçti.
  - `einvoice-signature-core`: "reads xsd:dateTime…" ve "truncates a 7-digit .NET fraction…" testleri `Date` döndü, beklenen `{ at, noOffset }` değildi. Kesir zaten V8 üzerinden okunuyordu (`…07:00:00.123Z`); kırmızılığın sebebi yeni dönüş biçimi. "reads a time without offset as Europe/Istanbul…" `null` döndü. "refuses an impossible date or offset…" `2026-11-20T10:20:00+15:00` için `null` beklerken `2026-11-19T19:20:00.000Z` döndü: V8, xsd'nin ±14:00 sınırının dışındaki ofseti kabul ediyordu. Bu yan bulgu, ayrıştırma `Date(string)`'den çıkarılarak kapatıldı.
  - `einvoice-signature`: "an explicit offset is reported as such" sonucunda `signingTimeNoOffset` alanı yoktu. "a SigningTime without offset → VALID…" `INVALID (SIGNING_TIME)` döndü.
  - Uygulamadan sonra 39/39 yeşil. Audit `after.causes`'a `SIGNING_TIME_NO_OFFSET` yazılması kalıcılaştırma adımında, o katmanın testiyle gelir. Doğrulayıcı bunun için `signingTimeNoOffset` taşır.
- **C4 iş 3 (WRAPPING) kanıtı.** `isUblInvoice` dışa açıldı. `tests/einvoice-signature.test.ts` "AC23.5 WRAPPING defence": yanlış ad alanı, CreditNote, başka kök, sarmalayıcı kök, ayrıştırılamayan metin ve boş metin → `false`; `coversDocument` reddi kripto geçtikten sonra `INVALID (WRAPPING)` verir. Savunma C3'ten beri var olduğu için testler ilk koşuda yeşildi. Boş geçmediklerini mutasyon gösterdi: ad alanı denetimi kaldırılınca "refuses a wrong namespace…" `<Invoice/>: expected true to be false` ile düştü (1 başarısız, 28 geçti); mutasyon geri alındı. C3'teki "Bilinen boşluk" maddesinin test yarısı kapandı; uçtan uca tetiklenemezlik sürüyor.
- **C4 iş 4 (test PKI geçerliliği) kanıtı.** `tests/einvoice-test-pki.test.ts`: `signing/*.pem` 13 sertifika; her biri en az bir yıl daha geçerli olmalı ve SOURCE.md'deki bitiş listesinde gerçek `notAfter` ile yer almalı (Biome markdown tablolarını hizaladığı için tablo değil, liste). Kırmızı: SOURCE.md'de liste yokken "SOURCE.md lists each certificate…" `leaf-is-ca.pem` için düştü. Eşik geçici olarak 21 yıla çekilince "every test certificate is valid…" `leaf-is-ca.pem expires 2046-01-01…: renew (RUNBOOK)` ile düştü; eşik geri alındı, 3/3 yeşil. Yenileme adımı `docs/RUNBOOK.md` "Test PKI'sini yenileme"de.
- **C4-A (şema).** `0028_signature_reason` (`SIGNATURE_INVALID`, `UNSUPPORTED_CONTENT`'ten önce) ve `0029_signature_status` `drizzle-kit generate` ile üretildi. Drizzle'ın migrator'ı bekleyen dosyaları tek işlemde koşturur; 0028'in yeni enum değeri aynı işlemde kullanılamadığı için CHECK onu `quarantine_reason::text` ile karşılaştırır. ADR §7'deki üç CHECK'e bir dördüncüsü eklendi: `signature_trust` yalnız VALID'de dolu olur ve yalnız `PRODUCTION | TEST` olabilir. `tests/schema-evolution-signature.test.ts` (3 test): AC23.9 (0027'de tohumlanan LLM ve XML satırları 0028+0029'u tek koşuda geçer, `NOT_CHECKED` olur, durumları değişmez), kapının yazacağı biçimler ve her CHECK'in kendi adıyla reddi. Bu test migration'lardan sonra yazıldı ve ilk koşuda yeşildi (önce-kırmızı sırası izlenmedi; kanıt, her ihlalin kendi CHECK adıyla düşmesidir). Biçim düzeltmesi bir kez `biome check --write` ile uygulandı. Sözleşme: `SIGNATURE_STATUSES`, `SIGNATURE_TRUSTS`; etiketler (tr/en), glif; `applyDuplicateGate` dönüş tipi daraltıldı (eval imza sebebi üretmez).
- Sonra planın geri kalanı: C4 migration'lar 0028/0029, kapı, kalıcılaştırma, arayüz, smoke/load/compose, PRODUCT/RUNBOOK/DATA → `gate-runner` + `adversarial-reviewer` → **■ DUR ve SOR #3** → `/slice-finish`.

### Devam noktası (2026-12-20, C4-A sonrası)

- Yapılan (her biri pre-commit tam `check` yeşil): iş 1–2 `85b02aa`, iş 3 `4eb7f3d`, iş 4 `ae580d8`, C4-A şema `95b248a` (1546 geçti, 1 atlandı). Ürün sahibi iş 1–2'yi onayladı ve C4'ün geri kalanını, ■ DUR ve SOR #3'e kadar durmadan, her iş kendi commit'iyle yapma talimatı verdi. Advisor KAPALI (dış eleştirmen aktif). Alt ajanlar repodaki `.claude/agents/` tanımlarıdır, aynı adlı kullanıcı düzeyindekilerin önündedir.
- Oturum bağlam %60'a yaklaştığı için C4-A'dan sonra devredildi.
- **Sıradaki işler (her biri ayrı commit):**
  - **B, saf domain:** `src/domain/einvoice-signature.ts`. Doğrulayıcı sonucu → `signature_status`, karantina sebebi (öncelik `PARSE_FAILED > SIGNATURE_INVALID > UNSUPPORTED_CONTENT > …`, ADR §4), SigningTime–IssueDate aralığı (Europe/Istanbul takvim günü, −1…+7; dışı INVALID `SIGNING_TIME_RANGE`), arayüz not grubu (kurcalama / zayıf algoritma / yapı / UNTRUSTED / MISSING) ve audit `after.causes` kodları (`SIGNING_TIME_NO_OFFSET` dahil). Domain saat okumaz; İstanbul gününü hesaplamak için `Intl` saf kullanılabilir, `node:crypto` girmez.
  - **C, kapı ve kalıcılaştırma:** `extract.ts`/`persist.ts`/`document-store.ts` (keşif "XML alımı" ve "Durum makinesi" satırları). PARSE_FAILED satırında da `signature_status` yazılır. Güven deposu `createApp(..., intake)` üzerinden gelir: pinli kökler + yalnız `SIGNATURE_TEST_ROOT_FILE` ile test kökü (özet `test-root.sha256`). Vitest yükleme testleri, E2E, smoke ve `load:xml` fixture'ları çalışma anında `tests/fixtures/einvoice/signing/sign.ts` ile imzalanır (etkilenen dosya listesi keşifte "İmzasız XML tüketicileri"). `SignatureStatus` tipi C4-A'da knip yüzünden kaldırıldı; kullanılınca `src/contracts/documents.ts`'e geri eklenir.
  - **D, arayüz:** sebebe göre ayrışan notlar ("iptal durumu denetlenmedi", AC23.6), imzalayan kartı (AC23.7: VKN ile eşitlenmez; 11 haneli `signer_id` maskeli; onaycı ekranında `signer_cert_serial` yok), "TEST KÖKÜ" rozeti. Eşik v4 ASCII taslağı onaylı plandaysa ona uyulur; değilse taslak ürün sahibine sorulur (gerçek karar sorusu).
  - **E, işletim:** `SIGNATURE_TEST_ROOT_FILE` (yalnız smoke/livecheck compose'unda), `/healthz` `signature` alanı, açılış logu, `signature_test_root` izleme koşulu, secret-scan test anahtarı, smoke ve `load:xml`.
  - **F, belgeler:** PRODUCT (yeni kurallar ADR/AC referansıyla), RUNBOOK (kök listesi bakımı, test kökü sınırı #126 deseni), DATA (C4-A'da imzalayan kolonları eklendi).
  - Sonra `gate-runner` + `adversarial-reviewer` (#128: reviewer test koşturmaz) → **■ DUR ve SOR #3**.
- **Ürün sahibi kararları (2026-12-20, C4-A sonrası oturum):** (1) dördüncü CHECK (`signature_trust` yalnız VALID'de dolu, VALID'de zorunlu) kabul; ADR-0016 §7'ye yazıldı (Proposed). (2) Eşik v4 ASCII taslağı onaylı planda yok: D'den önce taslak sunulur ve durulur (imzalayan kartı, "TEST KÖKÜ" rozeti, beş not grubu, onaycı ekranı; mevcut Masa/onaycı düzeninde, yeni öğe eklemeden). B, C ve E/F'nin arayüze dokunmayan kısımları durmadan yapılır.
- **B kırmızı kanıtı (#60).** `vitest run tests/domain-einvoice-signature.test.ts` uygulamadan önce: modül `src/domain/einvoice-signature` yok, dosya yüklenemedi (1 başarısız dosya, test yok). Uygulamadan sonra 15/15 yeşil. Kararlar: aralık dışı imza UNTRUSTED'ın da önüne geçer (bütünlük güvenden önce) ve imzalayanı korur, güveni düşürür; okunamayan IssueDate aralığı atlar (o satır PARSE_FAILED olur, öncelikte üsttedir); MISSING `causes` boştur. Kod listeleri ve verdict tipi domain'e taşındı, `chain.ts`/`xades.ts` oradan alır.
- **B commit'i** `76ab088` (tam `check`: 1561 geçti, 1 atlandı). İlk denemede `budget.test.ts` ~558 s takılıp 1 testte düştü; tek başına 0,7 s'de yeşil, yeniden deneme yeşil → #138.
- **C (kapı ve kalıcılaştırma) kırmızı kanıtı (#60).** `tests/einvoice-signature-upload.test.ts` (12 test) uygulamayla aynı oturumda yazıldı; kırmızı, uygulama yazıldıktan sonra kapı dosyaları (`document-store.ts`, `documents.ts`, `einvoice/map.ts`, `einvoice/persist.ts`) `git stash` ile geri alınarak alındı: 11 başarısız, 1 geçti (PDF → NOT_CHECKED zaten mevcut davranış). Sıra "önce kırmızı" değildi (yalnız metin kuralı); kanıt geri alınmış kapıya karşıdır.
- **C kararları.** Audit `after.signature = { status, trust?, causes }` (ADR §4 güncellendi: `after.causes` UNSUPPORTED `{cause, value}` biçiminde kalır, Masa onu okur). İmza karantinasında mükerrer anahtar sorgusu yapılmaz; satır başlık ve satırlarıyla yazılır (önizleme için). Güven deposu `createApp(..., intake.trustStore)`; verilmezse yalnız sabitlenmiş kökler. `SIGNATURE_TEST_ROOT_FILE` (`env.ts`) ve açılış logu C'ye alındı, çünkü sunucuyu süreç olarak başlatan `log-privacy` ve `load-xml` testleri bunlar olmadan yeşil kalamaz; `/healthz`, izleme koşulu, compose ve secret-scan E'de. Dockerfile runtime aşaması kökleri ve `test-root.sha256`'yı `/app/src/server/einvoice/signature/` altına kopyalar (yoksa imaj açılmaz).
- **Test düzeneği.** Harness `uploadFile`, güvenli ayrıştırıcıdan geçen ve `<ext:ExtensionContent>` taşıyan baytı `signInPlace` ile test köküyle imzalar (yuvanın dışındaki her bayt korunur; SigningTime = IssueDate 10:20 +03:00); `sign: false` imzasız yükler. Baytı ya da özeti karşılaştıran testler (`document-file`, `file-retention-race`, `log-privacy`) önceden imzalayıp `false` geçer. `load-xml.mjs` imzalayıcıyı Node'un tip ayıklamasıyla `tests/` altından içe aktarır (betik repodan koşar, imaja girmez).
- **Yan bulgu: test imzalayıcısındaki hata.** Belge özeti kök elemandan alınıyordu; `URI=""` bütün belgedir ve kökün dışındaki PI'yi (`xml-stylesheet`) kapsar. `xml-stylesheet.xml` ve `IadeFaturasiOrnegi.xml` bu yüzden `DIGEST_MISMATCH` verdi. Doğrulayıcı doğruydu; imzalayıcı `c14n.process(doc)` ile düzeltildi.
- **GİB örnekleri ve test PKI.** GİB örneklerinin IssueDate'i 2009–2023; test PKI 2026-01-01'de başlar, bu yüzden harness imzası UNTRUSTED `CERT_TIME` olur ve SIGNATURE_INVALID öne geçer. AC15.3 (IADE → UNSUPPORTED_CONTENT) testinde IssueDate 2026-11-20'ye çekildi; `uzun-tip` audit beklentisine `signature` eklendi.
- **C commit'i** `809d9c7` (tam `check`: 1573 geçti, 1 atlandı; replay 34).

### Devam noktası (2026-12-20, C sonrası)

- Yapılan: B `76ab088`, C `809d9c7`. Oturum bağlam eşiğine yaklaştığı için devredildi.
- **Sıradaki: E'nin kalanı (her biri ayrı commit, durmadan):**
  1. `docker-compose.smoke.yml` ve `docker-compose.livecheck.yml`: `api` ortamına `SIGNATURE_TEST_ROOT_FILE: /app/signature-test-root.pem`, `volumes: !override` listesine `./tests/fixtures/einvoice/signing/test-root.pem:/app/signature-test-root.pem:ro`. Varsayılan compose ve `scripts/livecheck-env.mjs` adı geçirmez (`tests/smoke.test.ts` / compose testi ile kanıtlanır).
  2. Smoke zinciri (AC16.7): `scripts/smoke-chain.mjs` `/smoke/einvoice.xml`'i olduğu gibi yükler; `docker-compose.smoke.yml` `smoke` servisi şu an imzasız `temel-satis.xml`'i bağlıyor → MISSING olur. Plan: `scripts/smoke.mjs` (host) `signInPlace` ile (Node tip ayıklaması, `load-xml.mjs` deseni) `var/smoke/einvoice.xml` üretir, compose onu bağlar. Smoke konteyneri `/app/node_modules`'a erişemediği için imza konteynerde değil, host'ta atılır.
  3. `/healthz` `signature: "production" | "test-root"` (`src/server/ops.ts` `HealthDetail`, `healthDetail(env)`; ADR-0015 §6 sabit değer deseni).
  4. İzleme koşulu `signature_test_root`: test kökü etkin **ve** `ALERT_SUBJECT_TAG` yok (`src/server/monitor.ts`, `src/domain/monitor.ts`).
  5. secret-scan: `tests/fixtures/einvoice/signing/test-leaf-*.key` "test fixture" olarak tanınır; imajda ya da hacimlerde bulunursa düşer.
  6. E2E (`e2e/einvoice-upload.spec.ts`) XML yüklemeleri imzalanmalı; Playwright sunucusu `SIGNATURE_TEST_ROOT_FILE` ile başlamalı (`playwright.config.ts` webServer env).
- Sonra F (PRODUCT kuralları ADR/AC referansıyla, RUNBOOK: kök listesi bakımı ve test kökü sınırı #126 deseni, DATA), ardından **D'den önce Eşik v4 ASCII taslağı sunulur ve durulur** (ürün sahibi kararı 2). Sonra `gate-runner` + `adversarial-reviewer` → ■ DUR ve SOR #3.
- `npm run smoke` CI'da beşinci zorunlu iştir: E1–E2 bitmeden PR açılmaz (zaten canlı kontrol onayı gerekir).
- **Dikkat:** migration'lar henüz `spendgate_dev`'e uygulanmadı. ADR-0006 provası `/slice-finish` 4a'da yapılır. O zamana kadar 0028/0029 serbestçe değiştirilebilir, sonrasında yalnız yeni migration ile.

### E — işletim (2026-12-20, C sonrası oturum)

- **Ürün sahibi kararı:** C'deki dört sapma kabul edildi: audit `after.signature`, Dockerfile'ın kökleri kopyalaması, E'nin bir kısmının (`SIGNATURE_TEST_ROOT_FILE`, açılış logu) C'ye girmesi, C kırmızı kanıtının kapı geri alınarak alınması.
- **GİB fixture doğrulaması (oturum başı).** `tests/fixtures/einvoice/SHA256SUMS` 17/17 OK (`gib/` 12, `reject/gib/` 4, `signing/gib/` 1). Her dosyanın özeti `~/spendgate-kaynak/` altında aynı baytlı bir kaynak dosyaya ve kaynak `SHA256SUMS` satırına bağlandı (17/17; `YTB_Satis_Efatura.xml` ← `YTB_Satçs_Efatura.xml`, yalnız ad). Kaynakların kendi denetimi 135/135 ve 99/99. Bu dalda `gib/` ve `reject/gib/` dosyası değişmedi; `SHA256SUMS`'a yalnız `signing/gib/4_KULLANICI_ACMA.xml` satırı eklendi. AC15.3 (`tests/einvoice-upload.test.ts:121-123`) IssueDate'i yalnız bellekteki metinde değiştirir (`readFileSync` + `replace`); eşleşmezse imza UNTRUSTED olur ve test düşer.
- **E1 kırmızı kanıtı (#60).** `tests/compose-livecheck.test.ts` "the signature test root" (smoke, düz ve TLS live check) ve `tests/livecheck-ops.test.ts` (`.env`'deki `SIGNATURE_TEST_ROOT_FILE` compose'a geçmez) compose değişikliğinden önce: 3 başarısız (`expected undefined to be '/app/signature-test-root.pem'`), 33 geçti. Varsayılan compose ve `.env` denetimleri ilk koşuda yeşildi (mevcut davranışın koruması). Sonra 52/52 yeşil (`compose.test.ts` dahil). `smoke.test.ts` `API_MOUNTS` test kökü bağlamasını içerir. Commit `577eade`.
- **E2 kırmızı kanıtı (#60).** `tests/smoke-einvoice.test.ts` (yeni; `smoke.test.ts` 300 satıra yakın) ve `smoke.test.ts`'teki bağlama beklentisi (`var/smoke/einvoice.xml`) uygulamadan önce: modül `scripts/smoke-einvoice.mjs` yok (dosya yüklenemedi) ve bağlama testi düştü (1 başarısız, 16 geçti). CI testine `npm ci` adımı beklentisi eklenince `expected -1 to be greater than 0` ile düştü.
- **E2 sapması: CI smoke işine `npm ci`.** Plan imzayı host'ta atmaktı; `smoke.mjs` ise "Node built-ins only, CI `npm ci` koşmaz" diyordu ve imzalayıcı `xml-crypto`/`@xmldom` ister. Seçilen yol: `ci.yml` smoke işinde `npm run smoke`'tan önce `npm ci` (testle sabit). Elenen: önceden imzalanmış XML'i commit'lemek (dosya yazım kuralı, test PKI yenilemesinde ikinci bir yenileme adımı). İmza `scripts/smoke-einvoice.mjs`'te, `hostSmoke` içinde dinamik içe aktarılır; ağ içindeki istemci onu hiç yüklemez. Uygulamadan sonra 29/29 yeşil.
- **Yan bulgu: C'nin Dockerfile kusuru.** İlk `npm run smoke`: imzalı XML zinciri geçti (`POST /documents 201 EXTRACTED` → `POSTED` → ikinci onay 410), ama AC22.5 `restore-check` `healthz` adımında `/healthz answered 0` ile düştü. Sebep: tatbikat `ops` konteynerinde `dist-server/server.mjs`'i başlatır; sunucu açılışta sabitlenmiş kökleri denetler; C kökleri yalnız `runtime` aşamasına kopyalamıştı. Kırmızı: `tests/compose.test.ts` "the ops stage copies the pinned roots" (1 başarısız, 17 geçti). Düzeltme: `ops` aşamasına aynı iki `COPY`. Uzun regex satırının biçimi bir kez `biome check --write` ile düzeltildi. İkinci `npm run smoke` yeşil: AC16.7 zinciri imzalı XML ile, AC22.2/4/5/9, `smoke: OK`.
- **Süreç notu.** Pre-commit tüm çalışma ağacını denetler; ilk "ops kökleri" commit denemesi, ağaçtaki E2 test dosyasının `tsc` hatası (`.mjs` içe aktarma, TS7016) yüzünden oluşmadı. E2 testi repo desenine (betiği süreç olarak koşturmak, `load-xml.test.ts`) çevrildi; E3'ün kırmızı testi commit'ler sırasında `git stash` ile kenarda tutuldu. Commit'ler: ops kökleri `49f5326`, E2 `2fb8888` (ikisi de tam `check`: 1582 geçti, 1 atlandı).
- **E3 kırmızı kanıtı (#60).** `tests/healthz.test.ts` "says which roots verify signatures" uygulamadan önce `expected undefined to be 'production'` (1 başarısız, 7 geçti). Uygulama: `HealthDetail.signature` (`production | test-root`, ADR-0015 §6 sabit değer deseni; dosya yolu yazılmaz), değer `healthDetail(env)`'de `SIGNATURE_TEST_ROOT_FILE`'dan; `index.ts` güven deposunu aynı addan kurar ve özet tutmazsa açılmaz. Smoke istemcisi `/healthz` `signature:"test-root"` bekler (E1 bağlamasının konteynerdeki kanıtı). Commit `0e7561e`.
- **E4 kırmızı kanıtı (#60).** `tests/monitor.test.ts` "raises signature_test_root…" (`expected [] to deeply equal [ 'signature_test_root' ]`) ve `tests/monitor-shell.test.ts` "mails signature_test_root once…" (`expected [] to deeply equal [ Array(1) ]`): 2 başarısız, 22 geçti. Uygulama: domain girdisi `signatureTestRoot` + `subjectTagged`, koşul yalnız test kökü varken ve etiket yokken açılır; kabuk `deps.signatureTestRoot` (index.ts: `SIGNATURE_TEST_ROOT_FILE` var mı) ve `subjectTag`'den okur; `monitor-state` kimlik listesine eklendi (yeniden başlatmada tekrar e-posta yok). Sonra 29/29.
- **E4 sapması: ADR-0016 §9 iç tutarsızlığı.** Metin "test kökü etkin ve `ALERT_SUBJECT_TAG` yok" kuralının yanında "smoke ve livecheck'te test kökü beklenen durumdur" diyordu; smoke etiket taşımaz (#124 testi bunu zorunlu tutar). Kural harfiyen uygulandı: smoke'ta koşul açılır, uyarı smoke'un Mailpit'ine gider. ADR (Proposed) cümlesi buna göre düzeltildi. Koşul açıkken nabız atılmaz (mevcut `shouldBeat`). Commit `8471572`.
- **E5 kırmızı kanıtı (#60).** `tests/secret-scan-test-key.test.ts` (yeni, 5 test) uygulamadan önce: 4 başarısız, 1 geçti (temiz konteyner/hacim zaten geçiyordu). İlk koşuda beşi de `exit 9` ile düşmüştü: Node 26 betikten sonraki `--env-file`'ı kendisi okur ve dosya yoksa 9 ile çıkar; test ağacına boş `.env` yazıldı (mevcut `secret-scan.test.ts` hep `.env` yazdığı için görünmüyordu). Uygulama: iki yaprak anahtarının birer base64 satırı ikinci iğnedir (betiğin kendi checkout'undan okunur, `--root`'tan değil); ağaçta yalnız `tests/fixtures/einvoice/signing/test-leaf-*.key` yolunda "test fixture" diye anılır, başka dosyada, yedekte, konteyner dosya sisteminde ve hacimde `test signing key in …` bulgusudur. Sonra 12/12 (eski 7 dahil). Repo taraması: iki "test fixture" satırı, OK. `spendgate:smoke` ve `spendgate-ops:smoke` imajlarında `tests/` yok, `test-leaf-*` 0. Commit `38c3d31`.

### Devam noktası (2026-12-20, E5 sonrası)

- Yapılan (her biri pre-commit tam `check` yeşil): E1 `577eade`, ops kökleri düzeltmesi `49f5326`, E2 `2fb8888`, E3 `0e7561e`, E4 `8471572`, E5 `38c3d31` (son: 1590 geçti, 1 atlandı; replay 34). `npm run smoke` E2 + ops düzeltmesiyle uçtan uca yeşil (E3/E4'ten önce koşturuldu; `/healthz signature` beklentisi ve smoke'taki `signature_test_root` uyarısı henüz konteynerde koşturulmadı → `/slice-finish`'te ya da E6 sonrası bir `npm run smoke`).
- **Ürün sahibine bildirilecek sapmalar:** (1) CI smoke işine `npm ci` (E2). (2) ADR-0016 §9 smoke cümlesi düzeltildi: smoke'ta `signature_test_root` açılır, uyarı Mailpit'e gider (E4). (3) C'nin Dockerfile kusuru (ops aşamasında kök yoktu) smoke ile bulundu ve düzeltildi.
- **Sıradaki: E6, E2E** (`e2e/einvoice-upload.spec.ts:58,93`; `temel-satis.xml`, `ticari-satis-iskonto.xml` ve `synthetic` varyantları imzasız yüklenir → MISSING olur). Yapılacak: Playwright'ın API sunucusu `SIGNATURE_TEST_ROOT_FILE=tests/fixtures/einvoice/signing/test-root.pem` ile başlar (`playwright.config.ts` webServer env); spec XML'i yüklemeden önce `signInPlace` ile imzalar (Node tip ayıklaması, `load-xml.mjs` deseni ya da spec içinde içe aktarma; Playwright TS'i kendisi derler). Önce kırmızı: imzasız yükleme → QUARANTINED (SIGNATURE_INVALID) çıktısı yazılır. `npm run test:e2e`'den önce 5175 portu kapalı olmalı; `check` ile paralel koşmaz.
- **Sonra F, belgeler:** PRODUCT X3 (`/healthz` dördüncü sabit alan `signature`), X11 (smoke XML'i host'ta test köküyle imzalanır; `signature:"test-root"`), yeni imza kuralları ADR-0016/AC23 referanslarıyla (VALID/INVALID/UNTRUSTED/MISSING, öncelik, NOT_CHECKED, ağ yok/iptal denetlenmez, test kökü sınırı, G23.2 kanıt sınırı). RUNBOOK: koşul tablosuna `signature_test_root` satırı (açılma şartı, kapatma: `SIGNATURE_TEST_ROOT_FILE`'ı kaldırıp yeniden başlat; override/`run -e` sınırı #126 deseni), kök listesi bakımı (AC23.8: PR, `ROOTS.sha256`, `check-trust-roots`), secret-scan "test fixture" satırı. DATA: imzalayan kolonları C4-A'da eklendi, kontrol edilir. `CLAUDE.md` Commands'taki secret-scan satırına test anahtarı notu (yalnız gerekirse; `check-claude-refs`).
- **Sonra DUR:** D'den önce Eşik v4 ASCII taslağı (imzalayan kartı, "TEST KÖKÜ" rozeti, beş not grubu, onaycı ekranı; mevcut Masa/onaycı düzeninde). Ardından `gate-runner` + `adversarial-reviewer` → ■ DUR ve SOR #3.
- Advisor KAPALI. Migration'lar hâlâ `spendgate_dev`'e uygulanmadı (ADR-0006 provası `/slice-finish` 4a).

### E6 ve sıra (2026-12-20, E5 sonrası oturum)

- **Ürün sahibi kararları:** E'deki üç sapma kabul edildi (CI smoke işine `npm ci`, ADR-0016 §9 smoke cümlesi, ops imajına kökler). Sıra: E6 → F → D ASCII taslağı (dur, onay bekle) → D uygulaması → `gate-runner` + `adversarial-reviewer` → `npm run smoke` (konteynerde `/healthz` `signature:"test-root"` ve `signature_test_root` uyarısının smoke Mailpit'ine düşmesi) → ■ DUR ve SOR #3. E2E'de `IadeFaturasiOrnegi.xml`'in IssueDate'i Vitest'teki gibi yalnız bellekte 2026'ya çekilir; fixture diskte değişmez.
- **E6 kırmızı kanıtı (#60).** Spec ve `playwright.config.ts` değişmeden `playwright test e2e/einvoice-upload.spec.ts`: 8 başarısız, 5 geçti. XML yükleyen sekiz testin hepsi `expectStatus`'ta `Received: "Karantinada: İmza doğrulanamadı"` ile düştü (beklenen `Kapıdan geçti`, `Desteklenmeyen içerik`, `Mükerrer`, `Aritmetik tutmuyor`). Geçenler: seed, `dangerouslySetInnerHTML` taraması, PDF yolu ve `first-run` ikilisi. Devir notu yalnız `:58,93`'ü anıyordu; spec'te sekiz XML yüklemesi vardı.
- **E6 uygulaması.** `playwright.config.ts` API sunucusu `SIGNATURE_TEST_ROOT_FILE=tests/fixtures/einvoice/signing/test-root.pem` ile başlar. Spec'in `xmlFile` yardımcısı her yüklemeyi `signInPlace` ile imzalar (Playwright TS'i kendisi derler). ARITHMETIC_MISMATCH testi tutarı imzadan önce değiştirir; imza geçerli, aritmetik bozuk kalır. IADE: `<cbc:IssueDate>2009-01-09<` bellekte `2026-11-20`'ye çekilir (ikinci IssueDate, `2009-01-05`, fatura referansınındır ve dokunulmaz). Sonra spec 13/13; tam `npm run test:e2e` `koşan=52 geçen=52 atlanan=1 başarısız=0` (atlanan #46 design-audit). `git diff -- tests/fixtures` boş. Commit `c72cbf1` (tam `check`: 1590 geçti, 1 atlandı; replay 34).
- **F, belgeler.** `PRODUCT.md`: `documents` varlık satırına imza kolonları; öncelik satırına `SIGNATURE_INVALID`; durum tablosuna `1a` satırı (mevcut numaralar "9 ile aynı" gibi atıflarla kullanıldığı için kaydırılmadı); CORRECT yasağına SIGNATURE_INVALID; yeni "e-Fatura imzası (SG)" bölümü SG1–SG9 (Q4/Q5'ten sonra; dosyada Q4/Q5 zaten EF8'in arkasındaydı, yerleri değişmedi); R1'e 11 haneli `signer_id` maskesi; X3 dördüncü sabit alan `signature`; X11 smoke XML'inin host'ta imzalanması, CI'da `npm ci`, `signature:"test-root"` ve smoke'ta `signature_test_root` uyarısının Mailpit'e gitmesi; X16 beşinci koşul; kapsam dışına CRL/OCSP ve XAdES-T. `check-product-refs`: 189 kural OK. İlk taslaktaki alt maddeli kurallar betiğin her `- ` satırını ayrı kural sayması yüzünden 21 hata verdi; dosyanın tek satırlık madde biçimine çevrildi. SG5 (her imza notunda "iptal durumu denetlenmedi") ve SG6 (imzalayan kartı, maske) arayüzü D'de gelir; PRODUCT dilimin sonundaki davranışı yazar. `RUNBOOK.md`: koşul tablosuna `signature_test_root`, yeni "e-Fatura imza kökleri" bölümü (AC23.8 bakım adımları, süresi dolan kök listede kalır, test kökü), secret-scan "test fixture" satırı. `DATA.md` C4-A'da güncellenmişti, değişmedi. `CLAUDE.md` Commands'taki secret-scan satırına test anahtarı notu. Commit `670059f` (tam `check` yeşil: 1590 geçti, 1 atlandı; replay 34).

### Devam noktası (D öncesi, 2026-12-20)

- Yapılan: E6 `c72cbf1`, F `670059f`. **Eşik v4 ASCII taslağı ürün sahibince iki düzeltmeyle onaylandı** (aşağıda düzeltmeler işlenmiş hâli). Oturum bağlam %57'de, D'ye başlamadan devredildi. Advisor KAPALI. Migration'lar hâlâ `spendgate_dev`'e uygulanmadı (ADR-0006 provası `/slice-finish` 4a).
- **Sıra:** D uygulaması → `gate-runner` + `adversarial-reviewer` (#128: reviewer test koşturmaz) → `npm run smoke` (konteynerde `/healthz` `signature:"test-root"` ve `signature_test_root` uyarısının smoke Mailpit'ine düşmesi kanıtlanır) → ■ DUR ve SOR #3 → `/slice-finish`.
- **Bilinen not:** PRODUCT SG5/SG6 arayüzü D'de gelir. PRODUCT'ta Q4/Q5 eskiden beri EF bölümünün içindedir (dokunulmadı; istenirse issue).

#### Onaylı taslak (Eşik v4, mevcut Masa/onaycı düzeni, yeni bileşen yok)

1) Masa sağ bölme, VALID, gerçek kök:

```
┌ başlık ─────────────────────────────────────────────────────────┐
│ ✓ Kapıdan geçti                       [Onaya sun… S] [Elden çıkar… ⌫]
│ SGF2026000000101                                                 │
│ e-Fatura XML · TEMELFATURA · SATIS                               │
│ 1.625,13  net · brüt 1.950,15                                    │
└──────────────────────────────────────────────────────────────────┘
 Kapı                                   │ Belge bilgisi
 ...mevcut kapı cümlesi...              │ Dosya        temel-satis.xml
 İmza geçerli: KamuSM köküne bağlı.     │ ...
 İmzalayan tedarikçi olmayabilir        │ İmza         ✓ Geçerli · KamuSM
 (özel entegratör mührü). İptal         │ İmzalayan    AAA Anonim Şirketi
 durumu denetlenmedi.                   │ İmzalayan no 1288331521   (11 haneyse 123******45)
 ▸ 7/7 kontrol geçti                    │ Sertifika no 1A2B…  (mono, yalnız Masa)
```

2) Aynı bölme, VALID, test kökü: başlıkta e-Fatura satırının yanında `--ink` kenarlıklı, renksiz "TEST KÖKÜ" kutusu (DESIGN §5.8 aciliyet kutusu deseni). Kapı notu: "İmza geçerli: TEST KÖKÜNE bağlı. Gerçek bir mali mühür değildir. İptal durumu denetlenmedi." Belge bilgisi: `İmza  ✓ Geçerli · TEST KÖKÜ`.

3) Karantina `SIGNATURE_INVALID`: durum satırı "⊘ Karantinada: İmza doğrulanamadı", tek düğme Elden çıkar…. Kapı bölümünde genel sebep notu yerine gruba göre tek not, altında ham ayrıntı kodları (`XmlCauses` deseni, mono liste; `after.signature.causes`). Başlık ve satırlar önizleme için yazılmışsa gösterilir. Belge bilgisi: `İmza` satırı durumu söyler (ör. "Kurcalanmış"); INVALID/UNTRUSTED'da imzalayan kolonları varsa gösterilir; MISSING'de "İmza yok".

Beş not grubu (TR; EN aynı yapıda). Hepsi "Düzeltilemez; yalnız elden çıkarılır. İptal durumu denetlenmedi." ile biter:

- TAMPERED: "İmzadan sonra belgenin içeriği değişmiş: özet ya da imza değeri tutmuyor."
- WEAK_ALGORITHM: "İmza artık kabul edilmeyen bir algoritmayla (SHA-1) atılmış; bu, içeriğin değiştiği anlamına gelmez. Tedarikçiden SHA-256 ile imzalı yeni XML isteyin."
- STRUCTURE: "İmza GİB profiline uymuyor (yapı, imza zamanı ya da ayrıştırma uyarısı). Tedarikçiden yeniden düzenlenmiş XML isteyin."
- UNTRUSTED: "İmza sağlam, ama sertifika güvenilen KamuSM köklerine bağlanmıyor ya da imza anında geçerli değildi."
- MISSING (ürün sahibi düzeltmesi 1): "Bu XML imzasız. GİB'den geçen e-Fatura mali mühür ya da e-imzayla imzalıdır; aslını tedarikçiden isteyin." EN: "This XML is unsigned. An e-Fatura that passed through GİB is signed with a financial seal or an e-signature; ask the supplier for the original."

4) Onaycı ekranı (yalnız VALID belge onaya gelir): `ap-marks` satırında "✓ Kapıdan geçti" yanında "✓ İmza geçerli · KamuSM" ya da "TEST KÖKÜ" kutusu. Belge bilgisi: İmzalayan, İmzalayan no (11 haneyse `123******45`), "İmzalayan tedarikçi olmayabilir. İptal durumu denetlenmedi." Sertifika no **yok**.

Kurallar: kırmızı yalnız mevcut dur glifinde; TEST KÖKÜ renksiz; `NOT_CHECKED` (PDF, Dilim 23 öncesi XML) için hiçbir imza satırı yok.

**Ürün sahibi düzeltmesi 2:** 11 haneli `signer_id` Masa'da da `maskTaxId` ile `123******45` maskelenir (ADR-0016 §8, PRODUCT R1/SG6). Test 11 haneli imzalayan örneğiyle hem Masa'yı hem onaycı ekranını kanıtlar.

#### D'nin teknik kapsamı (önce kırmızı, #60: kırmızı çıktı özeti bu dosyaya yazılır)

- **Sözleşme ve API:** `GET /documents/:id` detayına `signatureStatus`, `signatureTrust`, `signerName`, `signerId` (11 haneyse maskeli), `signerCertSerial`, not grubu (`TAMPERED | WEAK_ALGORITHM | STRUCTURE | UNTRUSTED | MISSING | null`) ve ayrıntı kodları. Onay ucu (`/approvals/:token`) aynı alanları **`signerCertSerial` olmadan** ve `signerId` maskeli verir. Not grubu domain'deki `judgeSignature` mantığıyla türetilir (status + `after.signature.causes`); kalıcı kolon eklenmez (şema değişmez). C4-A'da knip yüzünden kaldırılan `SignatureStatus` tipi kullanılınca `src/contracts/documents.ts`'e geri gelir.
- **Arayüz:** `src/client/screens/desk/einvoice.tsx` (imza notu + kodlar; `XmlCauses` deseni), `pane-side.tsx` (Belge bilgisi satırları), `einvoice-preview.tsx` `EinvoiceHead` (TEST KÖKÜ kutusu), `approver/approval-page.tsx` (`ap-marks` ve Belge bilgisi). `pane.tsx` 282 satırdır: kapı bölümüne yalnız tek bileşen çağrısı eklenir; 300'ü geçecekse önce bölünür. Stil yalnız modüler CSS ve token'larla (`design-lock.mjs`); `screens.css` dokunulmaz. i18n TR/EN `documents.einvoice.signature.*`; mevcut `labels.reason.SIGNATURE_INVALID.note` genel not olarak kalır ya da grup notuyla değiştirilir (kapı bölümünde ikisi birden görünmez).
- **Testler:** Vitest: detay ve onay uçlarının alanları (sertifika no onayda yok, 11 haneli maske ikisinde de, NOT_CHECKED'te alan yok), not grubu türetimi. E2E (`e2e/einvoice-upload.spec.ts` ya da yeni spec; 11 haneli imzalayan için yeni yaprak gerekmez: `test-leaf-ec.pem` konusu `serialNumber=10000000146` taşır, `signInPlace(xml, { key: "ec" })` ile imzalanır; RSA yaprağı 10 haneli `9000000001`'dir, maskesiz durumu kanıtlar): VALID TEST KÖKÜ Masa + onaycı; MISSING (`signInPlace` yok) ve TAMPERED (imzadan sonra bayt değişikliği) karantina notları; TR/EN.
- Ardından `gate-runner` + `adversarial-reviewer`, sonra `npm run smoke`, sonra ■ DUR ve SOR #3.

#### D uygulaması (2026-12-20, D öncesi devirden sonraki oturum)

- **Vitest kırmızı kanıtı (#60).** `tests/einvoice-signature-view.test.ts` (yeni) uygulamadan önce: 23 başarısız, 0 geçti. Uç testleri `expected undefined to deeply equal …` (detayda ve onayda `signature` alanı yoktu), not grubu tablosu `signatureNoteGroup` olmadığı için düştü. Uygulamadan sonra 23/23; `approval-view`, `einvoice-signature-upload` ve `domain-einvoice-signature` ile birlikte 53/53.
- **E2E kırmızı kanıtı (#60).** `e2e/einvoice-signature.spec.ts` (yeni, 4 test) uygulamadan önce: 4 başarısız (TEST KÖKÜ kutusu yok; "İmzalayan no" satırı yok; MISSING ve TAMPERED'da kapıda yalnız genel `labels.reason.SIGNATURE_INVALID.note` vardı). Onaylı metinler (MISSING'in düzeltilmiş TR/EN cümlesi dahil) spec'te sözlükten okunmadan harfiyen yazılıdır. Uygulamadan sonra bu spec ile `einvoice-upload.spec.ts` birlikte 17/17.
- **Sapma: 11 haneli imzalayan.** Devir notu "`test-leaf-ec.pem` ile VALID" diyordu. Ancak EC yaprağı ayrı test EC köküne (`test-ec-root.pem`) zincirlenir; yükleme yolunun güven deposunda yalnız `test-root.pem` vardır, bu yüzden UNTRUSTED `NO_PATH` olur. Seçilen yol: Masa'daki maske EC yaprağıyla gerçek sertifikadan kanıtlanır (UNTRUSTED'da imzalayan gösterilir, `100******46`). Onaycı ekranına yalnız VALID belge geldiğinden, VALID bir satırın `signer_id`'si testte `10000000146` yapılır (Vitest'te Drizzle, E2E'de `e2e/support/db.ts` `setSignerId`). Elenen: test köküne bağlı 11 haneli yeni yaprak (yeni anahtar dosyası, secret-scan iğnesi, fixture `SHA256SUMS` ve `SOURCE.md` değişikliği; D kapsamını aşar).
- **Şekil.** Detay ucu `signature: null | { status, trust, signerName, signerId (11 haneyse maskeli), signerCertSerial, noteGroup, causes }` taşır; onay ucu `signature: null | { status, trust, signerName, signerId (maskeli) }` taşır (sertifika no, not grubu ve kodlar yok; onaya yalnız VALID gelir). Plan düz alanlar diyordu; NOT_CHECKED'te "alan yok" kuralı tek `null` ile daha açık olduğu için iç içe nesne seçildi. Not grubu kalıcı değildir: `signatureNoteGroup(status, causes)` (domain) audit'teki `after.signature.causes`'tan türetir; kodsuz ya da bilinmeyen kodlu INVALID `STRUCTURE` notunu alır. `SignatureStatus` tipi sözleşmeye geri gelmedi (gerek kalmadı).
- **Arayüz.** Paylaşılan bileşenler `src/client/screens/preview/signature.tsx` + `signature.css` (yalnız token'lar). Masa: başlıkta TEST KÖKÜ kutusu (`EinvoiceHead` çocuğu), kapı bölümünde `SignatureNote` (SIGNATURE_INVALID'de genel not gizlenir), Belge bilgisi'nde `SignatureFacts desk`. Onaycı: `ap-marks`'ta `SignatureMark`, Belge bilgisi'nde imzalayan ve "İmzalayan tedarikçi olmayabilir. İptal durumu denetlenmedi." `pane.tsx` 292 satır (sınır 300'ün altında, bölünmedi). Biome biçim farkları dört dosyada bir kez `biome check --write` ile uygulandı. Commit `53b036e` (tam `check`: 1613 geçti, 1 atlandı; replay 34). `gate-runner` tam `npm run test:e2e`: `koşan=56 geçen=56 atlanan=1 başarısız=0`.
- **Smoke: uyarının Mailpit'e düşmesi.** `smoke.mjs` uyarıyı denetlemiyordu (yalnız `/healthz signature`). İstemciye `signatureAlertMailed` (`scripts/smoke-chain.mjs`) eklendi: `ops@smoke.local`'a `SpendGate alert: signature_test_root` konulu e-posta beklenir. Ayrı kırmızı yok: davranış E4'te vardı, burada yalnız konteyner kanıtı eklendi. `npm run smoke` yeşil: `/healthz signature test-root`, `signature_test_root alert in Mailpit after 4 ms` (ilk tur açılışta koşar), imzalı XML ile AC16.7 zinciri (`POSTED`, ikinci onay 410), `smoke: OK`.
- `gate-runner` (`test:e2e` 56/56) ve `adversarial-reviewer` (#128: hiçbir test koşturmadı; engel yok, iki önemli ve bir küçük bulgu) sonrası **■ DUR ve SOR #3** soruldu.

### Devam noktası (DUR #3 düzeltmeleri, 2026-12-20)

- **Ürün sahibi kararı:** D'nin üç sapması kabul edildi (11 haneli imzalayanın kanıt yolu, iç içe `signature` nesnesi, smoke'a Mailpit uyarı denetimi). Reviewer'ın üç bulgusu bu dilimde, yeni oturumda düzeltilir. Her biri önce kırmızıdır (#60: kırmızı çıktı özeti bu dosyaya yazılır) ve ayrı commit'tir. Ardından `gate-runner` + `adversarial-reviewer` yalnız bu üç düzeltme ve dokunduğu dosyalar için koşar (#128: reviewer test koşturmaz). Sonra **■ DUR ve SOR #3 yeniden**, sonra `/slice-finish`.
- Son durum: HEAD `0b995dd`, çalışma ağacı temiz. Advisor KAPALI. Migration'lar hâlâ `spendgate_dev`'e uygulanmadı (ADR-0006 provası `/slice-finish` 4a).

**Düzeltme 1: test kökü tanıma (SG7, ADR-0016 §9–§10).**
- Bulgu: `scripts/check-trust-roots.mjs:48` test kökünü yalnız dosya baytlarının SHA-256'sıyla tanır (`digest === testPin`). Açılış denetimi `loadPinnedRoots` (`src/server/einvoice/signature/roots.ts:15-31`) test kökünü hiç aramaz. Test kökü DER olarak, CRLF satır sonlarıyla ya da başka adla `roots/`'a eklenip `ROOTS.sha256`'ya yazılırsa `check` geçer ve API açılır. Repodaki test yaprak anahtarlarıyla imzalanan her belge VALID/PRODUCTION olur. Mevcut test (`tests/check-trust-roots.test.ts:65-73`) yalnız bayt kopyasını dener.
- Karar: `check-trust-roots.mjs` ve `roots.ts` aynı kuralı uygular. `roots/` içindeki her sertifika, `tests/fixtures/einvoice/signing/` altındaki bütün test sertifikalarıyla (kökler ve ara sertifikalar; bugün 13 `.pem`) iki yoldan karşılaştırılır: `X509Certificate.fingerprint256` ve SubjectPublicKeyInfo özeti (aynı anahtarla yeniden düzenlenmiş sertifikayı da yakalar). Eşleşme `check`'i düşürür, açılışı reddeder.
- **Açık tasarım noktası (yeni oturum çözer):** imajda `tests/` yoktur (`.dockerignore`; E5'te doğrulandı). Açılış denetimi fixture'ları okuyamaz. Öneri: test sertifikalarının parmak izi ve SPKI özetleri repoda bir listede tutulur (ör. `src/server/einvoice/signature/test-certs.sha256`). Dockerfile bu listeyi `test-root.sha256` gibi `runtime` ve `ops` aşamalarına kopyalar (`Dockerfile:40,64` deseni; `tests/compose.test.ts`'e beklenti). `check-trust-roots` listenin fixture'lardan yeniden hesaplanan değerlerle birebir aynı olduğunu da denetler; liste eksik ya da fazlaysa düşer. SIGNATURE_TEST_ROOT_FILE ile eklenen test kökü bu kuraldan etkilenmez: o, pinli listeye değil test güvenine girer.
- Testler: aynı test kökü DER, PEM, CRLF satır sonlu PEM ve farklı dosya adıyla `roots/`'a eklenir (ROOTS.sha256 doğru özetle). Her biri `check-trust-roots`'u ve `loadPinnedRoots`'u düşürür. Bir test ara sertifikasıyla (`test-ec-sub.pem`) ve `test-ec-root.pem` ile de denenir. Gerçek 26 kökün hiçbiri eşleşmez (mevcut `check` yeşil kalır).

**Düzeltme 2: `after.signature` eksiği (SG4, ADR-0016 §4).**
- Bulgu: `src/server/document-store.ts:245` (`gate.kind === "PARSE_FAILED"` → `insertParseFailed(db, base, { cause: gate.cause })`) ve `:297` (`PERSIST_REJECTED`) imza audit'ini geçirmez. Örnek: eşlenen (MAPPED) ama Zod sözleşmesini geçemeyen imzalı XML; `cbc:IssueDate` `2026-02-30` (`map.ts:81` yalnız kırpar, `invoiceDate` `z.iso.date()`, `src/contracts/documents.ts:92`). Satırda `signature_status` yazılı, audit'te `after.signature` yoktur. `signatureOf` (`src/server/signature-view.ts`) kod bulamaz; INVALID `STRUCTURE` olur. Kurcalanmış belge "Profile uymuyor" görünür ve `DIGEST_MISMATCH` kodu çıkmaz.
- Karar: iki yol da `xml?.signature?.audit`'i `detail`'e katarak yazar (`insertParseFailed`'in mevcut PARSE_FAILED-XML yolundaki `signature` deseni, `document-store.ts:222-223`).
- Testler (Vitest, `tests/einvoice-signature-upload.test.ts` ya da `-view`): (a) test köküyle imzalı, IssueDate'i imkânsız XML → PARSE_FAILED, `signature_status` yazılı, audit `after.signature` taşır. Dikkat: IssueDate okunamadığında SG2 aralık denetimi atlanır (`judgeSignature`), imza VALID kalabilir. (b) imzadan sonra kurcalanmış ve PARSE_FAILED'a düşen XML → audit `causes: ["DIGEST_MISMATCH"]`, detay `noteGroup: "TAMPERED"`. Arayüz: E2E ya da detay testi doğru grubu gösterir. **Yeni oturumun kararı:** PARSE_FAILED satırında kapıda hem `labels.reason.PARSE_FAILED.note` hem `SignatureNote` görünür. Bugünkü `pane.tsx` yalnız SIGNATURE_INVALID'de genel notu gizler. İkisinin birlikte görünmesi kabul edilebilir (iki ayrı sorun), ama E2E bunu açıkça sabitlemeli. PERSIST_REJECTED'ı tetiklemek zordur; yolun kod düzeyinde aynı yardımcıyı kullandığı gösterilir ya da mevcut PERSIST_REJECTED testi (varsa) genişletilir.

**Düzeltme 3: Masa sıralaması (DESIGN §6.5).**
- Bulgu: `src/client/screens/desk/desk-model.ts:23-36` `GROUP_ORDER`'da `SIGNATURE_INVALID` yok. `indexOf` -1 döndürür (`:49`), bu satırlar düzeltilebilir gruplardan (`DUPLICATE_CONFLICT`, `ARITHMETIC_MISMATCH`) önce sıralanır. `reasonOf` (`:146-155`) de bu sebebi karşılamaz.
- Karar: `SIGNATURE_INVALID` `PARSE_FAILED`'ın hemen arkasına eklenir. `reasonOf` incelenir, gerekirse karşılanır. Test: desk-model birim testi (mevcut sıralama testinin deseni).

#### DUR #3 düzeltmeleri uygulaması (2026-12-21)

- **Ürün sahibi kararları (oturum açılışı):** test sertifika listesi `signing/` altındaki 13 `.pem`'in hepsini taşır (7'si yaprak; devir notu "kökler ve ara sertifikalar" diyordu). `test-certs.sha256` runtime ve ops aşamalarına kopyalanır. PARSE_FAILED satırında kapıda iki not birlikte görünür. `document-store.ts` (299 satır) 300'ü geçecekse önce bölünür.
- **Düzeltme 1 kırmızı kanıtı (#60).** `tests/check-trust-roots.test.ts` yedi kılık (aynı test kökü başka adla PEM, DER, CRLF PEM; aynı anahtarla yeniden imzalanmış kök, yani son imza baytı çevrilmiş DER: farklı parmak izi, aynı SPKI; `test-ec-root.pem`; ara `test-ec-sub.pem`; yaprak `test-leaf-rsa.pem`), liste eşitliği (yok, eksik, fazla, farklı özet) ve `compose.test.ts`'te iki aşamada `COPY …test-certs.sha256`. Liste dosyası henüz yokken ilk koşu yalnız `ENOENT` verdi (açığı kanıtlamaz). Liste (veri) yazıldıktan sonra uygulamadan önce: 21 başarısız, 22 geçti. Açığın kendisi: DER ve yeniden imzalı varyantta `check-trust-roots` **0 ile çıktı** (`expected +0 to be 1`), `loadPinnedRoots` yedi kılığın hiçbirinde **hata atmadı**. Bayt kopyası eski iletiyle düştü.
- **Uygulama.** `test-certs.sha256` satırı `<sertifika DER SHA-256> <SPKI DER SHA-256>  <ad>`. `check-trust-roots.mjs` listeyi fixture'lardan yeniden hesaplar (eksik, fazla, farklı satır düşer); `roots/` içindeki her sertifikanın iki özetini listeyle karşılaştırır. Eski `test-root.sha256` bayt karşılaştırması kalktı (yeni kural onu kapsar); `test-root.sha256` yalnız `SIGNATURE_TEST_ROOT_FILE` için kalır. `loadPinnedRoots(dir, testCerts)` aynı kuralı açılışta uygular. Dockerfile iki aşamada listeyi kopyalar. ADR-0016 §10 (Proposed), PRODUCT SG7, RUNBOOK kök yenileme adımı 3 ve `SOURCE.md` güncellendi. Sonra: dört ilgili dosya 59/59, `check-trust-roots: OK (26 pinned certificates, 13 test certificates)`.

## C3 — doğrulayıcı çekirdeği (2026-12-20)

- **Dosyalar** (`src/server/einvoice/signature/`): `asn1.ts` (DER: keyUsage bitleri, basicConstraints CA/pathLen, konu CN/serialNumber; Node `X509Certificate.keyUsage` EKU döndürür, pathLen vermez), `chain.ts` (§2 yol doğrulaması, imza anında), `algorithms.ts` (§3 izin listesi; ECDSA, `rsa-sha384` ve SHA-384 Node `crypto` ile kaydedilir; xml-crypto tabloları tamamen değiştirilir, SHA-1 kaydı kalmaz), `dom.ts` (xmldom katı ayrıştırma, üst düzey imza, Id sayımı), `xades.ts` (profil, SigningCertificate, kripto, zaman), `verify.ts` (e-Fatura sarmalayıcısı: `safeParseXml` → sabit yuva → `URI=""` referansının UBL `Invoice` kökü), `roots.ts` (açılış denetimi), `roots/` + `ROOTS.sha256`, `test-root.sha256`. Planlanan `ecdsa.ts` adı `algorithms.ts` oldu (yalnız ECDSA değil, izin listesinin tamamı).
- **Kodlar.** INVALID: `PARSER`, `PROFILE`, `WRAPPING`, `SIGNING_TIME`, `SIGNING_CERTIFICATE`, `WEAK_ALGORITHM`, `DIGEST_MISMATCH`, `SIGNATURE_MISMATCH`. UNTRUSTED: `NO_PATH`, `CERT_TIME`, `NOT_CA`, `PATH_LENGTH`, `KEY_USAGE`, `LEAF_IS_CA`. Beklenmeyen bir kütüphane hatası INVALID `PROFILE`'dır (kapalı başarısızlık; 500 olmaz).
- **ADR-0016 taslağına iki netleştirme** (Proposed): ofsetsiz SigningTime INVALID'dir; IssuerSerial'den yalnız seri numarası karşılaştırılır (CertDigest yaprağı bayt düzeyinde bağlar), yaprak anahtar türü imza yöntemiyle eşleşir, keyUsage uzantısı olmayan yaprak UNTRUSTED'dır.
- **Testler:** `tests/einvoice-signature-core.test.ts` (11; gerçek kök kanıtı `4_KULLANICI_ACMA` → VALID/PRODUCTION, `1_TEMEL_FATURA` → INVALID `DIGEST_MISMATCH`), `tests/einvoice-signature.test.ts` (24; AC23.1–AC23.5, ECDSA P-384, altı UNTRUSTED kodu, zaman ve algoritma), `tests/check-trust-roots.test.ts` (8; AC23.8 ve açılış denetimi). Testler uygulamayla aynı oturumda yazıldı; çekirdek dosyalarının ilk taslağı testlerden önce yazıldığı için "önce kırmızı" sırası bu commit'te tam izlenmedi (yalnız metin kuralı). İlk koşuda tümü yeşildi; testlerin boş geçmediğini her negatif varyantın kendine özgü bir kod döndürmesi ve aynı belgenin kökü depoya eklenince VALID olması gösterir.
- **Bilinen boşluk:** `WRAPPING` kodu (`URI=""` referansının kökü `Invoice` değil) profil denetimleri yüzünden testte tetiklenemiyor; savunma derinliği olarak durur. SigningTime–IssueDate aralığı (§1, `src/domain/einvoice-signature.ts`) C4'te, kapıyla birlikte gelir.
- **N-notu (bayt kopyası istisnası, Dilim 15 N12 deseni):** 26 kök `~/spendgate-kaynak/imza-20261219/kamusm-kok/`'tan, `4_KULLANICI_ACMA.xml` `e-FaturaPaketi/xml/`'den `cp` ile alındı; kaynak `SHA256SUMS`'a karşı 26/26 ve 1/1 OK. Test PKI (13 sertifika + 2 yaprak anahtarı) scratchpad'de `openssl` ile üretildi ve scratchpad'deki `SHA256SUMS`'a karşı 15/15 OK denetlenerek `cp` ile alındı; kaynak ve kapsam `tests/fixtures/einvoice/SOURCE.md` "İmza doğrulaması". `ROOTS.sha256` ve `test-root.sha256` Write ile yazıldı. Biome biçim farkları Edit ile uygulandı.
- Kontrol noktası #2 onaylandı (2026-12-20); sıradaki iş yukarıdaki "Devam noktası (2026-12-20, C3 sonrası)".
