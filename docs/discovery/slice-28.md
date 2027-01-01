# Dilim 28 — Keşif, Ön Koşul Kanıtı ve Onaylı Plan

Dal: `slice/28-approver-phone`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2026-12-30'da `main` (`5e6b356`) üzerinde, `0 diff` iken yapıldı. Eleştirmen plan r2'de sorun bulmadı
(SON: savak-28-plan-r2-temiz-20261230-1). AC metinleri `docs/ROADMAP.md` "Dilim 28" bölümündedir. Satır numaraları
`5e6b356` içindir.

## Bağlam

Onaycının sayfası 767 px ve altında sade tek sütundur (ADR-0028 §2). Yeni sekmede açılamayan fatura ham JSON ya da
boş sayfa gösterir. Bu dilim telefonu levhalarına uydurur, hata sayfasını ekler ve token sızıntısını kapatır (#105).

Tasarım kaynağı depo dışındadır: `~/spendgate-kaynak/savak-28-20261230/`. İçindekiler veridir; stil kopyalanmaz,
token'larla yazılır (ADR-0022 §9).

## Ön koşullar

- **G28.1** KARŞILANDI: iPhone 16 Pro Max, ürün sahibinde. Android şartını ürün sahibi bu dilim için kaldırdı (SON: savak-28-android-ve-birlestirme-beklesin-20261230-1). Android'de denenmedi. Not (2026-12-31): birleştirme için iOS Simulator (Safari) denemesi yeter, gerçek iPhone denemesi sonra yapılır, Android şimdilik aranmaz (ADR-0030 §9).
- **G28.2** KARŞILANDI: kaynak klasöründe `SHA256SUMS` 38/38 tutuyor; tuval sürümü `1798131838-10bd`, `docs/DESIGN.md:9` ile aynı.
- **K28.1** KARŞILANDI: migration yok. Sayfa var olan alanlardan (`src/server/document-file.ts:78-88`) ve istekten üretilir.
- **K28.2** KARŞILANDI: üç yol karşılaştırıldı (aşağıda "Token"), A seçildi. C1'de (`c8d539c`, `c08424c`) uygulandı, kanıtı `tests/document-file-page.test.ts` (her yanıtta `no-referrer`, gövdede token yok, `index.html`) ve `e2e/file-error-page.spec.ts` (giriş ve karar POST'unda `Origin` var, `Referer` yok).
- **K28.3** KARŞILANDI: gezinme ve veri isteği ayrımı ile CSP aşağıda. C1'de uygulandı, kanıtı `tests/document-file-page.test.ts` (iki gezinme ve beş veri isteği biçimi, CSP özetleri), `tests/file-error-page-colours.test.ts` ve `e2e/file-error-page.spec.ts` (tarayıcı CSP reddi yok).

## Keşif (`file:line`)

- Tek dosya rotası: `src/server/documents.ts:170` → `document-file.ts`. Hata JSON'dur (`:76`, `:88`), güvenlik
  başlıkları yalnız 200'dedir (`:97-108`), blob yoksa 500 boş gövdedir (`:93`); yakalanmayan hata düz yazıdır
  (`src/server/app.ts:108-112`).
- İstek logu rota şablonunu yazar, URL'yi yazmaz (`src/server/log.ts:47`). Caddy erişim logu tutmaz (`Caddyfile:8-12`).
- Token sorgu dizesindedir: `src/client/queries/documents.ts:13-16`, `approval-page.tsx:208`.
- Dil yalnız `localStorage`'dadır (`src/client/i18n/provider.tsx:5-29`); sunucu bilmez.
- Teyit yerindedir, odak tuzağı yoktur (`approver/decision.tsx:183-226`); hata sonrası odak koşulu `:178-181`.
- Yakınlaştırma yedi basamaktır, dokunma hareketi yoktur (`approver/invoice-pane.tsx:152-290`).
- Saklama yalnız `DISCARDED` ve `PARSE_FAILED` belgededir (`src/domain/retention.ts:26-27`): onaycı `FILE_PURGED`
  göremez.
- Playwright yalnız Chromium'dur (`playwright.config.ts:33-42`).

