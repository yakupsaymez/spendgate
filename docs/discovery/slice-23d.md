# Dilim 23D — Keşif, Ön Koşul Kanıtı ve Onaylı Plan

Dal: `slice/23d-ui-notes`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2026-12-22'de `main` (`cb167d7`) üzerinde, `0 diff` iken yapıldı. Plan r2, dış eleştirmen incelemesinden sonra ürün sahibince onaylandı. AC metinleri `docs/ROADMAP.md` "Dilim 23D" bölümündedir. Bu dosya, planın geçerli tek hâlidir; satır numaraları `cb167d7` içindir.

## Bağlam
Masa ve onaycı ekranlarında altı bilinen açık var (#83, #84, #81, #139, #30, #136): yanlış ya da eksik karantina notları, XML belgede AI ifadeleri, onaycıda `— · —` görünen departman düzeltmesi ve geçersiz DOM iç içeliği. Mühürden (Dilim 24) önce kapanırlar (ADR-0017 §1).

## Yasaklar (bütün dilim boyunca)
- Üretim yığınına, compose project `spendgate`'e ve 3200 portuna dokunulmaz; oraya hiçbir docker/compose komutu ya da istek gönderilmez.
- `.env` okunmaz. Migration, şema ve audit biçimi değişmez. `screens.css` 0 diff. Savak tasarımı kapsam dışıdır.
- Canlı kontrol onayından önce push yok.

## Ürün sahibi kararları (yeniden sorulmaz)
1. PDF'te UNSUPPORTED_CONTENT sebepleri saklı alanlardan hesaplanır (para birimi, satır KDV oranı, satır tevkifat oranı).
2. Düzeltme geçmişinde departmanın bugünkü adı görünür; arşivliyse mevcut "(arşivli)" işaretiyle.
3. XML belgede kalan iki AI ifadesi kapsamdadır: `noFields` satırı (`pane.tsx:224`; alanı saklanmamış UNSUPPORTED_CONTENT ve SIGNATURE_INVALID dahil) ve "AI okudu · elle düzeltilen" başlığı (`pane.tsx:270`). Mevcut AC'lerin dışındaki kısım AC23D.7 olur.
4. Canlıda gösterilemeyen PDF durumlarında e2e kanıtı yeterlidir.
5. #140 ve #159 Dilim 24'ten önce, #151 Dilim 24'te ele alınır. CI'daki Node 20 uyarısı ayrı issue'dur. Hiçbiri 23D'de değildir.

r1 incelemesinde (2026-12-22) eklenenler:

6. 18 dosya kabul edildi; mekanik import değişikliği ayrı sayılır.
7. Masa'nın düzeltme listesi ve Geçmiş'inde "(arşivli)" işaretinin eksikliği (`docs/DESIGN.md:417`): issue, v3 sonrası; 23D'de değişmez.
8. XML ARITHMETIC_MISMATCH'te hangi kontrolün tutmadığının görünmemesi: issue, v3 sonrası; 23D'de değişmez.
9. #161, #162'nin kopyasıdır; ürün sahibinin işidir (kapalı).
10. Ek 1 taslakları ve Ek 2 metinleri kabul edildi.
11. ROADMAP yaması `var/reports/23d/roadmap-ac23d7.patch` dosyasındadır; ürün sahibi uygular. Uygulama yeni oturumda C1 ile başlar.

## Ön koşullar
Girdi ön koşulu: yok (`docs/ROADMAP.md:389`).
- **K23D.1** KARŞILANDI: `screens.css`'e dokunmak gerekmez; `<p className="fx-sum">` → `<div className="fx-sum">` yeter. Ölçüm: `.fx-sum` yalnız `margin-top` verir (`screens.css:511`); `p` kenar boşluğu zaten sıfırlanır (`base.css` reset), `div`'inki de 0'dır; `.pn-body p + p` ve `p + .notice` (`screens.css:401-402`) eşleşmez, çünkü öğenin önündeki kardeş `div.eq`, arkasındaki `details`'tır ve notice kutunun içinde ilk çocuktur; `Stop` bir `span`'dır (`marks.tsx:51-58`). Ekran kanıtı (C2, 2026-12-22): geçersiz alanlı düzeltme formunun düzeltme öncesi ve sonrası görüntüleri TR ve EN'de bayt bayt aynıdır (SHA-256: `ac23d5-tr.png` `28af47f9…e91d91`, `ac23d5-en.png` `ca8bfbe4…561168`; `var/reports/23d/once/` ve `sonra/`).

## Plan (35 satır sınırı)
1. **Dal:** `slice/23d-ui-notes`. Şema, migration, audit biçimi, `screens.css`: 0 diff.
2. **Eleştirmen bulguları:** hepsi doğrulandı. Konumlar: `approval-view.ts:42,14-15,61-62`; `pane.tsx:212,217-219,224,270`; `einvoice-signature.spec.ts:184`; `documents.spec.ts:82-99`; `smoke.mjs:62`; `seed-production.ts:40`.
3. **a) Yol doğru, daha kısası yok:** XML'de CORRECT yalnız ARITHMETIC ve DUPLICATE'te açıktır (`domain/document.ts:188-197`); aritmetik departmanla düzelmez. `tests/einvoice-correct.test.ts:141-171` aynı zinciri onaycıya kadar koşar.
4. **a) Gerekenler:** departman "Canlı A" ve "Canlı B"; yalnız "Canlı B" için 2026-11 zarfı (net 1.636,50 ₺; limit 10.000 ₺).
5. **b)** Yedi XML bellekte üretilip gerçek kapı ve imza koduyla sınandı; imza deterministik, özetler Ek 3'te.
6. **c) Tek kaynak:** `domain/document.ts`'e saf `unsupportedContent(input)` eklenir: `{kind, value}` listesi, tekrarsız. `isUnsupported` silinir; kapı `length > 0`'a bakar. İstemci aynı fonksiyonu `doc.currency` ve `doc.fields.lines` ile çağırır (`gate-checks.tsx:29` deseni).
7. **c) Kenar durumlar:** boş liste çizilmez. `currency` NULL ise para birimi sebebi üretilmez. XML, audit'teki ham kodları göstermeyi sürdürür. PDF listesi yalnız QUARANTINED'da görünür.
8. **d) Onaycı yanıtı:** `loadCorrections` departman kimliklerini tek sorguyla çözer. `departmentId` satırında `before`/`after` `null` olur; yeni alan `department: {before, after}` `{name, archived} | null` taşır. Ekran `departmentLabel` ile yazar; `null` → "—".
9. **Not seçimi:** yeni `desk/quarantine-note.tsx`, `pane.tsx:209-220`'yi ve `XmlCauses`'u devralır. XML PARSE_FAILED ve ARITHMETIC kendi notunu alır; DUPLICATE notu değişmez.
10. **Tek cümle:** `noFields` kaynaktan bağımsız olur ve PARSE_FAILED'da çizilmez. **Yan etki, PDF'te de:** AI cümlesinin ikinci kopyası kalkar; ilk AI'lı not kalır.
11. **e) Denetim:** `e2e/support/test.ts`, `auto` fixture; `browser.on("context")` → `context.on("console")`. Olay `newContext()` dönmeden yayılır (Playwright 1.65.2 `_didCreateContext`), yani sayfadan önce bağlanır ve bütün bağlamları kapsar. Test sonunda açık sayfalara bir gidiş-dönüş yapılır, sonra liste boş olmalıdır.
12. **e) Aranan metinler (React 19.3.1, `react-dom-client.development.js:2777,2784,2797,2823,2828`):** `cannot be a child of <`, `cannot be a descendant of <`, `cannot contain a nested`. Playwright `%s`'i doldurmaz (`coreBundle.js:22606`); desen yer tutucuya bağlanmaz.
13. **e) Geliştirme derlemesi:** e2e `vite --port 5174` ile koşar (`playwright.config.ts`); Vite'ın paketlediği `react-dom_client.js` bu metinleri içerir. Kalıcı kanıt pozitif kontroldür (Ek 7): `newContext()` sayfasında aynı React `<p><div/></p>` çizer. Spec'lere uyarı silen bir yol verilmez; beklentiyi yalnız fixture, dosya yolu ve başlığı sabit tek test için tersine çevirir. React yüklenemezse test kırmızıdır.
14. **e) Atlatma engeli:** Biome `noRestrictedImports`, `e2e/**` için `@playwright/test`, `playwright/test` ve `playwright` yollarını tümden yasaklar; tek istisna `e2e/support/test.ts`'tir (`expect` ve tipleri o verir). Repo dışında Biome 2.6.10 ile denendi: üç yolun `import`, `export … from`, `await import()` ve `require()` biçimleri 12/12 hata verdi; `./support/test`'ten alan spec ve istisna dosyası temiz geçti. `biome check` `npm run check` içindedir.
15. **e) Kırmızı kanıt düzeltmeden önce:** denetim eklenir, `correction.tsx` değişmeden e2e koşar → `var/reports/23d/e2e-red.log`. Beklenen en az `documents.spec.ts:82`; başka iç içelik çıkarsa AC23D.6 kapsamında düzeltilir.
16. **f) Satır sayıları:** `pane.tsx` 292 (azalır, ön bölme gerekmez), `correction.tsx` 225, `einvoice.tsx` 101, `document.ts` 238, `approval-view.ts` 67, `correction-history.tsx` 44, `tr|en/documents.ts` 213|209, `tr|en/labels.ts` 228|218, `biome.json` 21, `e2e/support/db.ts` 133.
17. **f) Test satır sayıları:** `domain-document.test.ts` 252, `approval-view.test.ts` 122, `einvoice-signature.spec.ts` 191. Yeni: `quarantine-note.tsx`, `e2e/support/test.ts`, `e2e/quarantine-notes.spec.ts`.
18. **Dosya sayımı (18, ürün sahibince kabul edildi):** kod ve ayar 12, test 6 → 18 (sınır 15). Belgeler 5: PRODUCT, DESIGN, ADR-0017, ADR-0020, ROADMAP. Mekanik import ayrı: 20 spec + `support/ui.ts` = 21.
19. **Değişen mevcut beklenti:** `einvoice-signature.spec.ts:184`, AI'lı not yerine XML notunu bekler ve bölümde "AI" olmadığını sınar.
20. **h) PRODUCT:** Q2'ye departman adı, "(arşivli)" ve "kimlik taşınmaz" eklenir [AC23D.1]. Yeni **Q6** not kurallarını yazar [AC23D.2] [AC23D.3] [AC23D.4] [AC23D.7]. DESIGN §6.11'e XML başlığı eklenir. PRODUCT değiştiği için `product-sync` yeşildir.
21. **Kırmızı test AC23D.1:** `approval-view.test.ts` "AC23D.1: a department correction shows names; neither its before nor its after id is in the raw JSON"; "AC23D.1: archived is flagged, an unknown department is null".
22. **Kırmızı test AC23D.1 (ekran):** `quarantine-notes.spec.ts` "AC23D.1: the approver reads Operations → Facilities".
23. **Kırmızı test AC23D.2:** aynı spec, "AC23D.2: an XML ARITHMETIC_MISMATCH shows its own note, TR and EN".
24. **Kırmızı test AC23D.3:** `domain-document.test.ts` "AC23D.3: unsupportedContent lists currency, VAT and withholding once each".
25. **Kırmızı test AC23D.3 (ekran):** "AC23D.3: a USD PDF lists only its currency"; "AC23D.3: a PDF with three causes lists all three, TR and EN"; "AC23D.3: a PDF without a computable cause shows only the sentence"; "AC23D.3: an XML recipient cause is not called a currency or VAT problem".
26. **Kırmızı test AC23D.4:** "AC23D.4: an XML PARSE_FAILED never mentions AI and says it once".
27. **Kırmızı test AC23D.5 / .6:** "AC23D.5: the invalid-draft notice has no block inside a paragraph"; "AC23D.6: the audit catches a real React nesting warning in a browser.newContext() page" (Ek 7; bu başlık sabittir).
28. **Kırmızı test AC23D.7:** "AC23D.7: an XML without stored fields and an XML department change never mention AI".
29. **C0** `docs(discovery): slice 23D plan` — yalnız `docs/discovery/slice-23d.md`; ROADMAP yaması `var/`'a; ardından Ek 6'daki iki issue açılır. ■ DUR ve SOR: C0
30. **C1** `docs(adr): ADR-0020 and AC23D.7` — yeni oturumda, ürün sahibi ROADMAP yamasını uyguladıktan sonra; iki issue'nun numarası ADR'ye yazılır; ADR-0017'ye `Durum:` satırı.
31. **C2** `test(e2e): fail on DOM nesting warnings` — denetim, Biome kuralı, importlar, kırmızı kanıt, sonra `fx-sum` düzeltmesi (AC23D.5, .6). ■ DUR ve SOR: C2
32. **C3** `feat(approval): department names in the correction history` (AC23D.1, Q2).
33. **C4** `fix(desk): source-true quarantine notes` (AC23D.2, .3, .4, .7, Q6, DESIGN). ■ DUR ve SOR: C4
34. **Doğrulama:** `npm run check`, ardından `npm run test:e2e` (paralel değil, 5175 kapalı); sonra `/slice-finish` ve Ek 5'teki canlı kontrol. Onaydan önce push yok.
35. **Kapsam dışı:** #140, #159, #151, Node 20 uyarısı, Savak tasarımı, Ek 6'daki tuhaflıklar.

