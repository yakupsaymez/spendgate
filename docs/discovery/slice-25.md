# Dilim 25 — Keşif, Ön Koşul Kanıtı ve Onaylı Plan

Dal: `slice/25-foundation-login`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2026-12-24'te `main` (`c333e48`) üzerinde, `0 diff` iken yapıldı. Plan tur 2'yi ürün sahibi 2026-12-24'te onayladı; eleştirmenin tur 1 bulguları (B1–B15) plana, tur 2 notları (N1–N5) bu dosyaya işlendi. AC metinleri `docs/ROADMAP.md` "Dilim 25" bölümündedir. Satır numaraları `c333e48` içindir.

## Bağlam

Ürün Savak adını ve arayüzünü alıyor (ADR-0022, ADR-0023). Bu dilim temeli kurar: `savak` stil katmanı, renkler, üç yazı tipi ve ilk bileşenler. Hepsi en küçük tam sayfada, Giriş'te kanıtlanır. Öteki ekranlarda yalnız üst çubuktaki ad ve logonun biçimi, ticari fatura uyarısındaki ad ve sayfa başlığı değişir.

Tasarım kaynağı: `~/spendgate-kaynak/savak-25-20261224/` (salt okunur, depo dışı), tuval sürümü `1798131838-10bd`, `SHA256SUMS` 27/27 OK. Levhalar: `Giris`, `GirisTelefon`, `GirisTelefonHaller`, `BHY_Giris`.

## Ön koşullar

- **G25.1** KARŞILANDI: ürün sahibi dilimi 2026-12-24'te açtı (oturum notu).
- **G25.2** KARŞILANDI: v3.0.0 imajı ve yedeği `~/spendgate-arsiv` içinde; dosya adları ve tam SHA256 aşağıdaki "Arşiv" tablosunda. 2026-12-24'te salt okunur yeniden doğrulandı: imajın etiketleri `spendgate:3.0.0` ve `spendgate-ops:3.0.0`, yedeğin dört dosyası `SHA256SUMS` ile 4/4 OK.
- **K25.1** KARŞILANDI: migration, şema ve sunucu değişikliği yok. Sunucu `endedOwnSession` alanını zaten döndürüyor.
- **K25.2** KARŞILANDI: `tests/design-tokens.test.ts:64-68` ve `tests/client-fonts.test.ts:25-34` tam liste sayar. Eşik listesi `sv-` öneksiz token'larda aynen kalır; Savak'ın renk, aile ve dosya listesi ayrı sayılır. "600 yalnız başlıkta" kuralı (`tests/client-fonts.test.ts:46-53`) Eşik dosyalarında kalır, "600 üstü yok" bütün dosyalarda geçerlidir.
- **K25.3** KARŞILANDI: ürün adı istemcide dokuz yerdedir: `index.html:6`, `src/client/ui/brand.tsx:1-6` (yorum ve bölünmüş ad), `src/client/ui/notice.tsx:35` (yorum), `src/client/i18n/tr/common.ts:3`, `src/client/i18n/en/common.ts:4`, `src/client/i18n/tr/documents.ts:134`, `src/client/i18n/en/documents.ts:129`, `src/client/i18n/tr/labels.ts:111`, `src/client/i18n/en/labels.ts:101`.
- **K25.4** KARŞILANDI: `docs/DESIGN.md` ile levha stilleri karşılaştırıldı. 16 renk, 380 px, 768/1200 eşikleri ve düğme boyları aynı; §4.1 yeniden hesaplandı, aynı. Farkların her biri soruldu ve aşağıda karara bağlandı.

### Arşiv (G25.2)