## Ürün sahibinin kararları

- Android denemesi ve kurulumu bu dilimde yok; ROADMAP değişmez, "Android'de denenmedi" ADR-0030'a ve PR'a yazılır.
  Not (2026-12-31): bu karar değişti; ROADMAP ve MILESTONES'ın Dilim 28 satırları yamayla değişir (ADR-0030 §9).
- Düğmelerde levhaya uyulur: karar çubuğunda Reddet ve Onayla yan yana; teyit penceresinde 767 px'e kadar alt alta,
  ana düğme üstte. `docs/DESIGN.md` §10.1'e istisna yazılır (SON: savak-28b-dugme-karari-20261230-1).

## Onaylı plan (r2)

### Kararlar

- **Yakınlaştırma:** yedi basamak kalır. İki parmağın oranı en yakın basamağa yuvarlanır, orta nokta
  `scrollLeft/Top` ile tutulur; çift dokunuş %100 ↔ %200. Telefonda %100 görselin pencerenin enine ve boyuna birlikte
  sığmasıdır (en çok 640 px en), oranı korunur.
- **Hata sayfası:** yalnız gezinmede (`Sec-Fetch-Dest: document`; başlık yoksa `Accept: text/html`). Öteki istekler
  aynı durum kodunu ve JSON'u alır. `?approval` varsa onaycı: 401, 403, 410 `TOKEN_GONE` "Link geçersiz"; 404 ve 500
  "Fatura alınamadı". Operatör: 401 "Oturumunuz kapandı", 410 `FILE_PURGED` saklama cümlesi, 404 ve 500 "Fatura
  alınamadı". "Yeniden dene" yalnız "Fatura alınamadı"dadır. Operatör cümleleri `FaturaTelefonHaller:460`'tan harfi
  harfine.
- **CSP:** `default-src 'none'`, stil ve betik özetle (`sha256-…`), `base-uri`, `form-action`, `frame-ancestors`
  `'none'`. "Yeniden dene" `href=""` bağıdır; küçük betik yalnız "Fatura yükleniyor…" yazar.
- **Dil:** yalnız yeni sekme bağlarına `lang=tr|en`; yoksa `tr`.
- **Token:** A, sorguda kalır, sızıntı kapanır. B (kısa ömürlü çerez) yeni uç ve ADR ister; C (başlıkla indirme) yeni
  sekmeyi ve ham `fetch` yasağını bozar. Dosya rotasının her yanıtına ve `index.html`'e `no-referrer`.
- **Teyit penceresi** (≤767): altta sabit, örtülü, `aria-modal`, Sekme içinde döner; hata sonrası odak ana düğmeye
  döner; 768 ve üstüne çevrilince örtü ve tuzak kalkar, soru ve hata durur; arka sayfa kaymaz; pencere kendi içinde
  kayar.
- **Görüntüleyici** (≤767): alttaki sayfa görünmez ve odaklanmaz; "Kapat" kaydırmayı ve odağı geri verir.
- **Karar çubuğu:** boyu tek token (`--sv-ap-bar-h`); sayfanın alt payı ve `scroll-padding-bottom` aynı token'dır.
- **Levha maddeleri 6–9:** düzeltme geçmişi telefonda alan alan kart; hata sayfasının şeridinde yalnız "Savak";
  ticari uyarı 768 ve üstünde bölmede bugünkü gibi (`docs/DESIGN.md:300`); 375 altında sayfa adı yalnız ekran okuyucuya.
- **Eski bulgular:** 320 px/27 px ve #193 bu dilimde; #191 değil.

### Kod dosyaları (15/15; 16. gerekirse dur ve sor)

`src/server/file-error-page.ts`, `document-file.ts`, `app.ts`; `approver/approval-page.tsx`, `document-details.tsx`,
`invoice-pane.tsx`, `zoomed-picture.tsx`, `decision.tsx`, `correction-history.tsx`, `approver.css`; `tokens.css`,
`preview/file-preview.tsx`, `i18n/tr/approval.ts`, `i18n/en/approval.ts`, `index.html`.

### Bölme

