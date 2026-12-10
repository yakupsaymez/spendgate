# Şematron kâhini — kaynak ve lisans

Yalnız test kâhini (N9, ADR-0010 §1). `src/`'ye, `dependencies`'e ve imaja girmez. Bu dizindeki üçüncü taraf dosyaları bayt bayt kopyadır; değiştirilmez. Özetler `SHA256SUMS`'tadır ve `tests/einvoice-oracle.test.ts` her koşuda doğrular.

## `skeleton/` — ISO Schematron iskeleti (XSLT2 hattı)

- Kaynak: GitHub `Schematron/schematron`, commit `77dcd36c53d12ed786c144ece3b2af7694abdc56`, yol `trunk/schematron/code/`. Depo 2020'den beri arşivde.
- Lisans: MIT, `skeleton/LICENSE` (aynı commit'in kökündeki `LICENSE`, "Copyright (c) 2004-2010 Rick Jellife and Academia Sinica Computing Centre, Taiwan").
- Dosyalar: `iso_dsdl_include.xsl`, `iso_abstract_expand.xsl`, `iso_svrl_for_xslt2.xsl`, `iso_schematron_skeleton_for_saxon.xsl` (sonuncusu `iso_svrl_for_xslt2.xsl` tarafından içe aktarılır).
- İndirme: 2026-12-10, `raw.githubusercontent.com/Schematron/schematron/<commit>/…`; özetler N9'daki değerlerle eşleşti.

## `gib/` — GİB e-Fatura şematronu

- Kaynak: G15.1 paketi `~/spendgate-kaynak/gib-20261209/e-FaturaPaketi/schematron/` (ebelge.gib.gov.tr, indirme 2026-12-09; şematron 2026-08-21).
- Özetler paketin `SHA256SUMS` dosyasındaki satırlarla aynıdır.
- `UBL-TR_Main_Schematron.xml` derlemenin girdisidir; `Codelist` ve `Common` onun `sch:include` ettiği dosyalardır.

## Motor

- `saxon-js` 2.7.0 ve `xslt3` 2.7.0, ikisi de sabit sürümlü devDependency. Saxonica özel lisansı (Version 1.0, June 2020): ücretsiz kullanım, açık kaynak değil, tersine mühendislik yasak (N9).
- Derleme: include → abstract expand → SVRL (XSLT2) → SEF. Çıktı `var/oracle/<girdi özeti>/` altında önbelleklenir; girdilerden biri değişirse yeniden derlenir.
- Yığın: iskeletin XPath denetimi (`iso_dsdl_include.xsl`, `sch-check:xpath-wf`) karakter başına bir özyineleme yapar; Codelist'teki 14.901 karakterlik `MimeCodeList` Node'un varsayılan yığınında taşar. Derleme adımları `stackSizeMb: 64` olan bir worker thread'de koşar (`schematron.ts`).
- Dışa aktarma `-relocate:on` ile yapılır.

## `compiled/` — commit'lenmiş SEF (C5 yedeği)

- Neden: taze derleme CI'da 26.063 ms sürdü (C5 sınırı 10 sn). `npm run check` derlemez; `compiled/validator.sef.json`'ı koşar.
- `MANIFEST.json`: `inputs` = iskelet + GİB şematronu + SaxonJS sürümünün sha256 özeti (`schematron.ts` `inputsDigest`), `sef` = `validator.sef.json`'ın sha256'sı. Kâhin testi önce ikisini doğrular; uyuşmazlık testi düşürür.
- Tazelik: `npm run check:oracle-fresh` (`scripts/check-oracle-fresh.mjs`, CI `check` işinde ayrı adım) taze derler ve çıktıyı commit'lenmiş SEF'le karşılaştırır. Yalnız derleme zamanı (`buildDateTime`), sağlama (`Σ`) ve stil sayfasının mutlak yolu (`base`) karşılaştırma dışıdır.
- Yeniden üretme (girdi ya da SaxonJS sürümü değişince):
  1. `npm run check:oracle-fresh` → `var/oracle/<özet>/3-validator.xsl` (karşılaştırma düşer, beklenen).
  2. `3-validator.xsl`'i repo dışındaki bir dizine kopyala ve orada `xslt3 -xsl:3-validator.xsl -export:validator.sef.json -nogo -relocate:on` koş. Böylece SEF'teki `base` geliştiricinin ev dizinini taşımaz.
  3. Çıktıyı `cp` ile `compiled/validator.sef.json`'a kopyala, iki tarafın sha256'sını karşılaştır (N12).
  4. `MANIFEST.json`'ı yeni iki özetle Edit/Write ile güncelle.
- Bilinen gösterim kusuru: SVRL çıktısındaki `test` özniteliği iskelette AVT olarak yazıldığından `{3}` gibi niceleyiciler gösterimde kaybolur (`[A-Z0-9]{3}` → `[A-Z0-9]3`). Asıl `xsl:when` testi doğrudur; testler `test` özniteliğine değil `svrl:text`'e bakar.