| Dosya (`~/spendgate-arsiv/`) | SHA256 |
|---|---|
| `spendgate-v3.0.0-image.tar.gz` | `4f950b616b75543c58a523157bf902a3e47ee80b0b2717a8fae276cb5297c8c5` |
| `20261224T112549Z/SHA256SUMS` | `9021040de8c3ee0b503a77f591aa8f36a2a9e385591fd8b9d2259bc1ba2ac18e` |
| `20261224T112549Z/db.dump` | `cab482912dc592f305792df0e1284e572e04473b360775a41bdd2dfd549e90f8` |
| `20261224T112549Z/manifest.json` | `a662bb3d138f7e8de158a94e7c424f28c4b8a5f032c936d2a89507383df68b9c` |
| `20261224T112549Z/files.tar.gz` | `e92f943025a5878b23fdf56f51e3130ddfc52f2e05d97ac3ea83d1c347e5d63d` |
| `20261224T112549Z/build-info.json` (3.0.0, `0031_append_only_truncate`) | `48f112f2211fa48c951ebe85df330574b69b1137b3c1e064c5d8b1d894f789a3` |

## Yasaklar (bütün dilim boyunca)

- Üretim yığınına, compose project `spendgate`'e ve 3200 portuna dokunulmaz. Canlı kontrol yalnız livecheck yığınındadır.
- `.env` okunmaz. Şifreleri ürün sahibi girer; hiçbir yere şifre yazılmaz.
- `screens.css`, `ui.css`, Eşik token'ları ve eski yazı tipleri 0 diff. Kilitli dosyalar yamayla değişir.
- Canlı kontrol onayından önce push ve PR yok.

## Ürün sahibi kararları (2026-12-24, yeniden sorulmaz)

1. `→` ve `←` Barlow Semi Condensed ile Chivo Mono'nun kaynağında yok: oklar SVG çizilir, yazılmaz.
2. Şerit zemini levhadaki `#171B1D`.
3. Alan köşesi 0, hata kenarlığı 2 px; 2 px köşe düğmede.
4. Tek dilim. PR'da 39 dosya (18 kaynak, 8 test, 5 woff2, 3 OFL, 4 belge, yamayla ROADMAP) ve 33 + 11 satırlık plan açıkça kabul edildi.
5. **TS4** Düğmede odak çizgisi 2 px dışarıdadır; "kenarlığın yerine geçer" kuralı yalnız alanda geçerlidir.
6. **TS5** Girişte `FORBIDDEN_ORIGIN` tek cümledir, kiremit ve noktalı. Eski ekranlardaki iki cümlede yalnız ad değişir.
7. **TS6** Başlık 22 px, üst boşluk 72 px (levhada 26 ve 80); sapma listesine yazılır.
8. **TS7** Eski üst çubukta kırmızı çubuk kalkar, düz "Savak" yazar; yazı tipi ve renk kalır. Dilim 42'ye kadar geçicidir.
9. **TS8** `autocomplete` bugünkü gibi `username` / `current-password` kalır (levhada `off`); sapma listesine yazılır.
10. **TS9** (2026-12-26) "İçeriğe geç" bağı Savak'ın sayfa kökünde kalır (levhada çizilmemiş, eski çerçevede var). Metin aynıdır, stil Savak token'larıyla yazılır; sapma listesine yazılır.
11. **TS10** (2026-12-26) `role="alert"` yalnız üst bildirimdedir. Alan hatası alanına `aria-describedby` ve `aria-invalid` ile bağlanır; odak ilk hatalı alana gidince orada okunur. Levhada alan hataları da `role="alert"` taşır; sapma listesine yazılır.
12. **TS11** (2026-12-26) Açılışta "Yeniden dene"ye basılıp sunucuya yine ulaşılamazsa ya da beklenmeyen yanıt gelirse odak, geri gelen düğmeye döner. Kalıp giriş düğmesininkidir (T2): basarken odak düğmedeyse saklanır, düğme geri gelince odak sayfaya düşmüşse verilir. Sorgunun kendiliğinden yenilenmesinde (pencereye dönüş) odak taşınmaz. Bilinen sınır: odak düğmedeyken pencereye dönülüp sorgu kendiliğinden yenilenirse odak sayfaya düşer. Levhada odak komutu yoktur (`levha/Giris.dc.html:59`); sapma listesine yazılır.