`approval-page.tsx` 349 → `document-details.tsx`; `invoice-pane.tsx` 337 → `zoomed-picture.tsx`;
`e2e/support/approval-view.ts` 348 → `approval-docs.ts`; `approver-zoom.spec.ts` 350 → `approver-touch.spec.ts`.

### Bilerek değişecek testler (768 ve üstü aynı)

- `approver-layout:189-212`: teyit açıkken dil değişmez; önce Vazgeç, dil, yeniden sor. Yer ölçümü aynı.
- `approver-layout:287-307`: fatura açıkken "Reddet" yok; e-Fatura aç, ölç, kapat; PDF'te düğme yerine bağ.
- `approver-layout:55-81`: yalnız görünen öğeler; sayfa ve çubuk kendi içinde binmez, her sayfa öğesi çubuğun üstüne
  kaydırılabilir.
- `approver-layout:101-125` (375): PDF'te bölme yok, bağ ≥44; e-Fatura görüntüleyicisinde tam olarak "Kapat" ve XML bağı.
- `approver-pane:157-185` (375): "Onayla" kapatınca etkin; oran çizilen görselden.
- `approver-pane:193`: `href` sonuna `&lang=tr`.
- `approver-zoom:97-124`: aynı kalır; 320 ve 375'te çizilen görselin sığdığı eklenir.

### Testler

- AC28.1, 28.2: `tests/document-file-page.test.ts`; e2e 401 ve 410.
- AC28.3: görsel 410, "Link geçersiz", 375 ve 1440; onay görünümü yalnız bir kez yeniden istenir.
- AC28.4: iki parmak, çift dokunuş, `visualViewport.scale` 1; A4, 1600×900, 400×1600.
- AC28.5: 375'te "Faturayı göster" yeni sekme açar, bölme yok.
- AC28.6, 28.9: 320/375/430/767 yatay kayma 0, hedef ≥44, karar 52, "Yeniden dene" 48, "yeni sekmede açılır";
  320'de son satır çubuğun üstünde; açılışta süresi dolmuş = sayfada dolan.
- AC28.7: alttan pencere, Vazgeç odağı, Esc, Sekme, 429 sonrası odak, 956'ya çevirme, 320×480.
- AC28.8: log'da token yok, her yanıtta `no-referrer`; giriş ve karar POST'unda `Origin` var, `Referer` yok.

### Commit'ler

C0 (bu belge), C0b (bölmeler), C1 (AC28.1, 28.2, 28.8) `■ DUR ve SOR`, C2 (AC28.5–28.7, 28.9) `■ DUR ve SOR`,
C3 (AC28.3, 28.4) `■ DUR ve SOR`.

### Levhadan sapmalar

Basamaklı iki parmak; büyütülmüş görselde boş kaydırma payı; hata sayfasında sistem yazı tipi; 768 ve üstü bölmede
ticari uyarı; levhanın `100vh` iç kaydırması yerine olağan sayfa kaydırması.

Levha karşılaştırmasından sonra eklenenler (2026-12-31; 43 hâl, 375 px):

- **Hata sayfası, operatör:** "Yeniden dene" içeriği kadar geniştir, levhasında tam genişliktedir. İki levha birbiriyle
  çelişir: onaycının sekme levhasında düğme içeriği kadardır. İki taraf tek stil kullanır, onaycınınkine uyulur.
- **Teyit penceresi, "Karar gönderiliyor…":** levhadan 6 px aşağıdadır. Satırın yeri baştan ayrılıdır; levhanın eksi
  payı uygulanmadı.
- **Karar çubuğu** 128 px'tir (levhada 106,5): altındaki cümleye baştan iki satır yer ayrılır (`docs/DESIGN.md` §9.2).
- **Teyit penceresi** levhadan yüksektir: hata cümlesinin ve "gönderiliyor" satırının yeri baştan ayrılır (ADR-0028 §6).
- **Büyük tutar** 34 px'tir (levhada 38; `docs/DESIGN.md` §3, §10.2).

## Canlı kontrolün tekrarı (2027-01-01)

