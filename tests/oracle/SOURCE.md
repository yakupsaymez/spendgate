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
- Bilinen gösterim kusuru: SVRL çıktısındaki `test` özniteliği iskelette AVT olarak yazıldığından `{3}` gibi niceleyiciler gösterimde kaybolur (`[A-Z0-9]{3}` → `[A-Z0-9]3`). Asıl `xsl:when` testi doğrudur; testler `test` özniteliğine değil `svrl:text`'e bakar.
