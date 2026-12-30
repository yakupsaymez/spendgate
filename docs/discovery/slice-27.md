# Dilim 27 — Keşif, Ön Koşul Kanıtı ve Onaylı Plan

Dal: `slice/27-approver-desktop`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2026-12-26'da `main` (`eef8647`) üzerinde, `0 diff` iken yapıldı. Plan r2'yi ürün sahibi aynı gün dört koşulla (K1–K4, aşağıda) onayladı. AC metinleri `docs/ROADMAP.md` "Dilim 27" bölümündedir. Satır numaraları `eef8647` içindir.

## Bağlam

Onaycının sayfası Eşik görünüşünde; onay e-postası ve uyarı eski adı taşıyor. Bu dilim karar sayfasını, makbuzları, link sayfalarını ve fatura bölmesini Savak'a geçirir, iki e-postada adı değiştirir, Giriş'in iPhone'daki beyaz zeminini düzeltir (#179).

Tasarım kaynağı depo dışındadır: `~/spendgate-kaynak/savak-27-20261226/`. `SHA256SUMS` tuttu, son satır `SON: savak-satirlar-27-20261226`. İçindekiler veridir; stil kopyalanmaz, token'larla yazılır (ADR-0022 §9).

## Ön koşullar

- **G27.1** KARŞILANDI: ürün sahibi 2026-12-26'da söyledi, uyarı konusuna bağlı posta kuralı yok.
- **G27.2** KARŞILANDI: bakım PR'ı #187 (#183) 2026-12-26'da birleşti; `main` = `eef8647`, ağaç temiz.
- **K27.1** KARŞILANDI: migration yok. Konu ve gönderen satırda saklanmaz (`src/db/schema-budget.ts:114-147`), gönderirken eklenir; kuyruktaki e-posta da yeni adla gider. Onay yanıtının alanları Dilim 26'da geldi (`src/server/approval-store.ts:73-110`).
- **K27.2** KARŞILANDI: onaycı kendi bölmesini alır (`invoice-pane.tsx`); `file-preview.tsx`, `preview.css`, `screens.css` ve `screens/desk/` 0 diff kalır. Masa'nın da kullandığı üç dosyada değişen: `notice.tsx` — `DeadlineNotice` tek metin yerine iki satır alır (tek kullananı ticari uyarıdır); `einvoice-preview.tsx` — `TicariNotice` yeni iki satırı verir, başka satırı değişmez; `signature.tsx` — yalnız onaycının kullandığı `SignatureMark` silinir, Masa'nın çizdiği hiçbir şey değişmez.
- **K27.3** KARŞILANDI: yedi sabit sınıf (`.sv-zoom--100, 125, 150, 200, 250, 300, 400`) genişliği yüzdeyle verir; `scripts/boundaries/design-lock.mjs:47-50` yüzdeyi yasaklamaz. İmlecin altındaki nokta `scrollLeft/scrollTop` ile yerinde tutulur; `.style` yok.
- **K27.4** KARŞILANDI: ürün sahibi 2026-12-26: İngilizcede yıl hep yazılır (`2026-12-17 21:53`), Türkçede bu yılın anları kısadır (`17.12 21:53`), fatura tarihi iki dilde de yılıyladır. C2'de `docs/DESIGN.md` §11.1'e ve ADR-0028 §8'e yazıldı.

## Kapsam dışı ve yasaklar

- 767 px ve altının levhası ile yeni sekmedeki hata sayfası 28'dedir.
- Üretim yığınına (`spendgate`, port 3200) dokunulmaz. Canlı kontrol yalnız livecheck yığınındadır.
- `.env` okunmaz. Kilitli dosyalar yamayla değişir; ajan yalnız hazırlar.
- Canlı kontrol onayından önce push ve PR yok. Her durak ayrı sözle geçilir.

## Ürün sahibinin kararları (2026-12-26, yeniden sorulmaz)

1. 767 px ve altında da tek yeni sayfa açılır: sade tek sütun, kararlar çalışır, yatay kaymaz; levhasına 28'de uyar.
2. Ticari uyarı e-Fatura bölmesinde de görünür. Büyük tutar 34 px'tir (`--fs-amount`); firma adı ve makbuz başlığı 22 px kalır.
3. 768–1199'da süre dolunca açık fatura kapanır, kalemler yukarı çıkar. Oynamama kuralı fatura kapalıyken her genişlikte, 1200 ve üstünde açıkken de ölçülür.
4. Onaycıda levhanın sözü geçer ("e-Fatura · ticari · satış", "KDV dahil toplam"). Kod dosyası sınırı bir kerelik **28**'dir; aşarsa durulur ve sorulur.
5. Görsel, PDF gibi 1200 ve üstünde açık, altında kapalı gelir; e-Fatura hep kapalı gelir.
6. Teyitte hata cümlesi gelince düğmeler oynamaz: en uzun cümlenin yeri baştan ayrılır (DESIGN §8.4).
7. Teyit adımındaki "Vazgeç" 768 px ve üstünde 44 px'tir. "Link bulunamadı" ayrı sayfa kalır.

Plan r2 onayının koşulları:

- **K1 (C2)** DESIGN §9.2'ye karar 3 de yazılır; bugünkü cümle (`docs/DESIGN.md:280`) koşulsuz "altındakiler oynamaz" diyor. DESIGN §1'deki "Onaycı, telefon" satırına karar 1'in notu düşülür.
- **K2 (C1 ve sonrası)** Masa karşılaştırmasında uyarı kutusu yerleşimden çıkarılır (`display: none`), yalnız görünmez yapılmaz. Karşılaştırma C3'ten sonra C4'ün sonunda da yapılır.
- **K3 (C3)** Süre teyit açıkken dolarsa teyit kapanır, Onayla ve Reddet kapalı görünür (BHY hâl 11). Karar isteği sürüyorsa sayfa yanıtı bekler; sonuç makbuz ya da "Link geçersiz"dir. İkisi de `e2e/approver-window.spec.ts`'te test edilir. İstek yanıtsız kaldıysa C-10 geçerlidir: teyit açık kalır.
- **K4 (C3)** BHY hâl 2 yalnız 500'de değil, açılışta bağlantı yokken de denenir: "Fatura alınamadı." ve "Yeniden dene".

C3'ün kararları (ürün sahibi, 2026-12-27):

- **C-6** "Rolünüz: asıl onaycı." karar sayfasında, düğmelerin altındadır; makbuzda yazmaz, damga rolü söyler.
- **C-7** Teyit açılınca altındaki satırlar aşağı inebilir. Teyit açıkken hata gelince düğmeler oynamaz; yer yalnız o cümle için ayrılır.
- **C-8** Satır iskontosu varsa kalemin alt satırında "iskonto 100,00" yazar, yoksa çizilmez.
- **C-9** C3 ikiye bölünür: C3a ve C3b. Her birinin sonunda durak vardır.
- **C-10** Karar isteğine yanıt gelmediyse (`NETWORK` ya da `UNEXPECTED`) süre dolsa da teyit ve cümlesi açık kalır, düğmesi yeniden dener. Vazgeç'e basılınca ya da başka bir hata gelince süre kuralı işler. Bu istisnada fatura bölmesi de açık kalır (ADR-0028 §14).

C3a durağında kabul edilenler (ürün sahibi, 2026-12-27):

- Düzeltmeyi operatör dışında biri yaptıysa "finans" / "finance", "sistem" / "system" yazar.
- Düğmeleri cihazın saati kapatır, `useNow` 30 saniyede bir yenilenir: bilinen sınırdır, kararı sunucu verir.
- Telefonda düzeltme tablosunun sütunları levhadan sıkıdır; telefon levhasına 28'de uyar.
- `approver.css` 350 satırı aşar ve bölünmez; sınır stil dosyalarını kapsamaz.
- Rol satırının iki satırlık yeri (ADR-0028 §12).

C4b'nin kararları (ürün sahibi, 2026-12-28):

- C4a kabul edildi.
- C4b iki oturumda yazılır ve sırası değişir: önce örnek PNG, sonra yakınlaştırma. Her birinin sonunda durak vardır.
- %100, pencerenin iç eni ile 640 px'in küçüğüdür.
- 1200 px ve üstünde kısa ya da yatay görsel üstte durur; altındaki boşluk levhadaki gibi hafif koyu zemindir.

**Levhadan sapma listesi:**