---

## Ek 1 — Eşik v4 ASCII taslakları
Yeni CSS yoktur; mevcut `ef-causes`, `fixes`, `tbl` sınıfları kullanılır. EN metinler Ek 2'dedir.

**1. Onaycı, düzeltme geçmişi (AC23D.1)**
```
Düzeltme geçmişi
Alan        Eski                 Yeni       Kim        Ne zaman
Departman   Canlı A              Canlı B    Operatör   22.12.2026 14:05     bugün: — · —
Departman   Canlı A (arşivli)    Canlı B    Operatör   …                    arşivliyse
Departman   —                    Canlı B    Operatör   …                    departman bulunamazsa
```
**2. XML, ARITHMETIC_MISMATCH (AC23D.2)**
```
⊘ Karantinada: Aritmetik tutmuyor                    [Kaydet ⌘↵] [Elden çıkar ⌫]
Kapı karşılaştırması
  Tedarikçinin rakamları tutmuyor. Belgeyi elden çıkarın ya da tedarikçiden
  düzeltilmiş fatura isteyin; burada yalnız departman değişir.        ← bugün boş
  İmza geçerli: …
  XML kaydı düzeltilemez.
  Departman [Canlı A ▾]
```
**3. UNSUPPORTED_CONTENT (AC23D.3)**
```
PDF                                        XML, alanlı
Kapı karşılaştırması                       Kapı karşılaştırması
  Belgenin içeriği kabul kurallarına         Belgenin içeriği kabul kurallarına
  uymuyor. Düzeltilemez; yalnız elden        uymuyor. Düzeltilemez; yalnız elden
  çıkarılır.                                 çıkarılır.
  Para birimi: USD            ← yeni         RECIPIENT_MISMATCH: 9205121120
  KDV oranı: %18                             İmza geçerli: …
  Tevkifat oranı: 6/10

PDF, sebep hesaplanamıyor: yalnız cümle; liste ve boş kutu yok.
```
**4. PARSE_FAILED (AC23D.4)**
```
XML                                        PDF
  Bu e-Fatura XML'inin alanları              AI bu belgeden alan okuyamadı.
  okunamadı. Düzeltilemez; elden çıkarıp     Düzeltilemez; elden çıkarıp okunaklı
  tedarikçiden düzeltilmiş XML isteyin.      bir kopyasını yükleyin.
  XML_MISSING_FIELD: ProfileID               (alttaki ikinci "AI bu belgeden alan
  İmza geçerli: …                             okuyamadı." satırı kalkar)
```
**5. Alanı saklanmamış XML (AC23D.7)**
```
UNSUPPORTED_CONTENT                        SIGNATURE_INVALID (imzasız)
  Belgenin içeriği kabul kurallarına …       Bu XML imzasız. … İptal durumu denetlenmedi.
  PRECISION_UNSUPPORTED: 45.5012             Belgenin alanları kaydedilmedi.   ← gri
  İmza geçerli: …
  Belgenin alanları kaydedilmedi.   ← gri
```
**6. Masa, düzeltilen değerler başlığı (AC23D.7)**
```
XML:  Departman değişikliği                PDF:  AI okudu · elle düzeltilen  (değişmez)
      Departman  C̶a̶n̶l̶ı̶ ̶A̶  ✎ Canlı B
```
**7. Düzeltme formu, okunamayan alan (AC23D.5):** görünüm aynı kalır, yalnız dış etiket `div` olur.
```
┌ ⊘ Bazı alanlar okunamadı. İşaretli alanları düzeltin; o zamana kadar Kaydet kapalı kalır. ┐
```