### C3 notları (eleştirmen K1–K5, T2; 2026-12-26)

- **K1 — önden yükleme:** `index.html:7-8` dokunulmaz, Savak yazı tipleri eklenmez. Aynı sayfa hem Giriş'i hem Eşik'te kalan ekranları (Masa, Bütçe, Yönetim, Onaycı) açar: iki satır kalkarsa o ekranların yazısı geç gelir, Savak dosyaları eklenirse aynı uyarı onlarda çıkar. Bedeli Giriş'te 48 kB'lık indirme (girişten sonraki ekran bunu kullanır) ve konsolda iki "preloaded but not used" uyarısıdır. Canlı kontrolde Giriş'in konsolunda bu iki uyarı ile tarayıcının `/auth/me` için yazdığı 401 satırından (oturum yok; bugün de vardır) başka bir şey olmamalıdır. `index.html`'deki iki satır, Eşik yazı tipleriyle birlikte Dilim 42'de kalkar.
- **K2:** `FORBIDDEN_ORIGIN`'in İngilizcesi `docs/DESIGN.md` §9.1'e eklendi.
- **K3:** `e2e/i18n.spec.ts`'teki AC25.3 testi Onaycı'nın çubuğuna (`PlainFrame`) da bakar.
- **K4:** `tests/client-fonts.test.ts`'teki dış adres testi `src/client` altındaki `.ts` ve `.tsx` dosyalarını da tarar.
- **K5:** `tests/savak-layer.test.ts` üç beklentiyi `savak.css` ve `login.css` için birlikte ölçer.
- **T2 — odağın düğmeye dönmesi levhadandır:** `levha/Giris.dc.html:53-54` (`BHY_Giris.dc.html:53-54` aynı). Satır 53 gönderirken odağın düğmede olup olmadığını saklar; satır 54 yanıt gelince, odak sayfaya düşmüşse (`document.activeElement === document.body`) `dg.focus({ preventScroll: true })` çağırır. Satır 49'daki komut ayrıdır, ilk hatalı alana gider.
- **Yinelenen hata:** eski bildirim yeni yanıta kadar yerinde kalır (levha). Aynı hata ikinci kez gelirse bildirim öğesi yenilenir; yoksa ekran okuyucu ikinci yanıtı duyurmaz.
- **`aria-invalid` hep yazılır** (`true` ya da `false`, levhadaki gibi): yazılmazsa tarayıcı boş zorunlu alanı düğmeye basılmadan da hatalı bildirir.
- **Küçük düğmenin telefondaki boyu:** §6.2'nin alt sınırı olan 44 px yazıldı; ilk kullanan dilim kesinleştirir (plan madde 7).
- **Bayt karşılaştırması (AC25.1):** Masa'daki PDF kutusunun yuvarlak köşesi parça parça çizilince 1–2 piksel değişebiliyor (Savak'tan bağımsız; 5 koşunun 1–2'sinde). Test iki görüntüden önce de sayfayı baştan çizdirir; karşılaştırma bayt bayt kalır, 10/10 yeşil.
- **`e2e/auth.spec.ts`, düşen oturum testi:** Masa'da açık belge varsa departmanlar önbellekte olur, yükleme formu istek atmaz ve test düşer. Tam koşunun sırası bunu gizliyordu. Test artık belgesiz başlar.

**Levhadan sapma listesi (canlı kontrol):** başlık 22 px ve üst boşluk 72 px (TS6), `autocomplete` (TS8), "İçeriğe geç" bağı (TS9), alan hatasının duyurulması (TS10), açılışta odağın "Yeniden dene"ye dönmesi (TS11), yazı boylarında 15,5 yerine 15 px (`docs/DESIGN.md` §3).

## Keşif olguları