İlk canlı kontrolde görülemeyen ya da sonucu okunamayan maddeler için hazırlık. Buradaki hiçbir satır "geçti" demek
değildir.

- **Rapor:** her maddede sonuç ve ölçüler ilk cümlelerdedir, hazırlık farkı sondadır. Sonuç metni kısadır ve cümlenin
  ortasında kesilmez; sığmayan madde parçalara bölünür. Bakılamayan parçaya "bakılmadı", yapılamayana "yapılmadı" yazılır.
- **Onaycı linki:** "en son e-posta" alınmaz; `expired` örneğinden sonra da Operations örnekleri sunulur
  (`src/db/livecheck-samples.ts`). Gövdesinde `SMP<yıl><ay>0007` yazan e-postanın linki kullanılır
  (`src/server/approval-link.ts`).
- **Sıra:** yığın `--samples` ile yeniden kurulur. `SMP<yıl><ay>0008` (yedek onaycılı Facilities belgesi, PDF) açık
  link isteyen maddelerde kullanılır (3, 7, 9, sekme değiştirme). Kopan karar maddesi (10) linki tüketir; onun belgesi
  `SMP<yıl><ay>0001`'dir (Operations, PDF): operatör önce onaya sunar, link o numarayı yazan e-postadan alınır.
- **Çıkıştan sonra açık PDF sekmesi:** PDF'i sekmede gösteren bir tarayıcı ya da simülatördeki Safari (aracın hazır
  operatör girişiyle). PDF sekmede görünür, öteki sekmede çıkış yapılır, PDF sekmesi yenilenir.
- **İki parmak (AC28.4):** iOS Simulator'da çift dokunuştan ayrı denenir. Araç yapamıyorsa "yapılmadı" yazılır.

### İkinci koşudan sonra değişen maddeler

Numaralar ikinci listenindir. Beklentiler eleştirmenin bulgularından yazıldı; ürün kodu değişmedi.

**Madde 6, açılan fatura (768 × 900).** 768'de fatura kapalı gelir; açılınca kararın altında, sayfanın içinde tam
genişlikte durur, örtü yoktur. Odak bölmeye gider, sayfa bunun için biraz kayabilir; yukarı kaydırınca üst şerit ve
karar yerindedir, Reddet ve Onayla basılabilir. 1440 parçası aynı kalır. e2e: `e2e/approver-layout.spec.ts`.

**Madde 7, sayfanın içindeki PDF (AC28.5).** İki ayrı sonuç yazılır:

- **7a yerleşim:** bölme 1440'ta yanda, 768'de kararın altındadır. 375'te bölme yoktur, bağın yanında "yeni sekmede
  açılır" yazar.
- **7b çizim:** önce `navigator.pdfViewerEnabled` değerinin `true` olduğu görülür. 1440'ta açılışta, 768'de "Faturayı
  göster"den sonra `SMP<yıl><ay>0008`'in bölmesinde "sample-08-fixed.pdf" yazısı okunur. PDF gösteren tarayıcı yoksa 7b
  "yapılmadı" kalır ve ürün sahibinin tarayıcısına bırakılır; aynı tarayıcıyla yinelenmez.

**Madde 3, 8, 11 ve 19, metni kesik gelen sonuçlar.** Tam kayıtta şu parçalar okunur; kayıtta yoksa madde yinelenir:

- **3:** `SMP<yıl><ay>0008`'de bağın yanında "yeni sekmede açılır" ve "Düzeltme geçmişi" kartı.
- **8:** 4. adımın iki cümlesi, ayrı ayrı ve tam.
- **11:** "Oturumunuz kapandı." ve altında "Bu sekmeyi kapatın; Savak'ta yeniden giriş yapın."
- **19:** yenilenen PDF sekmesinde "Link geçersiz" ve altındaki iki cümle: "Link yenilenmiş, faturaya karar verilmiş ya
  da onay süresi dolmuş." / "Son gelen e-postadaki linki deneyin; o da açılmazsa operatöre sorun."

### Üçüncü koşudan sonra değişen maddeler

Numaralar üçüncü listenindir. Buradaki hazırlık ikinci listenin token ve kopan ret maddelerinin yerine geçer.