## Ek 2 — Metin tablosu (yeni ve değişenlerin tamamı)
| Anahtar | Bugünkü TR | Yeni TR | Bugünkü EN | Yeni EN |
|---|---|---|---|---|
| `labels.reason.UNSUPPORTED_CONTENT.note` | TRY dışı para birimi, desteklenmeyen KDV oranı veya desteklenmeyen tevkifat oranı var. Düzeltilemez; yalnız elden çıkarılır. | Belgenin içeriği kabul kurallarına uymuyor. Düzeltilemez; yalnız elden çıkarılır. | Non-TRY currency, an unsupported VAT rate or an unsupported withholding ratio. It cannot be corrected; discard only. | The document's content does not meet the intake rules. It cannot be corrected; discard only. |
| `documents.pane.noFields` | AI bu belgeden alan okuyamadı. | Belgenin alanları kaydedilmedi. | The AI read no fields from this document. | No fields were stored for this document. |
| `documents.pane.unsupported.CURRENCY(v)` | (yok) | Para birimi: USD | (yok) | Currency: USD |
| `documents.pane.unsupported.VAT_RATE(v)` | (yok) | KDV oranı: %18 | (yok) | VAT rate: 18% |
| `documents.pane.unsupported.WITHHOLDING(v)` | (yok) | Tevkifat oranı: 6/10 | (yok) | Withholding ratio: 6/10 |
| `documents.einvoice.arithmeticNote` | (yok) | Tedarikçinin rakamları tutmuyor. Belgeyi elden çıkarın ya da tedarikçiden düzeltilmiş fatura isteyin; burada yalnız departman değişir. | (yok) | The supplier's figures do not add up. Discard the document or ask the supplier for a corrected invoice; only the department can change here. |
| `documents.einvoice.parseFailedNote` | (yok; AI'lı genel not görünüyor) | Bu e-Fatura XML'inin alanları okunamadı. Düzeltilemez; elden çıkarıp tedarikçiden düzeltilmiş XML isteyin. | (yok; AI'lı genel not) | The fields of this e-Fatura XML could not be read. It cannot be corrected; discard it and ask the supplier for a corrected XML. |
| `documents.einvoice.fixesTitle` | (yok; "AI okudu · elle düzeltilen" görünüyor) | Departman değişikliği | (yok; "Read by AI · corrected by hand") | Department change |

Değişmeyenler: PARSE_FAILED genel notu ve `fixes.title` (yalnız PDF), `duplicateNote`, `locked`, "(arşivli)" / "(archived)", liste etiketi "Karantina sebebi".

## Ek 3 — Canlı kontrol dosyaları
Yer: `var/reports/23d/canli/` (git dışı). Hepsi `COMPANY_TAX_ID=1234567890` alıcısına göredir. Fatura no `SGF20260000231NN`, ETTN `23D00000-0023-4D23-8D23-0000000000EE` biçimindedir. Karantina sebebi bellekte ölçüldü; 1b'nin DUPLICATE_CONFLICT olması veritabanı ister, dayanağı mevcut testtir.

| Dosya | AC | Taban ve değişiklik | NN / EE | İmza | Beklenen | SHA-256 |
|---|---|---|---|---|---|---|
| `1a-ilk.xml` | .1 | `temel-satis.xml` | 01 / 01 | test kökü | EXTRACTED | `fcd3c7152f239a6b58261547ae4125ec9f51f207c8162e58b9ff77219ac59eb2` |
| `1b-ikiz.xml` | .1, .7 | `temel-satis.xml`, 1a'nın ETTN'i | 02 / 01 | test kökü | 1a canlıyken DUPLICATE_CONFLICT | `8dda3be8435d7280a09c22a6b569101ba1592f250da24703c483c99b67862394` |
| `2-aritmetik.xml` | .2 | `temel-satis.xml`; `>1950.15</cbc:PayableAmount>` → `>1950.16<…` | 03 / 03 | test kökü | ARITHMETIC_MISMATCH | `ae014c7286ead4611b66e0df7aae89aff85c43af2f142b7f9457cf1239aae594` |
| `3-alici.xml` | .3 | varyant `alici-uyusmaz` | 04 / 04 | test kökü | UNSUPPORTED, `RECIPIENT_MISMATCH: 9205121120` | `73763a397437da27172d6347d183e3a8c5234c179bf9ba491ef237f14d4ebfef` |
| `4-okunamaz.xml` | .4 | varyant `profil-tip-eksik` | 05 / 05 | test kökü | PARSE_FAILED, `XML_MISSING_FIELD: ProfileID` | `1cadb06fedc033b881981327e3e1ce372e80a151953d318e0d0728ce8352496d` |
| `7a-hassasiyet.xml` | .3, .7 | varyant `hassasiyet-fiyat` | 06 / 06 | test kökü | UNSUPPORTED, alansız, `PRECISION_UNSUPPORTED: 45.5012` | `e3edc8bcfb83c7a5fa12ef56196cf30ae60f4f15db3abe32b3f0cb0fe085a4dd` |
| `7b-imzasiz-alansiz.xml` | .7 | varyant `hassasiyet-miktar` | 07 / 07 | yok | SIGNATURE_INVALID (MISSING), alansız | `8b8500df5cfb7fe782e7c13e697146b915f742333775fc2f6a628aac70945e39` |

**Üretim (canlı kontrolden önce):** `var/reports/23d/canli.ts` `Write` ile yazılır; `withKeys`, `variantXml` ve `signInPlace` ile adı verilen dosyayı yalnız stdout'a basar. Sıra: tuş değişikliği → metin değişikliği → imza. Komut: `npx tsx var/reports/23d/canli.ts <ad> > var/reports/23d/canli/<ad>`. Ardından `shasum -a 256 var/reports/23d/canli/*.xml` bu tabloyla karşılaştırılır; tutmayan dosya kullanılmaz.

## Ek 4 — AC23D.7 metni ve ADR-0020 taslağı
**ROADMAP satırı** (yama C0'da `var/reports/23d/roadmap-ac23d7.patch`; AC23D.6'dan sonra):

> - **AC23D.7** (#139, #81; ADR-0020 §1) Given e-Fatura XML'i, When alanları saklanmadan `UNSUPPORTED_CONTENT` ya da `SIGNATURE_INVALID` ile karantinaya düşer ya da departmanı düzeltilir, Then Masa'daki "alan yok" satırı ve düzeltilen değerler başlığı (TR/EN) yapay zekâdan söz etmez; PDF'in düzeltme başlığı değişmez; `PARSE_FAILED` belgede (PDF ya da XML) "alan yok" satırı ayrıca çizilmez.

**`docs/adr/0020-slice-23d-ui-notes.md`**
```
# ADR 0020 — Dilim 23D: AC23D.7, PDF Karantina Sebebinin Hesaplanması ve Dilim 24 Öncesi Sıra

- Durum: Accepted
- Tarih: 2026-12-22

## Bağlam
Dilim 23D keşfi (docs/discovery/slice-23d.md), ROADMAP AC'lerinin dışında kalan iki AI ifadesi
buldu: alanı saklanmamış XML'in "alan yok" satırı ve XML'in düzeltme başlığı. AC23D.3 her
UNSUPPORTED_CONTENT belgesinde sebep listesi ister; XML sebebi audit'tedir (ADR-0010 §11), PDF'inki
hiçbir yerde saklanmaz. ADR-0017 §6 #140'ı "karar bekliyor" bırakmıştı.
ADR-0001..0019 burada açıkça değiştirilen dışında geçerlidir. Kısmen değişen: ADR-0017 §6 (§3 ile).

## Karar
1. AC23D.7 eklenir. XML yolunda AI çalışmaz (ADR-0010 §5); XML belgenin hiçbir notu AI'dan söz etmez.
2. PDF'in UNSUPPORTED_CONTENT sebebi saklı alanlardan (para birimi, satır KDV oranı, satır tevkifat
   oranı) hesaplanır. Kuralın tek kaynağı src/domain/document.ts'tir; kapı ve arayüz aynı fonksiyonu
   çağırır. Audit biçimi değişmez. Bugünkü listelerle sebep bulunamayan eski belgede yalnız
   kaynaktan bağımsız cümle görünür.
3. #140 ve #159 Dilim 24'ten önce, #151 Dilim 24'te ele alınır. Üç issue v3 sonrasına kalır:
   ADR-0017 §6 listesine #<A> (Masa'da "(arşivli)" işareti), #<B> (XML ARITHMETIC_MISMATCH'te
   tutmayan kontrol) ve #162 (CI'daki Node 20 uyarısı) eklenir. ADR-0019 §5 ile 49 olan liste
   52 issue olur. Ürün sahibi kararıdır (2026-12-22).

## Reddedilen alternatifler
- PDF sebebini audit'e yazmak: audit biçimini değiştirir, eski belgelere yararı olmaz.
- Kuralı istemcide yeniden yazmak: kapı ile ekran ayrışabilir.

## Sonuçlar
- Desteklenen oran listesi değişirse eski PDF'in gösterilen sebebi de değişir ya da kaybolur;
  karantina sebebi değişmez.
- #30, #81, #83, #84, #136 ve #139 bu dilimle kapanır.
```
`#<A>` ve `#<B>`, C0'dan sonra açılan issue'ların numaralarıdır; C1'de yazılır. ADR-0017'ye eklenen tek satır: `- Durum: Kısmen değiştirildi (ADR-0020 §3)`.

## Ek 5 — Canlı kontrol listesi (kesin hâli `/slice-finish` 5. adımda)
**Ortam.** `npm run smoke -- --livecheck up --port 3210`; adres `http://localhost:3210`. Üretim yığınına ve 3200'e komut ya da istek gitmez. Bitince `npm run smoke -- --livecheck down`.

**`--tls`'siz giriş.** `smoke.mjs:72` portu verir; `docker-compose.yml` bundan `APP_ORIGIN=http://localhost:3210` üretir. `originGuard` (`security.ts:79-90`) tarayıcının aynı Origin'ini kabul eder. Çerez `Secure`'dur (`app.ts:85`, production). Kod buraya kadarını kanıtlar; `Secure` çerezin düz HTTP'de `localhost` için saklanması tarayıcı davranışıdır (`smoke.mjs:216`). **Chrome kullanılır**, Safari değil; `127.0.0.1` yazılmaz (Origin tutmaz, 403).

**Hazırlık (FINANCE, `finance@livecheck.local`; şifreyi `up` terminale basar).** Yönetim'de "Canlı A" ve "Canlı B" departmanları ile bir OPERATOR hesabı; Bütçe'de "Canlı B" · 2026-11 · 10.000 ₺.

1. **AC23D.1, .7:** OPERATOR `1a`'yı Canlı A'ya yükler (Kapıdan geçti), sonra `1b`'yi (Mükerrer). `1a` elden çıkarılır. `1b`'de departman Canlı B yapılır, Kaydet → Kapıdan geçti; başlık "Departman değişikliği". FINANCE Canlı A'yı arşivler. OPERATOR onaya sunar ve linki açar: "Departman · Canlı A (arşivli) · Canlı B".
2. **AC23D.2:** `2-aritmetik.xml` → Ek 1.2. TR ve EN.
3. **AC23D.3 (XML):** `3-alici.xml` → Ek 1.3; not para birimi ya da KDV demez. TR ve EN.
4. **AC23D.4:** `4-okunamaz.xml` → Ek 1.4; "AI" yok, cümle bir kez. TR ve EN.
5. **AC23D.7:** `7a` ve `7b` → Ek 1.5. TR ve EN.
6. **AC23D.5: canlıda gösterilemez.** Form yalnız PDF'te açılır; livecheck'te PDF okunamaz (yer tutucu anahtar).
7. **AC23D.3'ün PDF kısmı: canlıda gösterilemez.** Aynı neden. Livecheck'e PDF yüklenmez: yığının dış ağ çıkışı var (#61).
8. **AC23D.6:** kanıt e2e çıktısıdır; livecheck üretim derlemesidir, React uyarısı vermez.

**Gözle bakılacak görüntüler.** `e2e/quarantine-notes.spec.ts`, `SPENDGATE_SHOTS=var/reports/23d` verilince yazar; değişken yokken test yine koşar, yalnız dosya yazmaz (skip yok): `ac23d5-tr.png`, `ac23d5-en.png`, `ac23d3-pdf-tr.png`, `ac23d3-pdf-en.png`, `ac23d3-pdf-eski-tr.png`, `ac23d3-pdf-eski-en.png`.
- **`ac23d3-pdf-tr|en.png`:** tek belgede üç sebep birlikte: "Para birimi: USD", "KDV oranı: %18", "Tevkifat oranı: 6/10" (EN "Currency: USD", "VAT rate: 18%", "Withholding ratio: 6/10"). Görüntü, test üç satırı ve sayının tam 3 olduğunu doğruladıktan sonra alınır.
- **Kurulum:** `fatura-usd.pdf` yüklenir; `e2e/support/db.ts`'teki yeni yardımcı 1. satırın KDV'sini 18, 2. satırın tevkifatını 6 yapar ve sayfa yeniden açılır. Yalnız `spendgate_test`'te çalışır; DB CHECK'leri buna izin verir.
- **Yalnız para birimi:** değiştirilmemiş `fatura-usd.pdf` ayrı bir testtir; liste tam bir satırdır, görüntü alınmaz.
- **`…-eski-…`:** aynı yardımcı para birimini TRY yapar, oranlar desteklenir; yalnız cümle görünür.

## Ek 6 — Gözlenen tuhaflıklar (v3 sonrası; bu dilimde değişmez)
İlk ikisi C0'dan sonra, C1'den önce açılır; PR'ın `## Gözlenen tuhaflıklar` bölümünde numaralarıyla yer alır.
- **#<A>** `desk: the correction list and the history do not mark an archived department` — Masa'nın düzeltme listesi ve Geçmiş'i arşivli departmanı "(arşivli)" işareti olmadan yazar (`pane.tsx:60`, `audit-trail.tsx:66`; `docs/DESIGN.md:417` "her yerde" der).
- **#<B>** `desk: an XML ARITHMETIC_MISMATCH does not show which check fails` — `pane.tsx:225` `!editing` ister, düzeltme formu ise XML'de çizilmez (`pane.tsx:243`).
- #161, #162'nin kopyasıydı; kapalı (2026-12-22'de `gh` ile görüldü).

## Ek 7 — AC23D.6 pozitif kontrolü
**Beklentinin yeri.** Toplanan uyarı listesi `e2e/support/test.ts` içinde kalır; `auto` fixture spec'lere değer vermez (`void`). Silme, süzme ya da "bekleniyor" işareti dışa aktarılmaz. Aynı dosyada tek sabit durur:
```ts
const CONTROL = {
  file: "e2e/quarantine-notes.spec.ts",
  title: "AC23D.6: the audit catches a real React nesting warning in a browser.newContext() page",
};
```
**Test sonunda fixture karar verir:**
- `testInfo.file` (repo köküne göre) `CONTROL.file`'a eşitse ve dosya adından sonraki `testInfo.titlePath` tam `[CONTROL.title]` ise (yani test bir `describe` içinde değilse): liste tam 1 öğe olmalı; metin `cannot be a descendant of <`, `<div>` ve `p` içermelidir. 0 uyarı, ikinci uyarı ya da başka etiket kırmızıdır.
- Öbür bütün testlerde liste boş olmalıdır.

**Test gövdesi.** `browser.newContext()` ile sayfa açılır, `/`'a gidilir. Sayfada `import("/@id/react-dom/client")` ve `import("/@id/react")` ile Vite'ın sunduğu React yüklenir; ayrı bir kökte `<p><div/></p>` çizilir ve `p > div`'in DOM'da olduğu beklenir. Bağlamı test kapatmaz; fixture son gidiş-dönüşü yapabilsin.

**Kırmızı olduğu durumlar.** `import()` reddedilirse `page.evaluate` fırlatır ve gövde düşer; `try/catch` ve `skip` yoktur. React üretim derlemesiyse, uyarı metni değişmişse ya da denetim `newContext()`'i kapsamıyorsa liste boş kalır ve fixture düşürür. `/@id/` yolu ve "tam 1 uyarı" kaynaktan okundu, henüz koşulmadı; C2'de ilk koşuda kanıtlanır.

**Başka bir spec neden gizleyemez.** Dosya ve tam başlık yolu birlikte eşleşmelidir; Playwright aynı dosyada yinelenen tam başlığı reddeder (`playwright/lib/runner/index.js:2792`), `describe` içindeki aynı adlı test ise eşleşmez. Testin adı değişirse kontrol kırmızıya düşer. Gizlemenin kalan yolları incelemede açıkça görünür: `CONTROL`'ü ya da deseni değiştirmek (`e2e/support/test.ts` diff'i), `biome-ignore`, `removeAllListeners` ya da `playwright` fixture'ıyla ayrı bir tarayıcı başlatmak. Bu sonuncular yalnız metindir: mekanizma engellemez, inceleme yakalar.

SON: plan-23D-r2