- **Katman:** `src/client/base.css:1` bugün `reset, base, primitives, screens`. `body` zemini `:54`, genel `:focus-visible` `:85`.
- **Ters sızıntı:** `ui.css`'in `input` ve `[aria-invalid="true"]` kuralları ile `base.css:85` öğe seçicidir, Savak'ın alanlarına da değer. Savak bu özelliklerin hepsini kendisi yazar.
- **Tasarım kilidi:** `scripts/boundaries/design-lock.mjs:6` `src/client/ui/**`'ı muaf tutar ve `:13-18` yalnız renk ile boşluğa bakar, boya (`height`) bakmaz. `savak-layer` testi `ui/savak.css`'i muaf olmayan bir yolla aynı kurala sokar ve eşikler dışındaki her ham px'i ayrıca yakalar.
- **Açılış:** `src/client/main.tsx:30-43` ağ hatasını bugün giriş formuna düşürüyor (`!me.data`).
- **Oturum nedeni:** iki ayrı bayrak (`src/client/session.tsx:14-15`). Kendini pasife alan Finans hiç neden görmüyor (`src/client/queries/admin.ts:179`).
- **Çevrimdışı:** React Query'nin varsayılan `networkMode`'u isteği bekletir; `me` ve giriş isteği `always` olur.
- **Logo:** `Brand` iki yerde çizilir: `src/client/screens/frame.tsx:56` ve `:98`. `appName`'i bugün hiçbir yer okumuyor.
- **Değişen e2e beklentileri (yalnız Giriş metni):** `e2e/auth.spec.ts:42-43,54`, `e2e/admin.spec.ts:53`, `e2e/admin-events.spec.ts:71`. `e2e/support/ui.ts:17-28` değişmez; şartı `common.auth.email`, `common.auth.password` ve `common.actions.login.label` metinlerinin aynı kalmasıdır.
- **Ön bölme gerekmez:** dokunulan en uzun kod dosyası `src/client/i18n/tr/labels.ts`, 228 satır.
- **Ana JS, önce** (temiz `vite build`, `c333e48`): `index-*.js` 520.938 B (Vite gzip 156,37 kB), CSS 23.864 B, `nunito-sans` 22.880 B, `source-code-pro` 25.056 B.

## Plan