**Sıra.** Üçüncü koşuda `SMP<yıl><ay>0001` reddedildi ve `…0007` onaylandı; yığın bu yüzden `--samples` ile yeniden
kurulur. `…0007`'nin linkini isteyen maddeler (10, 11) o linki tüketen 18. maddeden önce yapılır.

**Madde 10, 768 px ve üstünde görsel (AC28.4).** `…0007`'nin linki. İki parça ayrı sonuç alır.

- **10a:** 768'de fatura kapalı gelir, 1440'ta yanda açık gelir. İkisinde de %125, %150 ve "Sığdır"; "Onayla" teyidi
  sayfanın içindedir, "Vazgeç" ile kapatılır; "Kapat" ve "Faturayı göster" ile görsel yeniden açılır.
- **10b, fareyle sürükleme:** büyütülmüş görsel sol düğmeyle sürüklenir. Sürükleyebilen bir tarayıcı yoksa "yapılmadı"
  yazılır ve ürün sahibinin tarayıcısına bırakılır. Ok tuşuyla kaydırma yerine geçmez. e2e:
  `e2e/approver-zoom.spec.ts` "the left button of the mouse drags an enlarged picture, also outside its window".

**Madde 11, açılamayan görsel (AC28.3).** 375 px, `…0007`'nin linki, fatura daha önce açılmamış yeni bir sekme.

1. Karar sayfası açılır ve yerleşmesi beklenir.
2. Tarayıcı çevrimdışı yapılır ya da bütün istekler kesilir. Karar sorgusu çevrimdışıyken de gönderilir
   (`src/client/queries/budget.ts`, `networkMode: "always"`).
3. Bozmanın tuttuğu maddeye başlamadan görülür. Konsolda:
   `fetch("/approvals/" + "x".repeat(43)).then((r) => r.status, () => "ağ hatası")` → `"ağ hatası"`. Bir sayı gelirse
   tutmuyordur.
4. "Faturayı göster" → "Fatura alınamadı." ve "Yeniden dene"; düğmenin boyu ölçülür (48 px).
5. Kesme kaldırılır, "Yeniden dene" → görsel çizilir.

Tarayıcı aracı 2. adımı yapamıyorsa listenin 12. maddesinde sonunda tutan bozma yolu kullanılır; 3. adım yine önce
yapılır.

**Madde 15, token sızıntısı (AC28.8).** Ağ kaydı olmayan tarayıcı aracıyla değil, komut satırıyla yapılır. Açık link
gerekir: `…0008`; karar verilmiş belgenin linki kullanılmaz. Token çıktıya ve rapora yazılmaz. Komutlar `/` klasöründen,
aynı kabukta koşar; `<ID>` e-postanın Mailpit kimliğidir.

- **(a)** dosya 200 ve `no-referrer` döner:

  ```bash
  LINK=$(docker compose -p spendgate-livecheck exec -T mailpit wget -qO- http://127.0.0.1:8025/view/<ID>.txt |
    grep -oE 'http://localhost:3300/approve/[A-Za-z0-9_-]{43}' | head -1)
  TOKEN=${LINK##*/}
  DOC=$(curl -s "http://localhost:3300/approvals/$TOKEN" |
    node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).documentId')
  curl -s -o /dev/null -w '%{http_code} %header{referrer-policy}\n' \
    "http://localhost:3300/documents/$DOC/file?approval=$TOKEN"                    # 200 no-referrer
  ```

- **(b)** `curl -si -H 'Accept: */*' http://localhost:3300/documents/00000000-0000-4000-8000-000000000000/file` → 401,
  gövdede `UNAUTHENTICATED`, başlıkta `Referrer-Policy: no-referrer`.
- **(c)** (a)'dan sonra, depo klasöründe, günlük bir kez okunur ve iki sayım aynı metinde yapılır:

  ```bash
  LOG=$(npm run -s smoke -- --livecheck logs)
  printf '%s\n' "$LOG" | grep -cF '"path":"/documents/:id/file","status":200'          # en az 1
  printf '%s\n' "$LOG" | grep -cE 'approval=|/(approve|approvals)/[A-Za-z0-9_-]{43}'   # 0
  ```

  İlk sayım 0 ise günlük boştur ya da yanlış yığındır; ikinci sayımın 0'ı o zaman bir şey kanıtlamaz. `grep -c` 0
  yazınca çıkış kodu 1'dir, hata değildir.
