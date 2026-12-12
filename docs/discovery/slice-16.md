# Dilim 16 — Keşif ve Ön Koşul Kanıtı

Dal: `slice/16-einvoice-ettn-preview`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; dilim içinde tamamlanacak kanıt `| KALAN: <adım>` ile yazılır.
Kaynak kökü (repo dışı): `~/spendgate-kaynak/gib-20261209/` (aşağıda `GIB/`, G15.1 paketi; Dilim 15 keşfindeki `SHA256SUMS` ile doğrulanmış).

## Ön koşullar

- **K16.1** KARŞILANDI: ETTN = `cbc:UUID`. `GIB/UBLTR_1.2.1_Kilavuzlar/UBLTR_1.2.1_K_çlavuzlar/BELGELER/UBL-TR Fatura - V 1.0.pdf` §2.3.7 s.12–13 (özet tablo s.8, satır 7 "UUID — Evrensel Tekil Tanımlama Numarası (ETTN)"): kardinalite "Zorunlu (1)", kullanım "GUID formatı", örnek `e093a490-dd99-11dd-ad8b-0800200c9a66`. XSD `GIB/UBLTR_1.2.1_Paketi/xsdrt/maindoc/UBL-Invoice-2.1.xsd:15` `<xsd:element ref="cbc:UUID"/>` (`minOccurs` yok → 1..1). Şematron: `GIB/e-FaturaPaketi/schematron/UBL-TR_Main_Schematron.xml:168-169` (`inv:Invoice/cbc:UUID` → `sch:extends rule="UUIDCheck"`) ve `UBL-TR_Common_Schematron.xml:225-227` `UUIDCheck`: `matches(.,'^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$')`, mesaj "Geçersiz cbc:UUID elemanı değeri. cbc:UUID elemanı UUID formatında olmalıdır." Büyük/küçük harf serbesttir, baş/son boşluk şematronda geçmez. Sayfa numaraları PDFKit metin çıkarımıyla bulundu (scratch betiği).

## Keşif ölçümleri

- **spendgate_dev XML sayımı (2026-12-12):** `SELECT count(*) FROM documents WHERE source='EINVOICE_XML'` → `0` (dağılım: yalnız `LLM`, 46 satır). **Karar: 16 öncesi XML belge yok, backfill gerekmez.**
- Son migration `drizzle/0020_documents_source_contract.sql`; journal `drizzle/meta/_journal.json:149`.

## Keşif bulguları (`file:line`)

**Yükleme ve mükerrer**
- Rota `src/server/documents.ts:88-143`: `inspectUpload` :97 → XML ise `extractEinvoice` :101 → 413/415 :102-105 → `fileHolder` 409 `DUPLICATE_FILE` :107-113 → departman :115-121 → `persistEinvoice` :127-129.
- `src/server/einvoice/extract.ts:12-24` `safeParseXml` → `mapInvoice`; `ParseFail` yakalanır :21.
- `src/server/einvoice/map.ts` (300): tipler/`ParseFail` :1-70, `Reader` :72-183, `header()` :185-211 (ProfileID, InvoiceTypeCode, ID, IssueDate, DocumentCurrencyCode, taraflar), `mapLine()` :213-262, `mapInvoice` :264-300. `cbc:UUID` hiçbir yerde okunmuyor.
- `ParseFailure.cause` (`map.ts:36-42`): `XML_MISSING_FIELD`, `XML_NUMBER`, `XML_TEXT_BOUND`, `XML_SUPPLIER_ID`, `XML_CHARGE_INDICATOR`, `XML_LINES`.
- `src/server/einvoice/persist.ts:12-26`: PARSE_FAILED → `persistXmlParseFailed` (einvoice kolonları yok); `extraction === null` → `persistXmlUnsupported`; aksi `persistExtraction`.
- `src/server/document-store.ts` (252): `EinvoiceColumns` :86-90, `insertDocument` :115-134, `insertWithoutFields` :164-179, `persistExtraction` :200-252. Yarış yedeği `withDuplicateFallback(...)` :216 yalnız varsayılan `[DUPLICATE_KEY_INDEX]` ile çalışır; başka unique ihlali :242-251'de `PERSIST_REJECTED` → `PARSE_FAILED` olur.
- `src/server/duplicate-key.ts` (80): `DUPLICATE_KEY_INDEX` :8, `FILE_SHA_INDEX` :10, `keyTaken` :13-32, `fileHolder` :35-52, `isUniqueViolation` :55-61, `withDuplicateFallback` :68-78, `KEY_AND_FILE_INDEXES` :80 (tek kullanım `document-correct.ts:101`).
- Domain kapısı `src/domain/document.ts:178-184` `applyDuplicateGate(reason, taken)`.
- Index'ler `src/db/schema-documents.ts:150-152` (D1, `drizzle/0002_duplicate_key.sql:31`) ve :154-158 (sha, `drizzle/0010_document_file.sql:5`). Kısıt deseni `schema-documents.ts:126-148`, `0020` satır 3-10.
- F2 XML'de: `tests/einvoice-upload.test.ts:236` "the same XML file again while live → 409 DUPLICATE_FILE before any write" (E5).