1. **C0** bu dosya. **C1** ürün adı ve PRODUCT EF8. **C2** katman, token, yazı tipi, ADR-0025, DESIGN, ROADMAP yaması. ■ DUR ve SOR: C2
2. **C3** bileşenler, Giriş, oturum ve e2e. ■ DUR ve SOR: C3
3. **C4** `adversarial-reviewer` düzeltmeleri, sonra `/slice-finish`.
4. **Kaynak (18):** `index.html`; `src/client/` altında `tokens.css`, `base.css`, `main.tsx`, `session.tsx`, `queries/admin.ts`, `ui/brand.tsx`, `ui/notice.tsx`, `i18n/{tr,en}/{common,documents,labels}.ts`, yeni `ui/savak.tsx`, `ui/savak.css`, `screens/login/login.tsx` (eskisi taşınır), `screens/login/login.css`.
5. **Test (8):** `tests/design-tokens`, `tests/client-fonts`, yeni `tests/savak-layer`; `e2e/auth`, `i18n`, `admin`, `admin-events`, yeni `e2e/savak`.
6. **Adlar:** token `--sv-*`, sınıf `.sv-*`, bileşen `Sv*`. Boylar da token'dır; `savak.css`'te eşikler dışında ham px yoktur.
7. **Düğme boyları** (1200+ / 768–1199 / telefon): normal 34/40/48; araç, sayfa düğmeleri ve "Belge yükle" telefonda 44; karar (Giriş) 44/44/52. Küçük düğme 26/40'tır; telefondaki boyunu DESIGN vermez, ilk kullanan dilim karar verir. "Açık" kademe Dilim 27'de gelir.
8. **Boşluk kararı** (DESIGN §5'in bu dilime bıraktığı): 26, 30 ve 1,5 px ölçeğe eklenmez; 24, 28 ve 2'ye yazılır. 14,5 px yazı eklenir.
9. **Zemin:** `body` Eşik'in beyazında kalır. Savak kökü `min-height: 100dvh` ile ekranı kaplar; kaydırma esnemesinde beyaz görünüp görünmediğine iPhone'da bakılır.
10. **Değişmeyen adlar:** `sg.lang`, `sg:url`, e-posta adresleri, uyarı konusu, log satırı, test sertifikasındaki tedarikçi adı. Onaycı `PlainFrame`'de kalır (Dilim 27).
11. **"DESIGN §" atıfları:** `brand.tsx:1` yorumu yeniden yazılır, atıf kalkar. `tokens.css:2`, `tests/client-fonts.test.ts:15` ve `tests/design-tokens.test.ts:29` arşivdeki metni gösterir. `main.tsx:19` geçmemiş ekranları anlatır, kalır. #175'in iki maddesi (`brand.tsx`, `design-tokens.test.ts`) biter; issue açık kalır.
12. **ROADMAP yaması (AC25.2):** `var/patches/slice-25-roadmap.patch` (git dışı), sha256 `658aef5113f870f8584271eb87c7506af6a0dc23b37f65be083ff794b1629a4f`; eleştirmen aynı özeti yeniden üretti. C2 durağında verilir, ürün sahibi uygular, C3'ten önce kendi commit'iyle girer. Yama "ADR-0025 §1"e atıf yapar: ADR'de §1 ok kararıdır. Metin ya da sıra değişirse yama yeniden çıkar.
13. **Ürün sahibine:** depo dışındaki listede L209 da `→` sayıyor; düzeltilmesi gerekir.

```
| Savak                              Türkçe · English |  şerit 52 / telefon 56, #171B1D
|          Giriş                                      |  zemin ekranı kaplar
|          Operatör ya da Finans hesabınızla girin.   |
|          ● tek bildirim (varsa)                     |
|          E-posta [__________________]  40 / tel 48  |  en çok 380 px
|          ● alan hatası (varsa)                      |
|          Şifre   [__________________]               |
|          [        Giriş yap         ]  44 / tel 52  |
|          Giriş yapılıyor…  (yeri ayrılı, 20 px)     |
|          Şifrenizi Finans yeniler.                  |
Açılış:  ● Sunucuya ulaşılamadı.  [Yeniden dene]  34 / 40 / tel 48
```

## Metinler ve yanıt tablosu

**`POST /auth/login` ve oturum nedeni → bildirim.** Hepsi `role="alert"`, aynı anda bir tane.

| Kaynak | TR | EN | Biçim |
|---|---|---|---|
| 401 `INVALID_CREDENTIALS` (pasif hesap dahil) | E-posta ya da şifre yanlış. | Email or password is incorrect. | kiremit, noktalı |
| 400 | aynı cümle | aynı cümle | kiremit, noktalı |
| 429 `RATE_LIMITED` | Çok fazla deneme; birkaç dakika sonra yeniden deneyin. | Too many attempts; try again in a few minutes. | kiremit, noktalı |
| Ağ (`NETWORK`) | Sunucuya ulaşılamadı; bağlantıyı kontrol edip yeniden deneyin. | The server could not be reached; check the connection and try again. | kiremit, noktalı |
| 403 `FORBIDDEN_ORIGIN` (TS5) | Bu istek engellendi; Savak'ı kendi adresinden açıp yeniden deneyin. | This request was blocked; open Savak from its own address and try again. | kiremit, noktalı |
| Kalan her şey (500, tanınmayan gövde) | Beklenmeyen bir yanıt geldi; sayfayı yenileyip yeniden deneyin. | The server answered unexpectedly; refresh the page and try again. | kiremit, noktalı |
| Neden `expired` | Oturum sona erdi; yeniden giriş yapın. | Your session ended; sign in again. | kiremit, noktalı |
| Neden `passwordChanged` | Şifreniz değişti; yeni şifreyle giriş yapın. | Your password changed; sign in with the new one. | yeşil, noktasız |
| Neden `disabled` | Hesabınız pasife alındı. | Your account was deactivated. | yeşil, noktasız |

**`GET /auth/me` → açılış.** 200 uygulama; 401 form; sürerken "Açılıyor…" / "Opening…"; ağ "Sunucuya ulaşılamadı." / "The server could not be reached."; kalan her şey "Beklenmeyen bir yanıt geldi." / "The server answered unexpectedly." Son ikisinde "Yeniden dene" / "Try again".

**İstemcinin önden denetlediği kurallar (N5), yalnız üçü:**

| Kural | TR | EN |
|---|---|---|
| E-posta, boşlukları atılınca boş | E-posta girin. | Enter your email. |
| E-posta `emailSchema`'dan geçmiyor (biçim, 254 karakter) | E-posta geçerli değil. | This email is not valid. |
| Şifre boş (boşluk karakteri şifredir, atılmaz) | Şifre girin. | Enter your password. |

`src/contracts/auth.ts` şifreyi 256 karakterle sınırlar. İstemci bunu önden denetlemez ve alan hatası göstermez; istek gider, sunucunun 400 yanıtı "E-posta ya da şifre yanlış." olur.

**Form.** "Operatör ya da Finans hesabınızla girin." / "Use your Operator or Finance account."; "Giriş yapılıyor…" / "Signing in…"; "Şifrenizi Finans yeniler." / "Finance resets your password."

**Eski ekranlarda yalnız ad.** Türkçe ek ada uyar (`docs/DESIGN.md:447`); `Savak'i` ve `Savak'teki` yanlıştır, test iki metni birebir arar:
- `src/client/i18n/tr/labels.ts:111`: "Savak'ı kendi adresinden açıp yeniden deneyin."
- `src/client/i18n/tr/documents.ts:134`: "Savak'taki onay ya da ret GİB'e iletilmez. (…) Savak bu süreyi izlemez."

## Karşıtlık çiftleri (AC25.11)

| Çift | Zemin `#D8D6CD` | Yüzey `#F2F1EB` | İkinci yüzey `#C9C7BD` | Eşik |
|---|---|---|---|---|
| Metin `#171B1D` | 11,9080 | 15,3245 | 10,2298 | 4,5 |
| İkinci metin `#474D50` (kapalı düğme yazısı dahil) | 5,8970 | 7,5889 | 5,0659 | 4,5 |
| Geçen `#1F4D3F` | 6,5797 | 8,4675 | 5,6524 | 4,5 |
| Duran `#853F23` | 5,2770 | 6,7911 | 4,5333 | 4,5 |
| Elle düzeltilen `#6B5210` | 5,0782 | 6,5352 | **4,3625 bilinen düşük** | 4,5 |
| Güçlü çizgi `#6A6F71` | 3,4957 | 4,4986 | 3,0030 | 3 (şekil) |
| Odak `#1F4D3F` | 6,5797 | 8,4675 | 5,6524 | 3 (şekil) |
| Ayraç `#536F86` | 3,6178 | 4,6558 | 3,1079 | 3 (şekil) |
| Arduvaz `#8FA3B3` | **1,7896** | **2,3030** | **1,5374** | bilinen düşük (3) |
| Çizgi `#B4B2A8` | **1,4604** | **1,8794** | **1,2545** | bilinen düşük (3) |

- Kendi zemininde (4,5): geçen `#C9D6CB` üstünde 6,3719; duran `#E4CFC2` üstünde 5,1244; elle düzeltilen `#E3D5A8` üstünde 5,0534.
- Düğme yazısı `#F2F1EB`, `#2A2F32` üstünde 11,9638 (4,5); düğme zeminde 9,2965 (3).
- Şerit `#171B1D` üstünde açık yazı 15,3245, sönük yazı 10,2298 (4,5). Şeritte odak çizgisi açık renktir: 15,3245 (3). Yeşil odak orada 1,8098 olurdu.
- Bilinen düşükler testte `KNOWN_LOW` listesinde, `docs/DESIGN.md` §4.1 atfıyla ve sayısıyla durur; değer değişirse test düşer.

## N1 — Yazı tipi dosyaları

Araç depo dışında geçici bir sanal ortamda çalıştı; yeni npm paketi yok. Dosyalar depoya bayt kopyayla girer ve özetleri burada karşılaştırılır.

```
pip install fonttools==4.69.1 brotli==1.2.1
SRC=https://raw.githubusercontent.com/google/fonts/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl
U=U+0020-007E,U+00A0-017F,U+2010-2015,U+2018-201E,U+2020-2022,U+2026,U+2030,U+2039,U+203A,U+20AC,U+20BA,U+2212,U+2260,U+2264,U+2265
fonttools varLib.instancer 'ChivoMono[wght].ttf' wght=400:500 --no-recalc-timestamp -o ChivoMono-400-500.ttf
pyftsubset <girdi>.ttf --unicodes=$U --layout-features+=tnum,lnum --flavor=woff2 --output-file=<çıktı>.woff2
```

| Dosya (`src/client/fonts/`) | Girdi | Bayt | SHA256 |
|---|---|---|---|
| `barlow-semi-condensed-400.woff2` | `BarlowSemiCondensed-Regular.ttf` | 24.096 | `39e2cee9df696b0b950c674752583c828405a3c96cb600d3fb4765be1c25e633` |
| `barlow-semi-condensed-500.woff2` | `BarlowSemiCondensed-Medium.ttf` | 24.192 | `10246bfef9884c14490661cec7e99e08cd576b3b59668dbe2cc4060c0d192764` |
| `barlow-semi-condensed-600.woff2` | `BarlowSemiCondensed-SemiBold.ttf` | 24.688 | `8f4843c4754405ce57b02395e2ce577a206466bdd5f4f6eeba2f77ebcc8b8689` |
| `chivo-mono.woff2` | `ChivoMono[wght].ttf`, eksen 400–500 | 17.880 | `314495bb7455f3043e78428d02e2469404376bacd689a94b5c756d0c08703b01` |
| `zilla-slab-600.woff2` | `ZillaSlab-SemiBold.ttf` | 32.548 | `7ffe2498af915454d08d368cfe38fe018fd38cbab38786633383f3cafa8839d4` |
| `OFL-BarlowSemiCondensed.txt` | `barlowsemicondensed/OFL.txt` | 4.377 | `186d750eb496a4c17a76385f82be6aea2ac1cf2de074a811d63786cf374ea73f` |
| `OFL-ChivoMono.txt` | `chivomono/OFL.txt` | 4.385 | `c9b69fa18c372df2b187b49efc57b1ea643b86a938e5af32f6b5a7af1017c891` |
| `OFL-ZillaSlab.txt` | `zillaslab/OFL.txt` | 4.342 | `240b385d3ec8c8d5c1d4af2bbba6ac72bac0309a80c1a8ff112c168643cc6811` |

- **Chivo Mono'nun özeti eleştirmenin notundakinden (`9c5baeb8…`) farklıdır; nedeni ölçüldü.** Plandaki komut `head.modified` alanına üretim saatini yazıyordu, bu yüzden her koşuda başka bir özet çıkıyordu (iki saniye arayla `eba96caa…` ve `2ffd5295…`). `head.modified` dışında bütün tablolar aynıdır. `--no-recalc-timestamp` eklendi: kaynağın saati kalır, iki koşu da `314495bb…` verdi. Öteki dört özet eleştirmeninkiyle aynıdır.
- İstenen 345 kod noktasından kaynakta olmayanlar: Barlow 13 (`U+0114 0115 012C 0132 0138 013F 0149 014E 017F 2011 2012 2015 201B`), Chivo Mono 3 (`U+2012 2015 201B`), Zilla Slab 7 (`U+00AD 0138 017F 2010 2011 2015 201B`). Hepsi nadir işaretlerdir; Türkçe harfler ve `₺ − ≤ ≠` beş dosyada da vardır.
- `tnum` beş dosyada da vardır. `lnum` yalnız Zilla Slab'da vardır; ötekilerin varsayılan rakamları zaten düz boydur. Barlow'un varsayılan rakamları eşit genişlikte değildir (303–504 birim), bu yüzden `tnum` şarttır.
- `fvar` yalnız Chivo Mono'dadır: 400–500, varsayılan 500. `OS/2` ağırlıkları 400, 500, 600, 500, 600'dür.
- Üçü de SIL OFL 1.1'dir, saklı yazı tipi adı yoktur.

## Kırmızı testler

| AC | Dosya | Beklenti |
|---|---|---|
| 25.1 | `tests/savak-layer.test.ts` | katman sırası; her Savak seçicisi `.sv-` ile başlar; `savak.css` tasarım kilidinden geçer; düzeni yalnız 768 ve 1200 değiştirir |
| 25.1 | `e2e/savak.spec.ts` | `savak` katmanı silinince Masa, Bütçe, Yönetim ve Onaycı bayt bayt aynıdır, Giriş farklıdır |
| 25.2 | `tests/client-fonts.test.ts` | beş dosya ve üç lisans; glifler ve `tnum`; 600 üstü ağırlık yok; dış URL yok |
| 25.2 | `e2e/savak.spec.ts` | Giriş yalnız kendi adresinden yükler; Chivo Mono istenince yüklenir; rakamlar eşit genişliktedir |
| 25.3 | `tests/savak-layer.test.ts`, `e2e/i18n.spec.ts` | eski ad yok (etiketle bölünmüş hâli dahil); iki Türkçe metin birebir; sayfa başlığı ve iki çubuk "Savak" |
| 25.4 | `e2e/savak.spec.ts` | 375=767, 768=1199, 1200=1440; 320 px'te yana kaydırma yok |
| 25.5 | `e2e/i18n.spec.ts` | dil düğmeleri yeni şeridin sağ ucunda; Masa'da yeni şerit yok, eski çubuk var ve "Savak" yazıyor |
| 25.6 | `e2e/auth.spec.ts` | dil değişince e-posta kalır, bildirim çevrilir |
| 25.7 | `e2e/savak.spec.ts` | kesik ağ ve 500 kendi cümlesiyle ve "Yeniden dene" ile |
| 25.8 | `e2e/auth.spec.ts` | alan hataları alanın altında, ilk hatalı alan odakta, düzelince kalkar; tek bildirim |
| 25.9 | `e2e/savak.spec.ts` | giriş sürerken form ve düğme kutuları yerinden oynamaz |
| 25.10 | `e2e/admin.spec.ts` | ikinci Finans kendi hesabını pasife alır ve nedenini okur, TR ve EN |
| 25.11 | `tests/design-tokens.test.ts` | yukarıdaki her çift |
| 25.12 | `e2e/savak.spec.ts` | 375 px'te alan 48 px, yazı 16 px |
| 25.13 | `e2e/savak.spec.ts` | giriş düğmesi 52/44/44, "Yeniden dene" 48/40/34 (375, 768, 1440 px) |
| L221, bitti ölçütü | `e2e/savak.spec.ts` | 768 ve 1024 px'te dokunulan her öğe en az 40 px, üst üste binme yok; hiçbir hâlde ham çeviri anahtarı yok |

## Doğrulama

1. Her commit'te `npm run check`; C3 ve C4 sonrası `npm run test:e2e` (5175 kapalı, ikisi birlikte koşmaz).
2. Canlı kontrol yalnız livecheck: `npm run smoke -- --livecheck up --tls --port 3300 --mail-port 8126`. Komut Finans şifresini ekrana bastığı için ürün sahibi kendi terminalinde çalıştırır.
3. Dört levhanın her hâli, TR ve EN, 375, 768 ve 1440 px'te; yanında sapma listesi. Hâller tarayıcıda sahte yanıtla üretilir. Üretim paketinin ağ kaydı da burada alınır (AC25.2).
4. iPhone (AC25.12): aynı yığın, `https://<Mac adı>.local`, kök sertifika profille. Ürün sahibi alana dokununca büyümeyi ve alttaki zemini dener.