- Karar 1, 2 ve 6 (6: BHY 9 ve 10. hâl); firma adı levhada 24, makbuz başlığı 26 px.
- Yakınlaştırma levhada 1,25 katla gider (100, 125, 156, …), burada yedi sabit basamaktır.
- %100 levhada sayfanın tamamıdır, burada pencerenin iç eni ile 640 px'in küçüğüdür: 768–1199'da sayfanın altı 560 px'lik pencerenin içinde kaydırılarak görülür.
- Levha görseli dokunma dışındaki her işaretçiyle sürükler, burada yalnız farenin sol tuşuyla.
- Karar düğmelerinin altındaki satırın yeri baştan iki satırdır; levhada tek satırdır (AC27.9: süre cümlesi iki satırdır).
- Kalemde "iskonto 100,00" (C-8); levhalarda satır iskontolu kalem yoktur.
- PDF ve görselde tedarikçi adı okunmaz (Dilim 43): `OnayciDuzeltmeGenis` ve `OnayciTevkifat`'ın başlığında ad yerine fatura no durur.
- Telefonda düzeltme tablosunun sütunları levhadan sıkıdır (28'e kadar).
- 1200 px ve üstünde süre dolunca açık fatura kalkar, sütunu ve solundaki çizgi boş kalır (ADR-0028 §3). Levhada bu hâl çizili değildir.
- PDF'in çerçevesi içinde tarayıcının kendi araç çubuğu görünür; levha yalnız kâğıdı çizer.
- "Fatura alınamadı." ve "Tarayıcı bu PDF'i burada gösteremiyor." hâllerinin levhası yoktur; sözleri DESIGN §8.7'dedir.

## Bugünkü durum (`dosya:satır`)

- Ad: `src/server/outbox-store.ts:18`, `src/server/monitor.ts:88`, `src/server/env.ts:85`, `docker-compose.yml:56`, `.env.example:35`; arayan tek betik `scripts/smoke-chain.mjs:92`. `Message-ID` (`src/domain/outbox.ts`) 46'ya kadar kalır.
- **Bulunan hata:** `useApproval` (`src/client/queries/budget.ts:102`) pencereye ya da ağa dönünce yenilenir, karardan sonra 410 alır ve `approval-page.tsx:45` açık teyidi ya da makbuzu "Link geçersiz" ile değiştirir. İki yenileme de açıkça kapatılır.
- `useDecide` sunucunun `decidedAt` değerini atıyor, sayfa tarayıcı saatini yazıyor (`approval-page.tsx:175`); çevrimdışıyken istek düşmek yerine bekliyor. Sunucu saati yazılır, iki istek de `networkMode: "always"` olur.
- Yanıtı kopan karardan sonra ikinci deneme 410 alır ve AC27.10 metnine düşer; metin "faturaya karar verilmiş" dediği için doğrudur.
- Kontrol sayısı `arithmeticChecks`'ten gelir (`src/domain/document.ts:128`). Türkçe ek için yardımcı yoktur: saf `countSuffix(n)` `i18n/tr/approval.ts`'e yazılır (ayrı dosya sınırı aşar).
- #179: `body` zemini `src/client/base.css:54`'tedir ve değişmez. `ui/savak.css`'e `html:has(.sv-page), body:has(.sv-page)` kuralı eklenir; `savak` katmanı sonda olduğu için kazanır. `tests/savak-layer.test.ts:47` istisnası yalnız `savak.css`'teki bu iki seçicidir.
- Ön bölme gerekmez: en uzun kod dosyası `savak.css` 261. `e2e/savak.spec.ts` 350'dedir; yeni testler yeni dosyalara yazılır.
- Ana JS: `dist/assets/index-CJa3b-mg.js` 525.762 B (`eef8647`'de ölçüldü; L185).

## Commit sırası

1. **C0** Bu dosya.
2. **C1 — ad (6 kod):** konu `Savak: onay bekleyen fatura`, gönderen `Savak <no-reply@spendgate.local>`, uyarı `Savak alert: <koşul>` ve `Savak alert [livecheck]: <koşul>`. PRODUCT X16, RUNBOOK, PROCESS. Eski Masa'nın "önce" görüntüleri burada alınır. ■ DUR ve SOR: C1
3. **C2 — ortak kural ve belgeler:** `formatMoment(instant, lang, now)`, iki satırlık ticari metin (eski Masa dahil), #179, PRODUCT EF8, DESIGN §1, §3, §6.3, §9.2, §11.1, §11.3, ADR-0028, ELESTIRMEN'in altı maddesi. Yamalar: `var/patches/slice-27-roadmap-r2.patch` ("Kapsam dışı", AC27.1, AC27.9, 13 kaynak klasörü ön koşulu; C3'ten önce uygulanır) ve `var/patches/188-gate-runner.patch` (#188; `/slice-finish`'ten önce uygulanır, `/slice-finish` yeni oturumda koşar). ■ DUR ve SOR: C2
4. **C3 — sayfa**, iki commit (C-9, 2026-12-27):
   - **C3a:** karar, yerinde teyit, makbuz, link sayfaları; bölme geçici olarak bugünkü `FileSplit`'tir. PRODUCT Q2'nin kaynak sözü. ■ DUR ve SOR: C3a
   - **C3b:** fatura bölmesi (görsel sığdırılmış açılır), süre dolunca kapanması, K2 karşılaştırması. PRODUCT Q2 ve F3'ün bölme kısmı. ■ DUR ve SOR: C3b
5. **C4 — yakınlaştırma ve örneği:** −, +, Sığdır, Ctrl/Cmd ve tekerlek, sürükleme; `--samples`'a onayda bekleyen, okunur boyda bir PNG fatura. C4a, C4b'nin örneği ve C4b'nin yakınlaştırması ayrı commit'lerdir. ■ DUR ve SOR: üçünde de

Sonra `adversarial-reviewer` ve `/slice-finish`. PR'a ana JS boyutunun önceki ve sonraki değeri yazılır.

**ADR-0028** neyi değiştirdiğini yazar: DESIGN §3 "ölçeğe eklenmez"e 34 px istisnası; ADR-0027 §4'e bir kerelik 28; ADR-0022 §3'e 767 px kararı; arayüz dilimlerine kaynak klasörü ön koşulu. ADR-0022 ve ADR-0027'ye yalnız `Durum:` satırı eklenir.

**C3'ün sözleri (DESIGN §9.2 ve testte de):** kalemde "tevkifat 9/10"; "VKN" / "TCKN", "İmzalayan VKN" / "İmzalayan TCKN"; "Elle düzeltildi: 3 alan", e-Fatura'da "Departman değiştirildi"; rette "Reddederseniz tutar bütçeye geri döner."; makbuzda "… deftere işlendi." / "… bütçeye geri döndü."; "Rolünüz: asıl onaycı." (yedekte "yedek onaycı"); makbuzda iki damga (SUNULDU; ONAYLANDI ya da REDDEDİLDİ) ve üç adımlı şerit.

## Dosyalar (28 kod)

- C1: `src/server/{outbox-store,monitor,env}.ts`, `docker-compose.yml`, `.env.example`, `scripts/smoke-chain.mjs`.
- C2, C3 (`src/client/`): `format/time.ts`, `tokens.css`, `ui/{savak.tsx,savak.css,notice.tsx}`, `i18n/{tr,en}/{approval,documents}.ts`, `queries/budget.ts`, `main.tsx`, `screens/frame.tsx`, `screens/preview/{einvoice-preview,signature}.tsx`, `screens/approver/{approval-page,correction-history}.tsx`; yeni `screens/approver/{decision,receipt,invoice-pane}.tsx`, `approver.css`.
- C4 (ürün sahibi genişletti, 2026-12-27): yeni sayılan `src/db/demo-files.ts`, `src/db/livecheck-samples.ts`; yeniden dokunulan `screens/approver/{invoice-pane,approval-page,decision}.tsx`, `approver.css`, `i18n/{tr,en}/approval.ts`, `ui/savak.css`, gerekirse `ui/savak.tsx`. Toplam **28 / 28**.

## Testler

- **AC27.1** `tests/client-time.test.ts`; ek yardımcısı `tests/count-suffix.test.ts`.
- **Eski ekranlar** `tests/old-screens.test.ts` (`formatMoment`'ı yalnız Savak'a geçenler içe aktarır: onaycı, Giriş, `ui/savak*`) ve `e2e/old-screens.spec.ts` (tarihler yıllı, Masa'nın bölmesi bugünkü gibi, sabit ticari e-Fatura'nın görüntüsü TR ve EN).
- **AC27.3, AC27.5, AC27.6**, BHY 15: `e2e/approver-invoice.spec.ts`; e-Fatura bölmesinin gerçek dosyası `e2e/einvoice-upload.spec.ts`.
- **AC27.2, AC27.4**, karar 5, BHY 12: `e2e/approver-pane.spec.ts`.
- **AC27.7, AC27.8, AC27.10, AC27.12**, K4, BHY 1–10: `e2e/approver-decision.spec.ts`.
- **AC27.9**, K3, C-10, BHY 11: `e2e/approver-window.spec.ts`.
- Makbuzlar, C-6, BHY 14: `e2e/approver-receipt.spec.ts`.
- **AC27.11** monitor testleri ve `tests/outbox-worker.test.ts`; canlı kanıt livecheck'te.
- **AC27.13, AC27.14**, karar 3 ve 6: `e2e/approver-layout.spec.ts`; AC27.14'ün asıl kanıtı gerçek iPhone'dur.
- BHY 13 (TEST KÖKÜ): `e2e/einvoice-signature.spec.ts`.

## Canlı kontrol listesine girecekler

- `npm run smoke -- --livecheck up --tls --ops --samples --port 3210 --mail-port 8135`; bitince `--livecheck down`.
- **Tarihler:** kontrol 1 Ocak 2027'den sonraya kalırsa Türkçede Aralık anları da yılıyla yazılır (K27.4); beklenen davranıştır, kusur değildir.
- **Görsel:** C4'ün örneği, `sample-07-waiting.png`; tek onaycılıdır. **Arşivli departman:** onayda bekleyen örneğin departmanı Yönetim'den arşivlenir, link yeniden açılır.
- **Yakınlaştırma, gerçek iPhone (Z1, AC27.4):** görsel faturada "Faturayı göster", sonra parmakla kaydırma; hiçbir adımda sıçramaz.
  - Dikey, %100: görsel pencereye sığar (375 px'te yaklaşık 343 × 485, pencere 343 × 560), pencere kaymaz, sayfa kayar.
  - Dikey, %200: pencere kendi içinde kayar. Z1'in asıl adımıdır.
  - Yatay, %100: görsel 560 px'ten uzundur, pencere kendi içinde kayar.
  - Üç beklenti de hesaptır, telefonda ölçülmedi.
- **Yakınlaştırma, masaüstü (AC27.4):** −, +, "Sığdır", Ctrl ya da Cmd ile tekerlek, farenin sol tuşuyla sürükleme.
- **Ticari fatura ve tevkifat:** `ticari-satis-iskonto.xml` ve `tevkifat.xml`, 23D'deki gibi git dışı `var/reports/27/canli.ts` ile test köküyle imzalanır; Finans 2026-11 bütçesini girer, operatör yükler ve sunar.
- **Cihaz saati (bilinen sınır):** düğmeler cihazın saatine göre ve en çok 30 saniye gecikmeyle kapanır; saati ileri cihazda erken kapanır. Kararın zamanında olup olmadığını sunucu söyler.
- **Levha ve iPhone:** sekiz levha ve BHY'nin 15 hâli yan yana, sapma listesiyle; gerçek iPhone'da Giriş esnetilir. Mailpit'te konu ve gönderen okunur.
- **En son, uyarı:** `(cd /tmp && docker compose -p spendgate-livecheck stop mailpit)`, sonra Masa'dan link yeniden gönderilir. Beş deneme 15 dakika, işçi ve izleme turuyla yaklaşık 20 dakika sürer; `dead_letters` uyarısı gerçek kutuya `[livecheck]` etiketiyle düşer.
- **v4.0.0'a not:** üretimin `.env`'inde `SMTP_FROM` eski adı taşıyorsa ürün sahibi yükseltirken değiştirir.

## Kanıt günlüğü

### C1 — ad

- **Önce kırmızı (AC27.11):** kod değişmeden `vitest run` beş dosyada (`monitor-inputs`, `monitor-shell`, `monitor-corrupt-run`, `outbox-worker`, `env`): 77 testten **23 düştü**, 54 geçti. Nedeni hepsinde eski addır, örneğin `expected 'SpendGate: onay bekleyen fatura' to be 'Savak: onay bekleyen fatura'`. Koddan sonra aynı beş dosya ve `smoke.test.ts` yeşil: 94/94.
- **Eski Masa, "önce":** `e2e/old-screens.spec.ts`, istemci `eef8647` ile aynıyken (`git diff eef8647 -- src/client src/contracts src/domain` boş). `SPENDGATE_SHOTS=var/reports/27/once` (git dışı); 1920×1500, sabit `ticari-satis-iskonto.xml`. Uyarı kutusu `display: none` (K2), saatler görünmez. İkinci koşu (`once-tekrar`) dört dosyada da bayt bayt aynı çıktı.

| Dosya | sha256 |
|---|---|
| `masa-tr.png` | `1b92bf515f9a1a80ae10c6edde0d71db0eabaec7154a6efa24d28f8acaf613c7` |
| `masa-en.png` | `8a0db815617da37589cfe59deb200abd0e9bc8384ec43ab1499baddfeaee65a9` |
| `masa-uyari-tr.png` | `b48e0a259b862b09900998127af2b6821cfab33203921beafbf8d0b1d62d4564` |
| `masa-uyari-en.png` | `a00aa0bb9d506a23eb4ffd0c607c426c44c1e2b4ac05d87c251e9fe0e6b61afc` |

C3 ve C4 sonunda ilk iki özet aynı kalmalıdır; son ikisi yeni metinle değişir.

### C2 — ortak kural ve belgeler

- **Önce kırmızı:** kod ve belge değişmeden `vitest run` üç dosyada (`client-time`, `old-screens`, `savak-layer`): 19 testten **7 düştü**, 12 geçti. Playwright `approver-layout` ve `einvoice-upload`: 11 testten **4 düştü**. Biri zemindir (`rgb(216, 214, 205)` yerine saydam ve beyaz), ikisi iki satırlık metindir. Dördüncüsü (AC16.1, ETTN ikizi) dolaylıdır: düşen testten sonra Playwright işçiyi yeniden başlatır, `beforeAll(resetDocuments)` belgeleri siler ve ikizin canlı eşi kalmaz. Kodla birlikte o da yeşildir. `tests/old-screens.test.ts` baştan yeşildir: `formatMoment`'ın eski ekrana girmesini engelleyen bekçidir. Günlükler: `var/reports/27/c2-kirmizi-{vitest,e2e}.log` (git dışı).
- **Koddan sonra:** Playwright `approver-layout`, `einvoice-upload`, `old-screens` ve `savak`: 22/22. `savak.spec.ts` "savak katmanı olmadan eski ekranlar bayt bayt aynı" testi #179 kuralıyla da yeşildir.
- **Eski Masa (ara karşılaştırma, `var/reports/27/c2`):** `masa-tr.png` ve `masa-en.png` yukarıdaki özetlerle aynı. Uyarının yeni özetleri: TR `02eb1e1f77ade9c4044c7dd5961b33309333a16df6429a6b0c9d63db30b9b5f2`, EN `80c242d21670ddbf64f6ebbf89fbd10ab0af7d9fe6d6a95761b6f4f144efd11a`.
- **Yamalar** (git dışı; `5da58c6` üstüne hazırlandı, C2 iki dosyaya da dokunmaz; `git apply --check` temizdi). Roadmap yaması r2'yi ürün sahibi `2a510f2`'de uyguladı. `188-gate-runner.patch`'i de ürün sahibi `6f5aae7`'den sonra uyguladı; `/slice-finish`'in commit'ine girer:

| Yama | sha256 |
|---|---|
| `var/patches/slice-27-roadmap-r2.patch` | `129612b06fd2a44340d613db4e1d9ec848cecee10f564a6e00ae89bfab048381` |
| `var/patches/188-gate-runner.patch` | `f1befa4eb62ff58cd073797343d28b88c45cca4d6ae0a1d567b3db2a5bbebbe6` |

  r2, ilk sürüme (`slice-27-roadmap.patch`, `dbaeb5b7…`; uygulanmaz) tek satır ekler: "Kapsam dışı" artık "767 px ve altının levhası" der (karar 1, ADR-0028 §2).

- **Plana ek:** ADR-0028 §11, ADR-0027 §5'i değiştirir; #188'in yaması `gate-runner`'a `var/` altına çıktı yazdırır, §5 ise "dosya değiştirmez" diyordu.
- Değişen kod dosyası: C1'de 6, C2'de 6 (`time.ts`, `savak.css`, `notice.tsx`, `einvoice-preview.tsx`, `documents.ts` TR ve EN); toplam **12 / 28**.

### C3a — karar, yerinde teyit, makbuz, link sayfaları

- **Önce kırmızı:** `src/` değişmeden `vitest run` iki dosyada (`count-suffix`, `savak-layer`): 33 testten **22 düştü**. Playwright 13 dosyada: 87 testten **47 düştü**, 40 geçti. Nedeni yeni sözlerin, `alertdialog`'un, yeni şeridin ve üçüncü `savak` katmanının yokluğudur. `einvoice-upload`'daki AC16.1 yine dolaylı düştü (C2'deki neden). Günlükler: `var/reports/27/c3a-kirmizi-{vitest,e2e}.log` (git dışı).
- **Koddan sonra:** aynı 13 dosya, `old-screens` ve `design-audit`: 90 geçti, 1 atlandı (`design-audit`'in elle açılan görüntü testi), düşen yok (`c3a-yesil-e2e.log`). `npm run check`: 2629 geçti, 1 atlandı; replay 34/34.
- **Koşuda bulunan:** şeritteki dil seçicinin yeri ilk yazımda Giriş'in ölçüsünü değiştirdi (AC25.4 yakaladı); itme başlığa taşındı, Giriş aynıdır.
- `Checks` (kapı satırı) `correction-history.tsx`'tedir: `approval-page.tsx` 350 satırı aşıyordu, yeni dosya açılmadı.
- **Ekran görüntüleri:** `var/reports/27/c3a-ekran/` (git dışı), 37 dosya; levhaların belgeleriyle, saat 17.12.2026 16:41'e sabit.
- Ana JS 525.762 → 537.839 B.
- ADR-0028 (Accepted) bu commit'te düzeltildi: §6'ya C-7'nin cümlesi, yeni §12 (C-6) ve §13 (C-8), sonuçlarda iki commit. ADR bu dalda doğdu ve henüz birleşmedi.
- Değişen kod dosyası: C3a'da 13 (`tokens.css`, `savak.tsx`, `approval.ts` TR ve EN, `queries/budget.ts`, `main.tsx`, `frame.tsx`, `signature.tsx`, `approver/` altında beş dosya); `savak.css` C2'de sayılmıştı. Toplam **25 / 28**.

### C3a düzeltmesi — üç bulgu (ürün sahibi ve eleştirmen, 2026-12-27)

- **D1, yarışan test:** `openStub` yalnız `page.goto`'yu bekliyordu; testin hemen ardından koyduğu rota sayfanın ilk isteğini yakalayabiliyordu. Eleştirmenin Linux makinesinde 5 koşunun 5'i düştü, bu Mac'te hiç görülmedi. `openStub` artık belgenin başlığını bekler; onu kullanan dört spec de düzelir. `--repeat-each=10`: 10/10.
- **D2 (C-10) ve D3 (odak), önce kırmızı:** `approver-window` ve `approver-decision`: 18 testten **6 düştü** (biri odak, beşi C-10), 12 geçti (`c3a-duzeltme-kirmizi-e2e.log`). Koddan sonra dört onaycı spec'i: 39/39 (`c3a-duzeltme-yesil-e2e.log`).
- Süreyle kapanan her şey `ApprovalSheet`'teki tek `expired` değerini okur. Açık soru (`asking`) da oradadır: Vazgeç'te soru ile süre cümlesi aynı çizimde yer değiştirir, odak boşta kalmaz.
- Süre testleri `approver-decision`'dan `approver-window`'a taşındı (350 satır sınırı). Yeni kod dosyası yok: **25 / 28**.

### C3b — fatura bölmesi

- **Önce kırmızı:** `src/` değişmeden `approver-pane` ve `approver-layout`: 40 testten **34 düştü**. `einvoice-upload` ve `upload-preview`'dan seçilen 6 testten **3 düştü**; biri AC16.1'dir ve dolaylıdır (C2'deki neden). `einvoice-upload`'ın ilk testi (e-Fatura onaycıda kapalı gelir) bu seçime girmedi, kırmızısı görülmedi. Günlükler: `var/reports/27/c3b-kirmizi-e2e-{1,2}.log` (git dışı).
- **Koddan sonra:** sunucusuz dört onaycı spec'i 53/53; öteki 13 dosya 66 geçti, 1 atlandı (`design-audit`'in elle açılan testi). D1 testi `--repeat-each=10`: 10/10.
- **PDF'in yedeği (denendi):** görüntüleyicisi olan tam Chromium'da 410, 429, 500 ve kopan bağlantı `<object>`'in içindeki yedeği gösterir; nesne yeniden kurulunca (`key`) yeni istek gider ve dosya açılır. Playwright'ın kabuk tarayıcısında görüntüleyici yoktur, orada yedek hep görünür; "Fatura alınamadı." dalı testte `pdfViewerEnabled` değiştirilerek ölçülür. Safari ve Firefox denenmedi.
- **K2:** `masa-tr.png` ve `masa-en.png` C1'in özetleriyle, iki uyarı C2'ninkilerle aynı (`var/reports/27/c3b-k2/`).
- **Ekran görüntüleri:** `var/reports/27/c3b-ekran/`, 36 dosya, tam Chromium ile; PDF gerçek görüntüleyicide çizildi. Koşuda bulunan iki sapma düzeltildi: "Faturayı göster" 1200 px ve üstünde tablonun hizasında, "Kapat" altında levhadaki ende.
- e-Fatura bölmesinin dosya bilgisi levhadaki gibi "e-Fatura"dır; "PDF · 240 KB" biçimi PDF ve görseldedir.
- `FileSplit`'in onaycıda kalan izleri (`container-type`, `.sv-ap-flow`) çıktı; `file-preview.tsx`'ten yalnız `fileSummary` alınır.
- Ana JS 537.839 → 542.079 B (önce 525.762).
- Yeni kod dosyası 1 (`invoice-pane.tsx`). Toplam **26 / 28**.

### C4a — iki bulgu, yakınlaştırmadan önce (eleştirmen, 2026-12-27)

C4 iki commit'tir: C4a bu iki düzeltme, C4b yakınlaştırma ve örneği. "■ DUR ve SOR" ikisinde de vardır.

- **B1, yarışan test:** `approver-layout`'taki `places()` yazı tipi gelmeden ölçebiliyordu (`font-display: swap`). Eleştirmenin Linux makinesinde 12 koşunun 7'si düştü, bu Mac'te hiç görülmedi. Yarış, belge `load` olayından sonra gelince çıkar; yeni test bunu kurar ve yazı tiplerini 1 saniye geciktirir. Düzeltmesiz "Kalemler" önce 58,9 px, sonra 59,9 px ölçüldü. Ölçümler artık `fontsReady`'yi bekler: `places`, `controls`, `heightOf` ve `approver-pane`'in konum ölçen iki testi. `controls` ve `heightOf` gecikmede de aynı ölçüyü verdi, yani onlarda bekleme önlemdir. Linux koşusu push'tan önce ayrıca yapılır.
- **B2, kaybolan odak:** süre dolduğunda odak "Onayla", "Reddet", "Faturayı göster", fatura bölmesi ya da bölmenin "Kapat"ındaysa sayfanın gövdesine düşüyordu. Kural ADR-0028 §14'tedir. Kalkan her parça, sayfadan ayrılmadan önce odağı taşıyıp taşımadığını `lost`'a yazar (`useLostFocus`, `decision.tsx`), tek etki onu okur ve siler.
- **İki seçim:** (1) Düğmeler süre dolunca yeniden kurulur (`key`): `disabled` odağı düşürmeden önce eskiler ayrılır ve odağı söyler. (2) Bir parça yalnız kendi izini geri alır; StrictMode temizliği parça gelir gelmez bir kez koşturur, `true` yazan bir ref orada bayat kalırdı.
- **Önce kırmızı:** `src/` değişmeden `approver-window` ve `approver-layout`'ta **12 test düştü**: 11'i odak, biri `places`. "Odak başka yerdeyse yerinde kalır" ve "gövdedeyse alınmaz" testleri baştan yeşildi, koruma içindir. Günlük: `var/reports/27/c4a-kirmizi-e2e.log` (git dışı).
- **Koddan sonra:** sunucusuz dört onaycı spec'i 67/67; öteki 23 spec 99 geçti, 1 atlandı (`c4a-yesil-e2e-{1,2}.log`). Dört spec üretim paketinde de koştu, StrictMode orada yoktur: 66/66 (giriş isteyen AC27.14 dışında). Yeni testler ve ADR-0028 §3 aynı pakette 10'ar kez: 170/170.
- **K2:** dört özet C3b'dekiyle aynı (`var/reports/27/c4a-k2/`). Ana JS 542.079 → 542.409 B.
- **Görülen tuhaflık, bu dilimde düzeltilmez:** `e2e/approval-resend.spec.ts:33-38` (`copyAllAndClose`) düğmeleri "Linki kopyala" adıyla `.all()` ile alır; kopyalanan düğmenin adı "Kopyalandı" olunca sıradaki bulunamaz. Eleştirmenin Linux makinesinde 5 koşunun 2'sinde düştü. Issue #190'dır; PR'ın `oddities` listesine girer.
- Yeni kod dosyası yok: **26 / 28**. `approval-page.tsx` 349 satırdır; C4b ona satır eklerse sınır (350) aşılır.

### C4b — örnek PNG (yakınlaştırmadan önce)

- `invoicePng` (`src/db/demo-files.ts`) 1240 × 1754'lük gri bir sayfaya fatura no, tarih, net, KDV ve toplamı yazar; satıcı adı ve VKN yoktur. Harfler 35 px'tir. Harf tablosu `src/eval/synthetic-doc.ts`'ten kopyadır: uygulama `src/eval`'i içe aktaramaz (AC17.8), ortak yere taşımak 29. kod dosyası olurdu.
- `waiting` örneği `sample-07-waiting.png` oldu ve kaydın kendi değerlerini yazar. Öteki on iki örnek aynıdır.
- **Önce kırmızı:** `src/` değişmeden `demo-files`, `livecheck-samples` ve `server-bundle-entries`: 29 testten **9 düştü**. Sekizi `invoicePng` henüz olmadığı içindir (zayıf kırmızı), biri `.png` örnek olmadığı için. İmajın girişlerinden `demo-files.ts`'e ulaşılmadığını söyleyen satır baştan yeşildi, koruma içindir. Günlük: `var/reports/27/c4b-png-kirmizi-vitest.log` (git dışı).
- **Koddan sonra:** aynı üç dosya ve `domain-file-signature`: 31/31.
- Yazı, tarayıcının küçülttüğü 640 px'te (1024) ve 495 px'te (1440) gözle okundu: `var/reports/27/c4b-png/`.
- `src/client/` değişmedi; onaycı spec'leri ve K2 yakınlaştırmanın durağında koşar.
- Yeni kod dosyası 2. Toplam **28 / 28**.

### C4b — yakınlaştırma

- `invoice-pane.tsx`: `Picture` yüklenemeyen dosyayı, `Zoomed` araç satırını, pencereyi ve basamağı tutar. `approval-page.tsx` değişmedi. Yeni kod dosyası yok, toplam **28 / 28**.
- Basamak `flushSync` ile hemen çizilir, kaydırma aynı işleyicide yazılır: çizimden önce gelen ikinci tekerlek olayı yeni basamaktan başlar.
- Tekerleğin eşiği 30 birimdir, olay başına en çok bir basamak; yön değişince birikim sıfırlanır.
- Testler: yeni `e2e/approver-zoom.spec.ts`; `approver-layout` (boylar, 1200+ penceresi) ve `approver-window` (odak) genişledi, ortak yardımcılar `support/approval-view.ts`'te.
- **Önce kırmızı:** kod yokken 69 testten **22 düştü**, 22'si de yeni ya da genişletilmiş testlerdir (`var/reports/27/c4b-zoom-kirmizi-e2e.log`, git dışı). Çoğu araç satırı ve pencere henüz olmadığı içindir (zayıf kırmızı).
- **Bilinen sınırlar:** (1) Pencerenin kayamadığı yönde, yani görsel dar ya da kenardayken, imlecin altındaki yer kayar. (2) Yer kaplayan kaydırma çubuğu (Windows) çıkınca iç en daralır, ilk basamak 1,25'ten az büyütür; ölçülmedi. (3) Safari'de iki parmakla açma tekerlek olayı değildir, sayfanın kendisini büyütür; denenmedi.
- **Z1 (eleştirmen):** tarayıcı dokunan parmağı kendiliğinden yakaladığı için ilk dokunuşta pencere sıçrıyordu; sürükleme artık yalnız farenin başlattığı harekettir. Testi gerçek dokunuşladır (CDP), %100 ve %200'de önce kırmızı görüldü.
- **Koddan sonra, `1df9f48`:** sunucusuz dört onaycı spec'i iki tekrarla 164/164; `approver-decision`, `-invoice` ve `-receipt` tek işçiyle 16/16 (`c4b-zoom-e2e-{yerel,gercek}.log`). `npm run check`: 2637 geçti, 1 atlandı; replay 34/34 (`c4b-zoom-commit.log`). Koddan sonraki ilk koşuda 2 test kendi hesabından düştü; testler düzeltildi, ürün kodu değişmedi.
- **Koddan sonra, `6f5aae7` (Z1):** aynı dört spec 166/166, aynı üç spec 16/16 (`c4b-z1-yesil-{yerel,gercek}.log`). `npm run check`: 2637 geçti, 1 atlandı; replay 34/34 (`c4b-z1-commit.log`).
- **K2:** `1df9f48`'de çekildi; dört özet C4a'dakiyle aynı (`var/reports/27/c4b-k2/`), yani `masa-tr.png` ve `masa-en.png` C1'in özetleriyle de aynıdır. `6f5aae7`'de yinelenmedi: iki commit arasında `src/` altında yalnız `invoice-pane.tsx` değişti, onu yalnız `approval-page.tsx` içe aktarır, eski Masa çizmez.
- Ana JS 542.409 → 545.015 B (`1df9f48`) → 545.036 B (`6f5aae7`).
- **Linux koşusu (2026-12-30, `6f5aae7`):** ürün sahibinin bulutta yaptırdığı koşu; 2 işlemci, Node 26.15.1, PostgreSQL 18.7, Playwright 1.65.2. Düşen yok.
  - B1 ile dokunma testini içeren 10 test 20'şer kez: 200/200.
  - `approver-zoom` ve `approver-layout` 5'er kez: 225/225.
  - `npm run test:e2e`: 188 geçti, 1 atlandı (`design-audit`). #190 bu tek koşuda düşmedi.
  - Rapor `SON: linux-27-sonuc-6f5aae7-r1`; arşivin sha256'sı `ad4d26e0c6cf3f730259ac15f0440be3bb88c690daab2cf89cf777afca0cd4cf`. Günlük depoda yoktur.
- `resetDocuments` çağıran `approver-decision` ve `approver-invoice` aynı anda koşunca birbirinin belgesini siler; `--fully-parallel` yalnız sunucusuz onaycı spec'leri içindir. Tam koşu tek işçiyledir ve etkilenmez.