- Tarayıcının gönderdiği `Referer` ve `document.referrer` okunamıyorsa "bakılmadı" yazılır.
  `e2e/file-error-page.spec.ts` yalnız giriş, onay ve ret isteklerini ölçer; bütün isteklerin aynı adrese gittiğini
  göstermez.

**Madde 17, telefonda kopan ret (AC28.7, AC28.2).** `…0001` önce onaya sunulur. Kesilen adres
`POST /approvals/<token>/reject`'tir, desen `**/approvals/*/reject`. `/approve/<token>` sayfanın adresidir, karar isteği
değildir.

1. 375 px'te onay sayfası açılır, PDF yeni sekmede açılır.
2. Kesme kurulur ve teyide basmadan denenir. Onay sayfasının konsolunda, hiçbir belgenin olmayan adrese:
   `fetch("/approvals/" + "x".repeat(43) + "/reject", { method: "POST" })`. Ağ hatası verirse desen tutuyordur; 404
   gelirse tutmuyordur ve devam edilmez.
3. "Reddet"e basılır, pencerede "Reddet" ve "Vazgeç"in kutuları ölçülür, sonra teyit verilir.
4. "Sunucudan yanıt gelmedi; karar kaydedilmiş olabilir. Yeniden deneyin." okunur; iki kutu yeniden ölçülür (aynı
   yerde), odak "Reddet"tedir.
5. Kesme kaldırılır, yeniden "Reddet" → ret makbuzu, 13.260,00 tutarı ve damga.
6. PDF sekmesi yenilenir → "Link geçersiz".

Her parça rapora ayrı cümleyle, kesilmeden yazılır. `Origin` ve `Referer` bu maddenin beklentisi değildir:
`e2e/file-error-page.spec.ts` "AC28.8: login and … carry an Origin and no Referer" testleri giriş, onay ve ret
isteklerinde sınar. Kopan ret 375 px'te `e2e/approver-sheet.spec.ts` içinde de sınanır.

**Madde 2 ve 14, sonu okunmayan sonuçlar.** Tam kayıtta okunur; kayıtta yoksa yalnız bu parçalar yinelenir.

- **2:** sayfa 46 px kaydırılmışken "Faturayı göster" ve "Kapat" cümlesinin sonu. "Kapat"tan sonra sayfa başka yerdeyse
  madde yeniden açılır.
- **14:** dördüncü hâlin sonu ve konsol sonucu. Konsolda stil ya da betik engeli varsa madde yeniden açılır.

## Gerçek iPhone'da denenecekler

Birleştirmeyi durdurmaz (ADR-0030 §9), açık iştir. Hiçbiri yapılmadı.

1. Görsel iki parmakla ve çift dokunuşla büyür: yalnız fatura büyür, parmakların altındaki nokta yerinde kalır (AC28.4).
2. Sayfa aşağı kaymışken "Onayla" penceresi açıkken PDF sekmesine gidip dönmek: sayfa ve pencere yerindedir (AC28.5;
   simülatörde yalnız `scrollY` 0'da denendi).
3. Sayfanın sonuna parmakla kaydırmak: son satır karar çubuğunun üstünde kalır (AC28.9; simülatörde parmakla
   kaydırılamadı).
4. Safari'de şifreyle giriş: Masa açılır. Girişi ürün sahibi yapar.
5. Onayla ve Reddet, Safari'nin alt çubuğunun üstünde tam görünür.
6. Onay penceresi açıkken arkadaki sayfa kaymaz.
7. "+" düğmesine altı hızlı dokunuş oranı %400'e çıkarır (AC28.4). Simülatörde dört turun ilkinde bir dokunuş sayılmadı,
   oran %300'de kaldı; sonraki üç turda yinelenmedi, nedeni belli değil.