**Düzeltme (#72)**
- `src/server/document-correct.ts` (103): `diffFields` :55, `lockedFields` :56 (XML'de yalnız `departmentId`, `domain/document.ts:210-213`), `validateExtraction` :69-72, `keyTaken`/`fileHolder` :74-78, `corrected` :81, `manuallyCorrected: doc.manuallyCorrected || (reason === null && corrected)` :93. Departman değişikliği `changes`'e girer → XML belge `manually_corrected = true` alabilir (#72).
- Mevcut test `tests/einvoice-correct.test.ts:51` departman CORRECT'i `DUPLICATE_CONFLICT`'te bırakıyor (true dalı denenmemiş).

**Onaycı ve önizleme**
- `src/server/approval-store.ts:39-80` `readApproval`: `source`, `einvoice*`, `supplierName` yok. Tip `src/client/api.ts:9` (çıkarım; Zod kontratı yok). Rota `src/server/budget.ts:103`.
- `src/server/approval-view.ts:35` `loadCorrections` bütün `FIELD_CORRECTED` olaylarını verir; `approval-page.tsx:137` geçmişi `manuallyCorrected`'dan bağımsız çizer (Q2).
- `src/client/screens/preview/file-preview.tsx:53-70` XML dalı: `noPreview` + indirme bağlantısı; PDF `<object>` :79, görsel `<img>` :83.
- `src/server/document-file.ts:70-102` XML başlıkları (:91 octet-stream, :93 nosniff, :95 attachment, :31/:100 CSP sandbox); test `tests/document-file.test.ts:148`.
- Masa: `src/client/screens/desk/einvoice.tsx:12-28` `EinvoiceHead`; detay `src/server/document-read.ts:74-108` (`source`, `supplierName`, `einvoiceProfile`, `einvoiceType` :99-102).
- `src/client/ui/notice.tsx` (41): `ProblemNotice`, `ErrorNotice`, `DoneNotice`, `Loading`.
- `src/client/screens/desk/desk.tsx` (332): `act` + `useKeymap` :153-205.

**Smoke**
- `scripts/smoke.mjs` (256): proje `spendgate-smoke` :40, `COMPANY_TAX_ID=1234567890` :62, istemci `docker compose run --rm smoke` → `API = "http://api:3000"` :151, `assertNoEgress` :170-175, giriş `Origin = APP_ORIGIN` :189-203.
- `docker-compose.smoke.yml` (42): `ports: !reset []`, `networks.default.internal: true` :37-39; `smoke` servisi :23-35.
- `docker-compose.yml:49-56`: `APP_ORIGIN: http://localhost:${SPENDGATE_HTTP_PORT:-3200}`, `SMTP_HOST: mailpit`, `SMTP_PORT: "1025"`, `WORKER_ENABLED: "true"`. Mailpit :101-105, ağ içinden `http://mailpit:8025`.
- Onay linki: `budget-store.ts:185` `/approve/${token}`; işçi `absoluteApprovalText(body, appOrigin)` (`src/domain/outbox.ts:38`, `outbox-store.ts:88`) → e-postada `http://localhost:3200/approve/<token>`. İşçi turu 60 sn (#43).
- Fixture `tests/fixtures/einvoice/temel-satis.xml`: alıcı VKN `1234567890` :72, `IssueDate 2026-11-20` :16.

**Fixture'lar**
- Kök fixture'ların ETTN'i birbirinden farklı (`temel-satis` `3B1F6E2A-9C4D-4E7B-8A15-2D6C0F9E7A41`). `gib/` bayt kopyalarından altısı `F47AC10B-58CC-4372-A567-0E02B2C3D479`'u paylaşır. Varyantlar tabanın ETTN'ini devralır.

## Onaylı plan (2026-12-12)

- **Bölme (ayrı commit'ler, testler yeşilken):** `map.ts` `Reader` → `src/server/einvoice/reader.ts`; `desk.tsx` `act` + `useKeymap` → `src/client/screens/desk/desk-keys.ts`.
- **Domain:** `src/domain/ettn.ts` `normalizeEttn` (trim → Common:225 kalıbı → küçük harf).
- **Alt kodlar:** eksik/boş → `XML_MISSING_FIELD` (`field: "cbc:UUID"`); biçim dışı → `XML_ETTN_FORMAT`.
- **Karantinada `ettn`:** biçim geçerliyse her karantina sebebinde yazılır; `PARSE_FAILED`'da NULL. Gerekçe: departman CORRECT'iyle EXTRACTED olabilen belgede ETTN kapısı değeri yeniden denetler; index karantinayı kapsamaz.
- **Kapı:** `ETTN_INDEX` + `ettnTaken`; `taken = keyTaken || ettnTaken`; index ihlali D1 gibi `DUPLICATE_CONFLICT` (yükleme ve CORRECT yedek listeleri).
- **#72:** `manually_corrected` XML'de her zaman false; departman değişikliği Q2 geçmişinde görünür.
- **Onaycı yanıtı:** `source`, `einvoiceProfile`, `einvoiceType`.
- **Önizleme / uyarı / smoke / testler:** sohbetteki plan; revizyon R1 aşağıda önceliklidir.

## Ürün sahibi kararları

- **N1 — 15 dosya sınırı istisnası (~32 dosya):** Dilim 14 N6 ve Dilim 15 N1 emsali. İki pause: Pause 1 sunucu (bölme, migration, ETTN kapısı, AC16.1/16.2/16.5/16.6), Pause 2 arayüz + smoke (AC16.3/16.4, onaycı ekranı, e2e, AC16.7, PRODUCT).
- **N2 — Biçim dışı ETTN (2026-12-12):** [ADR-0010 §5] "kabul edilebilir UBL Invoice ama eşlenemez" yorumuyla `PARSE_FAILED` (`XML_ETTN_FORMAT`). Gerekçe: GİB şematronu (Common:225-227) bu biçimi reddeder. Eksik/boş ETTN §5 "zorunlu alan yok" kapsamındadır (K16.1).
- **N3 — Canlı kontrol yalnız XML ile:** PDF yüklenmez (#61, Q5); çapraz D1'in PDF yarısı fake adaptörle rota testinde.
- **N4 — #64 bu dilimde, #63 park:** #64 zincir log kanıtının parçasıdır; #63 (`pull_policy`) AC16.7 ile ilgisizdir.
- **N5 — `/advisor fable` KAPALI** (dış eleştirmen aktif).
- **N6 — Fikir issue'su:** #78 (handoff, ADR durum zinciri).

## Revizyon R1 (2026-12-12, ürün sahibi; plan onayıyla)

- **E1 (X2):** `0021` expand: `ettn uuid NULL`, `documents_ettn_xml_only`, `documents_ettn_live_idx`. `0022` contract: `documents_passed_einvoice_ettn_present`. Backfill yok (0 satır). Tek migration'da birleştirme yok.
- **E2:** `0022`'ye `documents_xml_not_manually_corrected` CHECK (`source <> 'EINVOICE_XML' OR manually_corrected = false`). Rota testi + DB testi (doğrudan UPDATE reddedilir).
- **E3:** "Canlı ETTN" testinde ETTN aynı, VKN + no farklı. Tutucu durum EXTRACTED/RESERVED/EXPIRED/POSTED parametreli; DISCARDED/REJECTED/REVERSED ve QUARANTINED engellemez. UNSUPPORTED_CONTENT ve ARITHMETIC_MISMATCH'te `ettn` yazıldığı ayrı test (`persistXmlUnsupported` dahil).
- **E4:** `gib/` dosyaları bayt kopyasıdır (Dilim 15 N12), değişmez. ETTN yüzünden beklentisi değişen test raporda "dosya:satır · eski → yeni sebep" olarak yazılır; çözüm test kurgusundadır, beklenti sessizce değişmez.
- **E5:** F2'nin XML'de çalıştığı test: `tests/einvoice-upload.test.ts:236`.
- **E6:** Önizleme DB satırından çizilir (XML yeniden ayrıştırılmaz): tedarikçi, VKN, fatura no, tarih, ETTN, senaryo/tip, Net · KDV · Brüt (+ tevkifat varsa ödenecek). Uyarı mevcut `src/client/ui/notice.tsx` üzerinden. `supplier_name`'de `<img onerror>` taşıyan varyant düz metin görünür; `img`/`iframe`/`object` = 0; `dangerouslySetInnerHTML` yok.
- **E7 (smoke):** `WORKER_ENABLED` ve `SMTP_HOST=mailpit` `docker-compose.yml:51,56` satırlarından gelir. E-postadaki link `APP_ORIGIN` (`http://localhost:3200`) taşır; istemci yalnız `/approve/<token>` yolunu alır, token'ı ayıklar ve `http://api:3000/approvals/<token>` uçlarını çağırır. APPROVE onay sayfası gibi gönderilir: `Origin: APP_ORIGIN`; H1 delinmez. Zarf 2026-11 (`IssueDate 2026-11-20`). Mailpit yoklaması 2 sn aralıkla en çok 150 sn (işçi turu 60 sn); her HTTP çağrısı 10 sn timeout.
- **E8 (PRODUCT):** Değişen satırlar §4 satır 6, Q1/Q2, F3/F4, X11. Yeni kimlikler: **EF7** ETTN mükerrer [ADR-0008 §3] [AC16.1] [ADR-0010 §5]; **EF8** TICARIFATURA uyarısı [ADR-0008 §6] [AC16.4].
- **E9:** `DUPLICATE_CONFLICT` audit'i çakışan anahtarı taşır: `after.duplicateKey` = `D1` | `ETTN`.

## Kırmızı rapor — Pause 1 (2026-12-12, uygulamadan önce)

Kırmızı testler commit'lenmedi (pre-commit tam kapıdır); `src/domain/ettn.ts` bu koşuda "not implemented" fırlatan bir saplamaydı, böylece dosya yüklenip her test ayrı sayıldı.

| Dosya | Başarısız / toplam | İlk hata |
|---|---|---|
| `tests/einvoice-ettn.test.ts` (yeni) | 28 / 32 | `normalizeEttn` "3B1F… → canonical lower case" → `Error: normalizeEttn: not implemented` |
| `tests/einvoice-correct.test.ts` | 2 / 9 | "re-runs the ETTN gate…" → `expected null to be 'DUPLICATE_CONFLICT'` |
| `tests/einvoice-gate-parity.test.ts` (yeni) | 2 / 20 | "a PDF read first blocks the XML…" → `expected undefined to be 'D1'` (E9 audit alanı yok) |
| `tests/einvoice-oracle.test.ts` (varyantlar eklenince) | 4 / 73 | `ettn-bos` → `["Geçersiz cbc:UUID elemanı değeri. cbc:UUID elemanı UUID formatında olmalıdır."]`; `oracle-expected.ts`'e `svrl:text` ile girdi |

- Baştan yeşil olanlar ve nedeni: `einvoice-ettn` içindeki 4 "holder DISCARDED/REJECTED/REVERSED/QUARANTINED does not block" testi (ETTN anahtarı yokken engel de yoktu; gerilememe bekçisi). `einvoice-gate-parity` içindeki 18 eşitlik testi: kapı Dilim 15'ten beri tek; AC16.6 bunun kanıtıdır, davranış değişikliği değildir.
- Yeşil (uygulamadan sonra): üç dosya 61/61; tüm vitest 1085 geçti, 1 kayıtlı atlama; `npm run test:e2e` 41 geçti, 1 kayıtlı atlama.

### E4 — ETTN yüzünden davranışı değişen eski testler

| Dosya:satır | Eski → yeni | Çözüm (test kurgusu; beklenti değişmedi) |
|---|---|---|
| `tests/einvoice-map.test.ts:40` | başlık nesnesi `{profile, type, supplierName}` → `+ ettn` | beklentiye yeni alan eklendi (`3b1f…` küçük harf); sonuç aynı |
| `tests/einvoice-upload.test.ts:92` (`ek-bedel-sifir`) | EXTRACTED → QUARANTINED (DUPLICATE_CONFLICT, ETTN): temel-satis :52'de canlı | varyanta `withKeys(…, { ettn: freshEttn() })` |
| `tests/einvoice-upload.test.ts:249` (`hassasiyet-sinirda`) | EXTRACTED → QUARANTINED (DUPLICATE_CONFLICT, ETTN) | aynı |
| `tests/einvoice-correct.test.ts:36` (`temelNo`) | ikinci testin ilk yüklemesi EXTRACTED → DUPLICATE_CONFLICT (ETTN), test bunu doğrulamıyordu | `temelNo` her kopyaya ayrı ETTN verir |

## Pause 1 bulguları

- **N7 — `0022` contract, ETTN'siz geçmiş XML satırı taşıyan veritabanında düşer.** `spendgate_dev`'de 0 satır (ölçüldü, backfill kararı geçerli). `spendgate_test`'te Dilim 15 test koşularından kalan 8 XML satırı (5 EXTRACTED, 3 DISCARDED) vardı; migration `documents_passed_einvoice_ettn_present` ihlaliyle geri alındı (`__drizzle_migrations` 21'de kaldı). Test veritabanı, suite'lerin `truncateTestTables` ile yaptığı gibi `TRUNCATE "documents" CASCADE` ile boşaltıldı (yalnız `spendgate_test`). CI her koşuda boş veritabanıyla başlar. Canlı kontrol öncesi prova `spendgate_dev_copy` üzerinde koşar (ADR-0006).
- **E9 ayrıntısı:** `after.duplicateKey` değerleri `D1` | `ETTN` | `FILE`. `FILE`, düzeltmede dosyanın canlı ikizi yüzünden karantina (Dilim 9 davranışı) içindir; yükleme yolunda dosya ikizi 409 `DUPLICATE_FILE` olduğu için `FILE` yazılmaz. Birden çok anahtar tutuluyorsa öncelik D1 → ETTN → FILE.
- **Alt kod alanı:** `field: "UUID"` (mevcut desen yerel adı yazar: `ProfileID`, `TaxTypeCode`). `XML_ETTN_FORMAT` audit'e §11 sınırıyla `head` (ilk 64 karakter) ve `length` yazar.
- **Şematron:** `ettn-eksik` şematrondan geçer; UUID'nin varlığını yalnız XSD (1..1) arar. `ettn-bosluklu` şematrondan geçmez ama SpendGate kırpar (madde 10); sapma `SOURCE.md`'de yazılı.
- **Dosya satırları (Pause 1 sonu):** bkz. aşağı.

## Revizyon R2 (2026-12-12, ürün sahibi; Pause 1 onayıyla)

- **N7 kabul:** `0022` ETTN'siz geçmiş XML satırında açıkça düşer; dev 0, CI/livecheck boş, v2 yedeğinde XML yok.
- **P1:** `after.duplicateKey` hiçbir ADR/AC'ye bağlı değil → #79 (idea); davranış PRODUCT §8 ekinde `[#79]`, §5'te değil.
- **P2:** EF7 normalleştirmeyi söyler (kırpma, küçük harf, harf farkı aynı anahtar, biçim dışı → PARSE_FAILED, N2).
- **P3:** E6 aynen (DB satırı, Net (bütçe esası) · KDV · Brüt (+ ödenecek), `ui/notice.tsx`, `<img onerror>` düz metin).
- **P4:** canlı kontrol dört XML dosyasıyla: `temel-satis.xml`, `ticari-satis-iskonto.xml`, `temel-satis-ettn-ikiz.xml` (yeni; yalnız `ID` farklı), `xml-stylesheet.xml`.
- **P5:** ADR-0006 provası canlı kontrol listesinden önce; PR gövdesinde `Closes #72`, `Closes #64`.

## Kırmızı rapor — Pause 2 (2026-12-12)

| Dosya | Başarısız / toplam | İlk hata |
|---|---|---|
| `e2e/einvoice-upload.spec.ts` (ekran + `ui` stash'te, i18n yerinde) | 4 / 11 | "XML → EXTRACTED…" → `getByRole('region', { name: 'e-Fatura alanları' })` `element(s) not found` |
| aynı, i18n de stash'te (ilk koşu) | 4 / 11 | `TypeError: Cannot read properties of undefined (reading 'label')`; davranışı ölçmediği için ikinci koşu esas |
| `tests/smoke.test.ts` | 0 / 10 | **Kırmızı koşulmadı:** `smoke-chain.mjs` testten önce yazıldı (sapma). Kanıt gerçek koşudur: `npm run smoke` yeşil, zincir log'u aşağıda |
| `tests/einvoice-oracle.test.ts` | 0 / 75 | yeni `tedarikci-adi-html` ve `temel-satis-ettn-ikiz.xml` şematrondan geçer; beklenen-başarısız yok |

- Baştan yeşil: e2e'de 7 test (Slice 15 davranışı + `dangerouslySetInnerHTML` bekçisi; kod tabanında zaten yoktu).
- Yeşil (uygulamadan sonra): e2e dosyası 11/11; `npm run check` 1091 geçti, 1 kayıtlı atlama; `npm run test:e2e` 45 geçti, 1 kayıtlı atlama.

### AC16.7 smoke zinciri (gerçek koşu, `npm run smoke`, exit 0)

```
smoke: GET /desk without a cookie 401
smoke: POST /auth/login 200 with a session cookie
smoke: POST /admin/departments 201
smoke: POST /admin/users 201 (OPERATOR)
smoke: PUT /envelopes 200 (2026-11)
smoke: POST /documents 201 EXTRACTED source=EINVOICE_XML
smoke: SUBMIT 200 RESERVED
smoke: approval e-mail in Mailpit after 56213 ms
smoke: APPROVE 200 POSTED
smoke: second APPROVE 410
smoke: no LLM extraction attempt in the API log
smoke: OK
```

- LLM çağrılmadı kanıtı iki katmanlı: ağ `internal` (`assertNoEgress`) ve API log'unda `llm.extract` satırı yok (Anthropic adaptörü her başarısız çağrıyı bu adla yazar; dış yol olmadığından her çağrı başarısız olurdu).
- #64: `GET /desk without a cookie 401` satırı eklendi. #63 park (N4).

### ADR-0006 provası (2026-12-12)

- `createdb spendgate_dev_copy` → `pg_dump --format=custom spendgate_dev | pg_restore` → kopyada `__drizzle_migrations` 21, XML belge 0 → kopyaya `db:migrate` → 23; `documents_ettn_xml_only`, `documents_passed_einvoice_ettn_present`, `documents_xml_not_manually_corrected`, `documents_ettn_live_idx` mevcut.
- `spendgate_dev`: 21 → `db:migrate` → `db:check` "migration gate: database matches the journal"; son kayıt `23 | 24632423d066…cf3e | 1797104889648`. `dropdb spendgate_dev_copy`.

### `/slice-finish` kapıları (2026-12-12)

- gate-runner: `npm run check` PASS (vitest 1091 geçti, 1 kayıtlı atlama); `npm run test:e2e` PASS (45 geçti, 1 atlama); `check-skips --changed main` "7 changed test file(s) ran and passed".
- adversarial-reviewer: **CLEAN** (BLOCKER/HIGH-RISK yok). NIT'ler:
  - NIT 1: alanları yazılmamış TICARIFATURA'da (EF4 karantinası) Masa uyarısı yoktu; EF8 ihlali. Düzeltildi: kırmızı e2e "AC16.4: the warning shows on a TICARIFATURA whose fields were not written" 1/1 düştü (`element(s) not found`), düzeltme sonrası dosya 12/12.
  - NIT 2: ETTN'siz Dilim 15 XML karantina satırı departman CORRECT'iyle EXTRACTED'a geçerse 23514 → 500; bugün erişilemez (dev 0 XML) → #80.
  - NIT 3: `smoke.test.ts` kırmızı koşulmadı (yukarıda sapma).
- gate-runner gözlemi: e2e log'unda React `<p>` iç içe uyarısı; Pause 1 log'unda da aynı sayıda (12), dilim öncesi → mevcut #30.

### İlk deneme (dev sunucusu, 2026-12-12) — başarısız

- `temel-satis.xml` dev sunucusunda (`LLM_ADAPTER=fake npm run dev:server` + `npm run dev:client`) **QUARANTINED · UNSUPPORTED_CONTENT** oldu (beklenen EXTRACTED). Satır `58dc0ed7-d6ac-453e-af3b-3ca9ff228f76`; audit 115 `{"causes":[{"cause":"RECIPIENT_UNCONFIGURED","value":"1234567890"}]}`. Fatura no ve ETTN doğru okunmuştu; fixture'ın alıcısı beklenen değer.
- **Sebep (ortam):** sunucu `COMPANY_TAX_ID` olmadan açıldı. `src/domain/einvoice-gate.ts:110` undefined'da `RECIPIENT_UNCONFIGURED` verir (AC15.10; `env.ts:38`, `:149` yalnız production'da zorunlu). Dev sunucusu `.env` yüklemez: `src/server/index.ts:17` `loadEnv(process.env)`; `src/` altında `dotenv`/`loadEnvFile` yok. Canlı kontrol listesi repoda olmayan `npm run dev` komutunu yazmıştı ve Dilim 15 N3'ün livecheck emsalini (`docs/discovery/slice-15.md:25`, `:139`) atlamıştı.
- Aynı turda `ticari-satis-iskonto.xml` de yüklendi (satır `31cf348f-d8c6-476f-9c53-3f2c5c75af49`, aynı sebeple karantina, audit 116); TICARIFATURA uyarısı ve tutarlar beklendiği gibi göründü. Ürün sahibi uyarıyı bu ikinci dosyada gördü; ilk dosya için ayrıca kontrole gerek yok. Kod tarafında da uyarı yalnız `einvoiceProfile === "TICARIFATURA"` iken çizilir (`src/client/screens/preview/einvoice-preview.tsx` `TicariNotice`); `58dc0ed7` satırı `TEMELFATURA`'dır.
- Karantinadaki iki satır (`58dc0ed7-…`, `31cf348f-…`) `spendgate_dev`'de kalıyor; canlı index'e ve D1'e girmezler (tek çıkışları DISCARD).
- **Ders:** canlı kontrol listesi, komutları ve ortam değerlerini (burada `COMPANY_TAX_ID`, port, `APP_ORIGIN`) doğrulamadan yazılmaz. İkinci liste `npm run smoke -- --livecheck up --port 3300` yığınına göre, `docker compose config` ile çözülmüş değerlerle yazıldı (`NODE_ENV=production`, `APP_ORIGIN=http://localhost:3300`, `COMPANY_TAX_ID=1234567890`, `WORKER_ENABLED=true`, `SMTP_HOST=mailpit`; 3200 yerel `spendgate` yığınında dolu).

### Revizyon R3 — DUPLICATE_CONFLICT açıklaması (2026-12-13, ürün sahibi kararı B)

- Bulgu: canlı kontrol listesi (c) için "Aynı VKN ve fatura no…" açıklamasını beklemişti; yanlıştı. `src/client/screens/desk/pane.tsx:198` açıklamayı `xml && editing`'de gizler; XML DUPLICATE_CONFLICT her zaman departman düzeltmesine açık olduğundan ETTN çakışmasında hiç açıklama yoktu.
- Karar B: LLM yolunda genel metin (VKN + no ya da ETTN) ve mevcut "düzeltin" cümlesi; XML DUPLICATE_CONFLICT için ayrı metin, "XML kaydı düzeltilemez." satırıyla birlikte görünür. Kapsam yalnız DUPLICATE_CONFLICT; XML ARITHMETIC_MISMATCH açıklaması gizli kalır → #84.
- Kırmızı:

| Dosya | Başarısız / toplam | İlk hata |
|---|---|---|
| `e2e/duplicates.spec.ts` (beklenti sözlükten sabit yeni genel metne) + `e2e/einvoice-upload.spec.ts` (yeni: ETTN ikizi XML metni) | 2 / 14 | `duplicates.spec.ts:8` → `getByText('Aynı fatura başka canlı bir belgede: … AI yanlış okuduysa düzeltin.')` `element(s) not found` |

- Yeşil: aynı iki dosya + `i18n.spec.ts` 16/16.
- **R3.1 (2026-12-13):** XML metninin ikinci cümlesi ("diğer belge elden çıkarılırsa Kaydet kapıyı yeniden çalıştırır") davranışla uyuşmuyordu: Kaydet yalnız değişiklik varken açılır (`pane.tsx` `canSave` → `dirty`), XML'de yalnız departman değişebilir. Metin değişti, davranış değişmedi: "…diğer belge elden çıkarıldıysa bu belgeyi de elden çıkarıp dosyayı yeniden yükleyin." / EN "…if the other document was discarded, discard this one too and upload the file again." Kırmızı: `e2e/einvoice-upload.spec.ts` 1 / 13 → "AC16.1: an ETTN twin…" `getByText('… dosyayı yeniden yükleyin.')` `element(s) not found`. Canlı kontrolde (c) 3. adım (departman Facilities → EXTRACTED) madde 13'ün kanıtı olarak kalır.

### Gözlenen tuhaflıklar (PR gövdesine)

- #30: React iç içe `<p>` uyarısı (dilim öncesi; e2e log'unda Pause 1 ile aynı sayıda).
- #79: `after.duplicateKey` hiçbir ADR/AC'ye bağlı değil (P1).
- #80: ETTN'siz Dilim 15 XML karantina satırı departman CORRECT'iyle EXTRACTED'a geçerse 23514 → 500 (reviewer NIT 2).
- #81: UNSUPPORTED_CONTENT açıklaması XML alıcı sebebinde de "TRY dışı para birimi / KDV oranı" diyor (Dilim 15'ten).
- #83: onaycının düzeltme geçmişi departman değişikliğini `— · —` gösteriyor; eski/yeni ad görünmeli (Q2, #72).
- #84: XML ARITHMETIC_MISMATCH Masa'da açıklama göstermiyor (`pane.tsx:198`).
- #82: `/slice-finish` canlı kontrol listesi ortamını (yığın, env, başlatma komutları) söylemiyor; e-Fatura canlı kontrolü livecheck yığınında.
- Ayrıca: imaj commit SHA'sı taşımıyor (Dockerfile `COPY . .`, LABEL/ARG yok); canlı kontrolde kaynak, temiz ağaç + HEAD + imaj zamanı + imajdaki `drizzle/` ile kanıtlanır.

### Dosya sayısı

- N1 ~32 onaylıydı; dal sonunda 45 dosya (3'ü `drizzle/meta` üretimi). Aşım: Pause 1 bölmeleri (`reader.ts`, `desk-keys.ts`), `keys.ts` (350 sınırı), `einvoice-preview.tsx/.css` (Masa ve onaycı ortak), `smoke-chain.mjs` (`smoke.mjs` 350'ye yaklaşıyordu), `temel-satis-ettn-ikiz.xml` (P4).

### Dosya satırları (Pause 1 sonu)

- `map.ts` 187, `reader.ts` 149, `document-store.ts` 264, `duplicate-key.ts` 135, `schema-documents.ts` 228, `synthetic.ts` 320, `einvoice-ettn.test.ts` 269.
- Pause 2 sonu: `smoke.mjs` 261, `smoke-chain.mjs` 156, `pane.tsx` 271, `einvoice-preview.tsx` 111, `approval-page.tsx` 184, `synthetic.ts` 333, `e2e/einvoice-upload.spec.ts` 214.
