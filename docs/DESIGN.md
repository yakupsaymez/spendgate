# SpendGate arayüz tasarımı — Eşik v4

Bu dosya UI tasarımının tek doğruluk kaynağıdır (Dilim 7, Faz A.3'te `design-lab/SPEC.md`'den kalıcılaştırıldı). Kod ile bu dosya çelişirse bu dosya düzeltilir ya da kod buna uydurulur; kaynak sıralamasında şema, kontratlar ve ADR'ler bu dosyanın üstündedir.

Uygulama yerleri: token'lar `src/client/tokens.css`, ilkel bileşenler `src/client/ui/`, ekranlar `src/client/screens/` (Masa `desk/`, Bütçe `budget/`, Yönetim `admin/`, Onaycı `approver/`, klavye ve palet `keys/`). `screens/screens.css` donmuştur; yeni ekranın stili kendi klasöründeki `.css` dosyasındadır (ör. `admin/admin.css`).

---

## 1. Karar özeti

| Konu | Karar |
|---|---|
| Yön | Eşik v4 |
| Tema | Açık tema, varsayılan ve tek tema. **Koyu tema ERTELENDİ**; production'a koyu tema ve tema düğmesi konmaz. |
| Gövde fontu | Nunito Sans (aday "b") |
| Kod fontu | Source Code Pro (yalnız VKN, fatura no, link) |
| Vurgu | "c", gece laciverti `#1C2F5E` |
| Tek sinyal rengi | Kırmızı `#C2202B`: logo çizgisi ve "dur" bilgisi |
| Yerleşim | Kalıcı iki bölme (liste + seçili belge); overlay çekmece yok |
| Durum | Bu hâliyle kilitli. Cilalama (§9) ayrı aşama. |

Prototipte duran ama production'a **taşınmayacak** deneme parçaları: `?font=`, `?accent=`, `?dark=`, `?theme=` parametreleri, palet içindeki "Deneme" komutları, üst çubuktaki tema düğmesi, Noto Sans / Reddit Sans / Noto Sans Mono / Reddit Mono dosyaları.

---

## 2. Fontlar

### 2.1 Dosyalar

| Rol | Aile | Sürüm | Lisans | Dosya | Boyut | Eksen |
|---|---|---|---|---|---|---|
| Gövde (her şey) | **Nunito Sans** | 3.101 | SIL OFL 1.1 — `src/client/fonts/OFL-NunitoSans.txt` | `src/client/fonts/nunito-sans.woff2` | 22 880 B | `wght` 400–600 |
| Kod | **Source Code Pro** | 1.026 | SIL OFL 1.1 — `src/client/fonts/OFL-SourceCodePro.txt` | `src/client/fonts/source-code-pro.woff2` | 25 056 B | `wght` 400–500 |

- İkisi de self-host edilir ve `index.html`'de preload edilir; CDN yok. OFL metinleri fontlarla birlikte dağıtılır.
- Dosyalar özgün değişken fontlardan (Google Fonts deposu, `ofl/nunitosans`, `ofl/sourcecodepro`) üretilmiş alt kümelerdir:
  - Nunito Sans: `wdth=100`, `opsz=12`, `YTLC` varsayılan değerde sabitlendi; `wght` 400–600'e kırpıldı.
  - Source Code Pro: `wght` 400–500'e kırpıldı.
  - Karakter kümesi: Basic Latin, Latin-1, Latin Extended-A (Türkçe tam), genel noktalama, `₺ € − ≤ ≥ ≠ ← ↑ → ↓ ↵ ⌘ ⌫ …`. Tüm OpenType özellikleri korundu.
- Nunito Sans'ta `→` (U+2192) glifi yok. Production'da font ödünç alınmaz: `→` gereken yerlerde `ArrowGlyph` SVG'si kullanılır (§8.3); sistem fontuna düşmesine izin verilmez.
- `@font-face` tanımları `src/client/tokens.css` içindedir (`font-display: swap`); yığınlar `var(--ft), sans-serif` ve `var(--fc), monospace`.

### 2.2 Ölçülen özellikler (Nunito Sans)

- Türkçe glifler `ğĞşŞıİçÇöÖüÜ` ve `₺` tam.
- **`tnum` özelliği yok.** Rakamların hepsi zaten tek genişlikte (600/1000 em, 400/500/600 ağırlıklarının üçünde de), yani tutar sütunu hizalı. `font-variant-numeric: tabular-nums` yine de yazılır (zararsız, font değişirse güvence).
- 0/O: sıfır dar (O genişliğinin %77'si). Çizgili sıfır yok.
- 1/l/I: `l` kuyruklu, `I` düz çubuk, `1` bayraklı. **Bilinen zayıflık:** 12–13 px'te "AI" ile "Al" birbirine yaklaşıyor. Bu yüzden kod niteliğindeki her şey (VKN, fatura no, link, dosya adı) mono yazılır ve §8(c) "AI okudu" tekrarını kaldırır.
- x-yüksekliği 0,484 em; `n` ilerleme genişliği 0,553 em.

Source Code Pro: sıfır çizgili (`font-feature-settings: "zero"` ayrıca açık), `I` çentikli, `l` kuyruklu.

### 2.3 Ağırlık düzeni (kural)

| Ağırlık | Nerede |
|---|---|
| 400 | Gövde metni, tutarlar, gerekçe, sekme, etiket, form alanı, kod |
| 500 | Tedarikçi adı (liste), düğme metni, cümle içi vurgu (`b`, `strong`), tutmayan değer (çipte), `h4`, "dur" metni |
| 600 | Yalnız: sayfa/belge başlığı, grup ve bölüm başlıkları (`h1`–`h3`), logo, seçili satırın tedarikçi adı |
| 700+ | **Hiçbir yerde.** Dosyada da yok. `font-synthesis: none` yazılır ki tarayıcı sahte kalın üretmesin. |

Hiyerarşi kalınlıkla değil boyut, ton (mürekkep / gri) ve boşlukla kurulur. Tutarlar ayrı fontla, ayrı ağırlıkla ya da soluk kuruşla yazılmaz: metin fontu, çevresindeki metnin ağırlığı ve rengi, kuruş dahil.

### 2.4 Tip ölçeği

Taban: `font: 400 15px/1.5 var(--ft), sans-serif; font-variant-numeric: tabular-nums; font-synthesis: none`.

| Öğe | Boyut | Ağırlık | Not |
|---|---|---|---|
| Belge başlığı (sağ bölme `h2`) | 22 px (≤700 px ekranda 19 px) | 600 | satır yüksekliği 1,3; harf aralığı −0,01em |
| Diyalog başlığı | 18 px | 600 | |
| Logo | 17 px | 600 | harf aralığı −0,01em |
| Belge tutarı (sağ başlık) | 16 px | 400 | yanındaki "net · brüt …" 13 px gri |
| Palet arama alanı | 16 px | 400 | |
| Gövde, tedarikçi adı, liste tutarı, sekme, form alanı, `h4`, büyük çip | 15 px | 400 / 500 | |
| Düğme, gerekçe (tek satırlı geniş liste), belge bilgisi, geçmiş, üst gezinme | 14 px | 500 / 400 | |
| Çip | 13,5 px | 400 | çip içi etiket 12,5 px gri |
| Grup başlığı, bölüm başlığı (`h3`), gerekçe (iki satırlı dar liste), küçük düğme, dönem süzgeci, durum satırı, geçmiş alt satırı | 13 px | 600 (başlıklar) / 400 | bölüm başlığı gri |
| Sayaç (sekme ve grup), palet grup adı, çip etiketi | 12,5 px | 400 | |
| Alan etiketi, kaynak notu, "elle" işareti | 12 px | 400 | |
| `kbd` | 11 px / 16 px | 400 | |
| Kod (mono) | çevresinin 0,92 katı | 400 | |

---

## 3. Renk token'ları

Zemin beyazdır. Sistem tek renklidir: mürekkep + griler; vurgu yalnız üç işte; kırmızı yalnız "dur" ve logo.

| Token | Hex | Rol |
|---|---|---|
| `--bg` | `#FFFFFF` | Sayfa, bölmeler, diyalog, düğme zemini |
| `--s1` | `#F6F6F7` | Hover tonu (satır, süzgeç, palet seçeneği), link bandı, arama düğmesi |
| `--s2` | `#EDEDF0` | Düğme hover'ı, seçili süzgeç, sayaç hapı, çip/denklem operatör kutusu |
| `--line` | `#E2E2E6` | Ayırıcı çizgiler (satır arası, bölme arası, başlık altı). Dekoratif; kontrast aranmaz. |
| `--ctl` | `#84848C` | Kontrol kenarlığı (düğme, alan, çip, `kbd`, diyalog) |
| `--ink` | `#131315` | Metin, ikon, seçili sekme alt çizgisi, tutmayan çipin kenarlığı |
| `--mute` | `#5C5C64` | İkincil metin: gerekçe, etiket, sayaç, bölüm başlığı, AI kaynak notu |
| `--acc` | `#1C2F5E` | **Vurgu c.** Yalnız: seçili satır sol çubuğu, odak halkası, birincil düğme zemini |
| `--on-acc` | `#FFFFFF` | Birincil düğme metni |
| `--sel` | `#E6EAF3` | Seçili satır zemini (liste ve palet) |
| `--stop` | `#C2202B` | "Dur": engelleyen bilgi, okunamayan alan kenarlığı, logo çizgisi |
| `--scrim` | `rgb(20 20 24 / .35)` | Diyalog arkası |

### Kontrast oranları (WCAG 2.x)

| Ön / arka | `--bg` | `--s1` | `--s2` | `--sel` |
|---|---|---|---|---|
| `--ink` | 18,6 | 17,2 | 15,9 | 15,4 |
| `--mute` | 6,6 | 6,1 | 5,7 | 5,5 |
| `--stop` | 5,9 | 5,5 | — | 4,9 |
| `--acc` (çubuk, halka) | 13,0 | — | — | 10,8 |
| `--ctl` (kenarlık) | 3,7 | 3,4 | — | — |

`--on-acc` / `--acc` (birincil düğme metni): **13,0**. `--line` / `--bg`: 1,3 (dekoratif).
Metin eşiği 4,5, grafik/kenarlık eşiği 3,0; tablodaki bütün kullanılan çiftler eşiğin üstünde.

Vurgu kuralı: `--acc` yukarıdaki üç iş dışında hiçbir yerde kullanılmaz. Sekme ve gezinme alt çizgileri `--ink`'tir, bağlantılar metin rengindedir. Birincil düğme hover'ı: `color-mix(in srgb, var(--acc) 86%, var(--bg))`.

---

## 4. Logo

Yazı markası: `Spend` + kırmızı dikey çizgi + `Gate`. Simge, kutu, "≤" yok.

- Metin: Nunito Sans 17 px, ağırlık 600, harf aralığı −0,01em, renk `--ink`.
- Çizgi: genişlik 3 px, yükseklik 19 px, köşe yarıçapı 1,5 px, renk `--stop`, iki yanında 4 px boşluk; metinle dikey ortalı.
- İşaretleme: `<a class="brand" aria-label="SpendGate">Spend<i aria-hidden="true"></i>Gate</a>`; ekran okuyucu "SpendGate" okur.
- Başka boyutta kullanılırsa oran korunur: çizgi yüksekliği ≈ yazı boyutunun 1,12 katı, genişliği ≈ 0,18 katı.

---

## 5. Sinyal kuralları

1. **Kırmızı yalnız sonraki adımı engelleyen şeyde kullanılır.** Kırmızı taşıyabilenlerin tam listesi: logo çizgisi; listede "Sunulamaz: … eksik" / "Sunulamaz: zarf yok"; detayda "Tutmuyor" etiketi; detayda "Kapı durdurur: N kontrol tutmuyor"; okunamayan form alanının kenarlığı.
2. **Yapılabilecek bir eylemi olan belge kırmızı taşımaz.** Karantinadaki düzeltilebilir belge, elden çıkarılabilir belge, sunulabilir belge listede gri gerekçeyle durur. Kırmızı, operatörün ilerleyemediği duruma (bütçe yetmiyor, zarf yok) ayrılır.
3. **Satır başına en çok bir kırmızı öğe.** Glif + metin tek mesajdır.
4. **Renk tek başına anlam taşımaz.** Her "dur" mesajı sekizgen dur glifi + sözcükle gelir; durum her zaman glif + sözcüktür.
5. **Listede çip yok.** Liste gerekçeyi düz metinle söyler ("Satır 1 KDV'si: 18,00 ₺ fark · tolerans 0,01"). Karşılaştırma çipi yalnız detay bölmesinde ve "Onaya sun" teyit penceresinde görünür.
6. **Çipin kendisi kırmızı olmaz.** Tutmayan çip: kenarlık `--ink`, tutmayan değer ağırlık 500 + altı çizili. Kırmızı olan yanındaki "Tutmuyor" etiketidir.
7. **Eksi tutar kırmızı değildir**; gerçek eksi işareti (`−`, U+2212) yeter.
8. Aciliyet (onay süresinin 6 saatten azı kaldı) kırmızı değildir: `--ink` kenarlıklı kutu içinde süre.
9. Yeşil, sarı, turuncu, mor yoktur. "Geçti" durumu renksizdir: onay glifi + "Kapıdan geçti".

---

## 6. Bileşen envanteri

Ortak: köşe yarıçapı düğme 6 px, alan/çip/operatör 5 px, `kbd` ve "elle" işareti 4 px, link bandı 7 px, denklem kutusu ve yükleme açılırı 8 px, diyalog 10 px. Glifler 14×14 px, `viewBox 0 0 14 14`, dolgusuz, `stroke: currentColor`, kalınlık 1,4, yuvarlak uç. Odak: `outline: 2px solid var(--acc); outline-offset: 2px` (satırda `-2px`).

### 6.1 Üst çubuk
- Yükseklik en az 50 px, yatay iç boşluk 20 px, alt çizgi `--line`.
- İçerik: logo · ekran gezinmesi (etkin olan `--ink` + 2 px alt çizgi; OPERATOR: Masa; FINANCE: Bütçe · Yönetim, §8.8) · arama düğmesi (250 px, `--s1` zemin, sağında `⌘ K`) · kullanıcı · dil seçici · `?` (kısayol yardımı).
- <1280 px: kullanıcı adı gizlenir. ≤900 px: sarar, gezinme ikinci satıra iner ve yatay kayar.

### 6.2 Link bandı (tek gösterimlik onay linki)
- Konum: üst çubuğun altında, tam genişlik, 20 px yan boşluk. En az 40 px yükseklik, `--ctl` kenarlık, `--s1` zemin, 13,5 px.
- İçerik: başlık "Onay linki hazır, yalnız bir kez gösterilir" (600) · tedarikçi + tutar (gri) · link (mono, tek satır, taşarsa üç nokta) · **Linki kopyala** (küçük birincil) · **Kapat** (küçük ikincil) · "Kopyalamadan kapatılamaz" (gri).
- Davranış: Kapat, kopyalanana kadar `aria-disabled`; tıklanırsa kapanmaz ve nedenini duyurur. Kopyalayınca düğme "Kopyalandı" olur, odak Kapat'a geçer. Kapatınca link bir daha gösterilmez.
- ≤700 px: sarar, link kendi satırına geçer.
- Birden çok link (yedek onaycı, ADR-0011): başlık "Onay linkleri hazır, yalnız bir kez gösterilir" tam satır; her alıcı kendi satırında "Asıl · adres" / "Yedek · adres" + link + **Linki kopyala**. Kapat, **bütün** linkler kopyalanana kadar `aria-disabled` ("Hepsini kopyalamadan kapatılamaz"). Tek linkte bant v2 ile aynıdır. Yeniden gönderim yanıtı da bu bantta, tek link olarak gösterilir.

### 6.3 Sekmeler (süzgeç)
- Beş sekme: Sizde bekleyen · Onayda · Okunuyor · Kapanan · Tümü. `role="tablist"`.
- Düğme iç boşluğu 11 px × 10 px; pasif `--mute`, hover'da `--ink`; seçili `--ink` + alt kenarda 2 px `--ink` çizgi (vurgu değil).
- Sayaç: 12,5 px, `--s2` hap (yarıçap 9 px, yatay 6 px).
- Kısayol `1`–`5`. Dar ekranda yatay kayar.

### 6.4 Dönem süzgeci
- Bölmeli düğme grubu: Tüm dönemler + her dönem. `--line` kenarlık, 13 px; seçili `--s2` zemin + `--ink` metin (`aria-pressed`); hover `--s1`.
- Sekmelerin sağında, `margin-left: auto`. Kısayol `Shift+D` sıradaki döneme geçer.
- Yanında: **Sıradaki iş** `N` ve **Belge yükle** `U` (ikincil düğmeler). 1280 px'te hepsi tek satıra sığar.
- Teslim edilemedi süzgeci (AC18.1): dönem süzgecinin sağında, yalnız teslim edilemeyen onay e-postalı belge varken (ya da süzgeç açıkken) görünen aç/kapa düğmesi: dur glifi + "Teslim edilemedi" + sayaç, `--stop` metin, `--line` kenarlık; açıkken `--stop` kenarlık + `--s2` zemin (`aria-pressed`). Açılınca Onayda sekmesine geçer ve yalnız bu belgeleri gösterir.

### 6.5 Grup başlığı
- Liste duruma göre gruplanır; başlık durumu bir kez söyler: glif + ad + `·` + sayı ("Aritmetik tutmuyor · 3").
- 13 px, 600, `--ink`; nokta ve sayı `--mute`. İç boşluk 18 px üst, 16 px yan, 6 px alt.
- Grup sırası: karantina (önce düzeltilebilir: mükerrer, aritmetik; sonra okunamadı, imza doğrulanamadı, desteklenmeyen) → kapıdan geçti → onay süresi doldu → onay bekliyor (süresi en yakın önce) → okunuyor → kapananlar.
- Satırlar `aria-labelledby` ile başlığa bağlıdır.

### 6.6 Liste satırı
- Tek bir bağlantıdır (`<a class="row" href="?doc=…">`); içinde düğme, çip, açılır kapanır hiçbir şey yok.
- İçerik: durum glifi (sözcük yalnız ekran okuyucuya) · tedarikçi adı (15 px, 500, tek satır, üç nokta) · tutar (15 px, 400, sağa dayalı; yoksa gri "tutar yok") · kısa gerekçe (gri, tek satır, üç nokta).
- Dar liste (kapsayıcı <720 px; masaüstündeki 440 px'lik sol bölme ve telefon): iki satır, ızgara `14px 1fr auto`; gerekçe adın altında 13 px. İç boşluk 9 px × 16 px (dokunmatikte 11 px dikey). Satır yüksekliği ≈ 62 px.
- Geniş liste (kapsayıcı ≥720 px; <1280 px ekranlarda tam genişlik liste): tek satır, ızgara `14px minmax(180px,.8fr) minmax(0,1.4fr) 150px`, en az 42 px, gerekçe 14 px.
- Gerekçe önceliği: engelleyen neden (kırmızı, dur glifli) → kapı gerekçesi / bütçe önizlemesi → teslim edilemeyen onay e-postası (kırmızı, dur glifli "Onay e-postası teslim edilemedi"; ADR-0011 §1) → kalan onay süresi (saat glifli) → durum sözü.
- Durumlar: varsayılan (zemin yok, üstte `--line`) · hover (`--s1` zemin, başka hiçbir değişiklik) · seçili (§6.7) · klavye odağı (içe dönük 2 px `--acc` halka).

### 6.7 Seçili satır
- Zemin `--sel`, solda içe dönük 3 px `--acc` çubuk, tedarikçi adı 600. `aria-current="true"`.
- ≥1280 px'te her zaman tam bir satır seçilidir (liste boş değilse).

### 6.8 Sağ bölme başlığı (yapışkan)
- Yapışkan, `--bg` zeminli, altında `--line`. İç boşluk 18 px üst, 32 px yan, 16 px alt (≤900 px: 12 px × 16 px).
- Sol: durum satırı (glif + tam durum sözü, 13 px gri) · belge başlığı (§2.4) · tutar satırı (net, yanında "net · brüt …" gri; onaydaysa kalan süre).
- Sağ: eylem düğmeleri, sağa dayalı (≤900 px'te başlığın altına iner, sola dayalı). **Eylem düğmeleri ekranda yalnız burada vardır.**
- <1280 px'te başlığın üstünde gezinme satırı: `← Liste` · `↑` · `↓` · "4 / 13".

### 6.9 Düğmeler

| Tür | Görünüm | Kullanım |
|---|---|---|
| Birincil | zemin ve kenarlık `--acc`, metin `--on-acc`; içindeki `kbd` beyaz kenarlıklı | Belgenin bir sonraki adımı: **Kaydet** `⌘ ↵`, **Onaya sun…** `S`; ayrıca Linki kopyala, teyit penceresinin onay düğmesi, Yükle. Bir görünümde en çok bir tane. |
| İkincil | zemin `--bg`, kenarlık `--ctl`, metin `--ink` | Sıradaki iş, Belge yükle, Kapat, Vazgeç, ← Liste, gezinme okları, Linki yeniden gönder… |
| Tehlikeli | **İkincil ile aynı görünüm**; kırmızı değil | **Elden çıkar…** `⌫`. Tehlike rengi yok; güvence davranıştadır: etiket `…` ile biter, teyit penceresi açar, pencerede odak Vazgeç'te başlar, tek tuşla tamamlanmaz. |

- Ölçü: en az 32 px yükseklik, iç boşluk 4 px × 14 px, 14 px / 500, yarıçap 6 px. Küçük: 28 px, 2 px × 9 px, 13 px. Dokunmatikte 40 px / 36 px.
- Durumlar: hover (ikincil `--s2`; birincil §3'teki karışım) · odak halkası · pasif (`opacity: .45`, `cursor: not-allowed`).
- Kısayol ipucu düğmenin içinde `kbd` olarak yazar; ≤700 px'te gizlenir.
- Hangi düğme ne zaman görünür (production hedefi, §8(b) uygulanmış hâli):

| Belge durumu | Sağ başlıkta |
|---|---|
| Karantina, düzeltilebilir (aritmetik, mükerrer) | Kaydet (birincil; değişiklik yokken pasif) · Elden çıkar… |
| Karantina, düzeltilemez (okunamadı, desteklenmeyen) | Elden çıkar… |
| Kapıdan geçti / süresi doldu, bütçe yetiyor | Onaya sun… (birincil; süresi dolmuşsa "Yeniden sun…") · Elden çıkar… |
| Kapıdan geçti, bütçe yetmiyor ya da zarf yok | kırmızı "Sunulamaz: …" metni · Elden çıkar… |
| Onayda | **Linki yeniden gönder…** (ikincil; ADR-0011, §6.13) |
| Deftere işlenmiş, reddedilmiş, ters kayıt, elden çıkarılmış | düğme yok; gri durum sözü |

### 6.10 Karşılaştırma çipi (imza öğe)
- Her kapı kararı "sol ⋛ sağ" biçimindedir: `[etiket değer] [operatör] [etiket değer]`.
- Ölçü: yükseklik 28 px, `--ctl` kenarlık, yarıçap 5 px, 13,5 px; yan hücre iç boşluğu 10 px, etiket 12,5 px gri; operatör kutusu en az 26 px, `--s2` zemin, iki yanında çizgi. Büyük çip (bütçe ön kontrolü, teyit penceresi): 36 px, 15 px, operatör 32 px; ≤700 px'te 30 px / 13 px.
- Tutan çip: nötr. Tutmayan çip: kenarlık ve operatör çizgileri `--ink`; tutmayan değer 500 + alt çizgi (1,5 px, 3 px aralık).
- Çip çiftleri: "okunan ≠ hesaplanan" ve "fark > tolerans". Mükerrer: "fatura no = kayıtlı". Bütçe: "net ≤ kullanılabilir".
- Değerler birimsiz tutardır (metin fontu, tablo rakamı); kodlar mono.
- Formül ipucu (ör. "net + KDV = brüt"): çipe **tıklayınca** ya da **klavye odağıyla** çipin altında koyu kutuda açılır; `Esc` ya da başka yere tıklama kapatır. Hover'da açılmaz. Ekran okuyucuya çipin metninde "Tutuyor/Tutmuyor: … Formül: …" olarak hep vardır.

### 6.11 Düzeltme alanı (AI / insan ayrımı)
- Düzeltilebilir belgede her tutmayan kontrol, düzenlenebilir bir denklemdir: `Net + KDV = Brüt`, `satır net × %20 = satır KDV`, `satır 1 + satır 2 + … = başlık net`. Mükerrerde: `Fatura no = kayıtlı belge`.
- Denklem kutusu: `--line` kenarlık, yarıçap 8 px, iç boşluk 14 px, başlık 15 px / 500.
- Terim: üstte etiket (12 px gri) · alan · altta kaynak notu (12 px, en az 18 px yükseklik).
- Alan: 128 px genişlik, iç boşluk 6 px × 8 px, `--ctl` kenarlık, 15 px metin fontu, tablo rakamı, sağa dayalı, `inputmode="decimal"`. Fatura no alanı 190 px, mono, sola dayalı. Sabit terim (KDV oranı) alan değil düz metindir.
- Operatörler: `+ ×` düz işaret; `=`/`≠` kutusu 28×36 px, `--ctl` kenarlık, `--s2` zemin. Tutmuyorsa kutu `≠` olur ve kenarlığı 2 px `--ink`.
- **Canlı kapı:** her tuşta kapı taslak üzerinde yeniden hesaplanır; operatör kutusu ve özet satırı anında güncellenir. Kaydet'e basılana kadar belge değişmez.
- Özet: tutmuyorsa kırmızı dur glifli "Kapı durdurur: N kontrol tutmuyor."; tutuyorsa gri "Kapı geçirir: bütün kontroller tutuyor."
- Okunamayan giriş: `aria-invalid="true"`, 2 px `--stop` kenarlık; kaydetme reddedilir. Tutar biçimi TR `1.234,56`, EN `1,234.56`.
- **AI / insan ayrımı:** AI'ın okuduğu değer işaretsiz, dik durur. İnsanın yazdığı değer "elle" işareti taşır: kesikli `--ctl` kenarlıklı küçük kutu + kalem glifi + metin ("elle, kaydedilmedi" / "elle düzeltildi"), yanında üstü çizili gri eski değer. (Her alanın altına "AI okudu" yazılması kusurdur, §8(c).)
- "AI okudu ↔ insan yazdı" bölümü: kaydedilmiş her düzeltme bir satır: alan adı · üstü çizili eski değer → "elle" işaretli yeni değer · kim, ne zaman. e-Fatura XML'inde yalnız departman değişebildiği ve AI çalışmadığı için bu bölümün başlığı "Departman değişikliği"dir (EN "Department change"); satır biçimi aynıdır.
- Para: tamsayı kuruş; kayan nokta yok. Satır KDV'si `floor((net × oran + 50) / 100)`.

### 6.12 Sağ bölme gövdesi
- İç boşluk 4 px üst, 32 px yan, 72 px alt (≤900 px: 16 px yan). Bölümler arası 28 px.
- Kapsayıcı ≥880 px: iki sütun, `minmax(0,1fr) 300px`, aralık 56 px. Daha darsa tek sütun.
- Ana sütun sırası: Kapı karşılaştırması → Yerinde düzeltme → AI okudu ↔ insan yazdı. Yan sütun: Geçmiş → Belge bilgisi.
- Teslim edilemeyen onay e-postası (AC18.1): kapı bölümünün mevcut notlarının altında `notice--problem` kutusu, başlık "Onay e-postası teslim edilemedi", altında alıcı başına "adres (rol) · hata sınıfı" ve ne yapılacağı cümlesi. Ham SMTP metni gösterilmez. Mevcut notların yeri değişmez.
- Kapı karşılaştırması: gerekçe cümlesi; tutmayan kontroller (etiket + çipler); "N/M kontrol geçti" açılır listesi (`<details>`, tıklamayla açılır); sunulabilir belgelerde bütçe ön kontrolü (büyük çip + cümle + "Limit − bloke − defter = kullanılabilir" satırı).
- Geçmiş: her olay iki satır (olay; altında gri 13 px "tarih saat · kim"). Belge bilgisi: iki sütunlu tanım listesi, 14 px; VKN, fatura no, dosya adı mono.
- Tarih saat İstanbul saatiyle; TR `gg.aa.yyyy ss:dd`, EN `yyyy-aa-gg ss:dd`.

### 6.13 Teyit penceresi
- Yerel `<dialog>`, kip. Genişlik `min(500px, 94vw)`, iç boşluk 22 px, `--ctl` kenarlık, yarıçap 10 px.
- İçerik: başlık · tedarikçi + tutar · (sunmada) büyük bütçe çipi + cümle · gri sonuç notu · sağ altta **Vazgeç** `Esc` (ikincil, ilk odak) ve onay düğmesi (birincil).
- Onaya sun ve Elden çıkar her zaman buradan geçer.
- **Linki yeniden gönder…** (ADR-0011, ikincil düğme, onaydaki belgenin başlığında): yedek onaycı varsa alıcı seçimi radyo grubudur ("Asıl · adres", "Yedek · adres"); teslim edilemeyen rol önseçilidir, kullanılabilir linki olmayan rol pasif ve "bu rolün linki yok" notludur. Yedek yoksa seçim yoktur, yalnız "Alıcı: adres" yazar. Not: eski link geçersiz olur, 72 saatlik süre uzamaz.

### 6.14 Komut paleti
- `⌘K` / `Ctrl+K` ya da arama düğmesi. Yerel `<dialog>`, genişlik `min(640px, 94vw)`, üstten %12.
- Arama alanı (16 px, kenarlıksız, altında çizgi; `role="combobox"`), sonuç listesi (`role="listbox"`, en çok %52 ekran yüksekliği), alt bilgi satırı (`↑ ↓ gez · ↵ seç · Esc kapat`).
- Sonuçlar gruplu: Belgeler (durum glifi + sözü, tedarikçi, fatura no mono, tutar; en çok 8) · seçili belgenin eylemleri · Süzgeç · Fatura dönemi · Ekrana git · Komut. Arama tedarikçi, fatura no, VKN ve dosya adında yapılır.
- Seçenek: iç boşluk 7 px × 10 px, yarıçap 6 px; hover `--s1`; seçili `--sel` + 3 px `--acc` sol çubuk; sağında kısayol `kbd`.
- Davranış: `↑ ↓` dolaşır (uçlarda döner), `↵` çalıştırır, `Esc` ya da dışına tıklama kapatır. Süzgeç dışındaki bir belge seçilirse süzgeç o belgenin sekmesine geçer.

### 6.15 Kısayol yardım katmanı
- `?` tuşu ya da üst çubuktaki `?`. Yerel `<dialog>`, genişlik `min(820px, 94vw)`.
- Başlık + Kapat `Esc`; üç sütun (her biri en az 220 px): Her yerde · Liste · Seçili belge. Her satır `kbd` + açıklama, 14 px.
- Altında not: yazı alanındayken tek tuş kısayolları çalışmaz; Onaya sun ve Elden çıkar tek tuşla tamamlanmaz.

### 6.16 Belge yükleme açılırı
- "Belge yükle" düğmesinin altında, sağa hizalı, 280 px, `--ctl` kenarlık, yarıçap 8 px. Departman seçimi · Dosya seç · dosya adı · Yükle (birincil). Tıklamayla ya da `U` ile açılır, `Esc` kapatır.

---

## 7. Etkileşim modeli

### 7.1 Kalıcı iki bölme (≥1280 px)
- Uygulama pencereyi doldurur (`100dvh`); sayfa kaymaz. Üst çubuk, link bandı ve süzgeç çubuğu sabittir.
- Sol bölme 440 px, sağında `--line`; sağ bölme kalan genişlik. **Her birinin kendi kaydırması vardır.** Sağ bölmenin başlığı ve eylemleri yapışkandır.
- İlk açılışta listenin ilk belgesi seçili gelir ve sağda açıktır; URL'ye `doc` yazılmaz.
- Seçim değişince sağ bölme yerinde güncellenir: animasyon yok, kaydırma başa döner.
- Sağ bölme hiç kapanmaz. Liste boşsa "Bu süzgeçte belge yok. Yeni belgeyi Belge yükle ile ekleyin." yazar.
- **Boş durumlar sonraki adımı söyler (AC14.4).** Yalnız metindir, mevcut `.empty` sınıfıyla çizilir; boşken tablo iskeleti çizilmez. Masa (yalnız OPERATOR): Belge yükle. Bütçe (FINANCE'in ilk ekranı) sol bölme: departman yoksa "Önce Yönetim'de departman ve operatör açın", varsa Zarf limiti. Bütçe sağ bölmesi zarf yokken: defterin ilk zarf ve ilk onayla oluşacağı. Defter kayıtları boşken: kayıtların onaylanan belgelerle oluşacağı. Yönetim › Departmanlar: Yeni departman. Bütçe'deki iki metin departman ve zarf sorgularının ikisi de bitince görünür; bekleme sırasında yalnız yükleniyor göstergesi vardır.

### 7.2 Hover
- Hover **yalnız zemin tonu** verir (satır, palet seçeneği, süzgeç `--s1`; düğme `--s2`).
- Hover ile hiçbir öğe belirmez, kaybolmaz, yer değiştirmez ya da boyut değiştirmez. Tooltip yok; `title` niteliği hiçbir öğede kullanılmaz.
- Bilgi ipuçları yalnız klavye odağı ya da bilinçli tıklamayla açılır (§6.10).
- Kabul ölçütü (prototipte otomatik sınanıyor): imleç liste ve bölme üzerinde gezdirilirken her öğenin kutusu, `display`, `visibility`, `opacity` ve `::after` içeriği değişmez.

### 7.3 Klavye haritası (tamamı)

| Tuş | Ne yapar |
|---|---|
| `⌘K` / `Ctrl+K` | Komut paletini açar/kapatır (her yerde, yazı alanında da) |
| `?` | Kısayol yardımı |
| `Esc` | Açık diyaloğu kapatır · yazı alanındaysa belge başlığına çıkar · yükleme açılırını kapatır · açık formül ipucunu kapatır · ≥1280 px'te odağı seçili satıra verir · <1280 px'te listeye döner |
| `↓` / `j` | Sonraki belgeyi seçer; sağ bölme ve URL izler |
| `↑` / `k` | Önceki belgeyi seçer |
| `↵` | Seçili (ya da odaktaki) belgenin detayına geçer: odak belge başlığına; <1280 px'te tam ekran açar |
| `1` … `5` | Süzgeç sekmesi |
| `Shift+D` | Sonraki fatura dönemi |
| `U` | Belge yükle açılırı |
| `N` | Sıradaki işi (ilk düzeltilebilir belgeyi) seçer, ilk alana odaklar |
| `E` | Seçili belgede düzeltme alanına odaklar (hedef: ilk **tutmayan** alan, §8(b)) |
| `⌘↵` / `Ctrl+↵` | Düzeltmeyi kaydeder, kapıyı çalıştırır (yazı alanındayken de) |
| `S` | Onaya sun: teyit penceresini açar |
| `⌫` / `Delete` | Elden çıkar: teyit penceresini açar |
| `Tab` | Doğal sıra: atlama bağlantısı → üst çubuk → süzgeçler → liste satırları → sağ bölme eylemleri → gövde |

Kurallar:
- Tek tuş kısayolları yazı alanında (`input`, `select`, `textarea`) ve bir diyalog açıkken çalışmaz.
- Odak bir düğme ya da bağlantıdayken `↵`/boşluk o denetimi çalıştırır; satır bağlantısı istisnadır (`E`, `S`, `⌫` satırdayken de çalışır).
- `j`/`k` sonrası odak seçili satırda kalır; <1280 px'te belge açıksa belge başlığına gider.
- Eylem yapılamıyorsa (ör. sunulamaz belgede `S`) hiçbir şey açılmaz; neden canlı bölgede duyurulur.
- Bütün durum değişiklikleri `role="status"` canlı bölgesinde duyurulur.

### 7.4 1280 px altı
- Liste tam genişlik olur (tek satırlı geniş düzen, §6.6); sayfa normal kayar. Sağ bölme ekranda yoktur ve otomatik seçim yapılmaz.
- Bir belgeye tıklamak/dokunmak ya da `↵`, belgeyi **tam ekran** açar: üst çubuk, band, süzgeçler ve liste gizlenir; yalnız belge kalır. Tek tıklama/dokunuş yeter.
- Belge başlığının üstünde `← Liste`, `↑`, `↓` ve "4 / 13" bulunur. `← Liste`, `Esc` ve tarayıcının Geri düğmesi listeye, **kalınan kaydırma konumuna** döner; odak o satıra gelir.
- Açarken geçmişe bir kayıt eklenir (`pushState`); bu yüzden Geri listeye döner.
- Pencere 1280 px'in üstüne çıkarsa ve seçim yoksa ilk belge seçilir.

### 7.5 390 px
- §7.4 ile aynı mantık. Farklar: liste satırı iki satırlı dar düzende; üst çubuk sarar; link bandı sarar; `kbd` ipuçları gizlenir; düğmeler 40 px; belge başlığı 19 px ve eylemler başlığın altında; çipler kapsayıcıdan taşmaz.
- Yatay taşma hiçbir genişlikte yoktur (TR ve EN, 390 / 1024 / 1279 / 1280 / 1440 px sınandı).

### 7.6 URL
- `?doc=<id>`: seçili belge. Kullanıcı seçimi değiştirdikçe güncellenir. ≥1280 px'te `replaceState` (j/k geçmişi kirletmez); <1280 px'te belge açılırken `pushState`.
- `?doc=` ile açılan sayfa o belgeyi seçili getirir; <1280 px'te doğrudan tam ekran açar. Belge geçerli süzgeçte değilse süzgeç belgenin sekmesine geçer.
- `?tab=mine|approval|reading|closed|all` (varsayılan `mine` yazılmaz), `?p=<dönem>`, `?lang=tr|en`.
- Tarayıcı Geri/İleri seçimi ve açık/kapalı durumu geri yükler.

### 7.7 Kaydet sonrası gruba kayma ve seçimin kaderi
- Kaydet → kapı yeniden çalışır.
  - **Geçerse:** belge "Kapıdan geçti" grubuna taşınır. Satırlar yeni yerlerine 160 ms'de kayar (`ease-out`, FLIP); renk parlaması yok; `prefers-reduced-motion`'da hareket yok. **Seçim belgeyle birlikte kalır**; sağ bölme yerinde güncellenir ve "Onaya sun…" çıkar. Odak belge başlığına gelir.
  - **Geçmezse:** belge karantinada kalır, kalan tutmayan kontrol sağda görünür, odak ilk alana döner.
- Onaya sun / Elden çıkar → belge geçerli listeden çıkar. ≥1280 px: seçim, **onun yerine kayan satıra** geçer (sonuncuysa bir üsttekine). <1280 px: listeye dönülür. Onaya sunmada link bandı üstte belirir.
- Sekme ya da dönem değişince: ≥1280 px'te yeni listenin ilk belgesi seçilir.

---

## 8. Production kararları (prototipte olmayan ya da değişen)

### 8.1 Liste satırı
- **1. satır:** fatura no (Source Code Pro 500). Fatura no yoksa (UPLOADED, PARSE_FAILED) dosya adı (Nunito Sans 500) başlık olur ve 2. satırda tekrar edilmez.
- **2. satır:** departman · dönem · dosya adı (Nunito Sans 400, taşarsa kısaltılır; tam hâli detayda). Boş parça ve ayracı basılmaz.
- **3. satır:** tek gerekçe (öncelik: dur → kapı/bütçe → süre → durum sözü). Tutar sağda; net yoksa "—", asla "0,00".
- VKN detayda kalır. ⌘K araması fatura no, VKN ve dosya adında çalışır. Tedarikçi adı veri modelinde yoktur.
- Satır bir `<a href="?doc=…">`: sol tık sayfayı yenilemeden seçer (tek gösterimlik link bellekte yaşar); Cmd/Ctrl/Shift/orta tık tarayıcıya bırakılır.

### 8.2 Bütçe ön kontrolü
- Yalnız EXTRACTED ve EXPIRED belgelerde, belgenin kendi zarfı için hesaplanır (domain `precheck`).
- "Zarf yok" ve "N ₺ eksik" kırmızı "dur"dur; satır başına tek kırmızı öğe.
- Ön kontrol yalnız bilgidir: sunma kilit altında yine 409 dönebilir; sözlük mesajı teyit penceresinde gösterilir ve liste yenilenir.

### 8.3 Tipografi kuralları
- Nunito Sans 400–500; 600 yalnız başlıklar (h1–h3, logo, belge başlığı) ve seçili satır. 700 ve üstü yasak.
- Mono yalnız VKN/TCKN, fatura no ve onay linki. Dosya adı her yerde gövde fontudur.
- `→` için font ödünç alınmaz; `ui/glyphs.tsx` içindeki `ArrowGlyph` (14×14 SVG) kullanılır. `↔` metinde kullanılmaz.
- Para birimi ₺: TR `3.500,00 ₺`, EN `₺3,500.00`. Tarih/saat: TR `gg.aa.yyyy SS:dd`, EN `yyyy-aa-gg SS:dd` (Europe/Istanbul).

### 8.4 Token disiplini
- Token'lar tek katmanlı semantik rollerdir (`--bg --s1 --s2 --line --ctl --ink --mute --acc --on-acc --sel --stop --scrim`); ilkel palet yok. Koyu tema ileride aynı adları yeniden tanımlar.
- Renk yalnız `var(--…)`; boşluk yalnız `var(--…)`, `0`, `auto`; `calc()` içinde yalnız `var()`. TSX'te `style` niteliği yok (Faz B'de `check-boundaries` ile kilitlenir).

### 8.5 Teyit ve hover
- Teyit penceresi yalnız SUBMIT, DISCARD, APPROVE, REJECT, REVERSE ve yönetimde ARCHIVE, DISABLE ve geri alma (UNARCHIVE) için; ilk odak Vazgeç; tek tuşla tamamlanmaz. Limit kaydetme modalsızdır (yeni "kullanılabilir" satır içinde görünür). Yönetim formları (yeni departman, düzenle, yeni kullanıcı, şifre yenile, yeniden aç) aynı pencere iskeletini kullanır (§8.8).
- Dönem kapatma (Dilim 10, AC10.3) geri alınamaz; bu yüzden ConfirmDialog ister: ilk odak Vazgeç, onay düğmesi "Dönemi kapat".
- Hover yalnız zemin tonunu değiştirir; hover'la açılan içerik ve `title` niteliği yoktur.

### 8.6 Bütçe (FINANCE)
```
┌ Spend|Gate   Bütçe                     [ Ara…  ⌘K ]  finans  TR|EN  ? ┐
├───────────────────────────┬─────────────────────────────────────────────┤
│ Kasım 2026                │ Operations · Kasım 2026                      │
│ ▌Operations  38.200,00 ₺  │ Limit − bloke − defter = kullanılabilir      │
│   kullanılabilir · %38    │ Limit [ 100.000,00 ]  [Kaydet]               │
│                           │ Deftere işlenenler · 7                       │
│                           │  ABC2026000000001  15.11.2026 · 1234567890   │
│                           │                     12.480,00 ₺ [Ters kayıt…]│
│                           │ Ters kayıtlar · 1   −3.500,00 ₺ (kırmızı)    │
└───────────────────────────┴─────────────────────────────────────────────┘
```
- Oranlar gri; ters kaydın negatif tutarı kırmızıdır (`--stop`). Ters kayıt zorunlu gerekçeli teyit penceresiyle yapılır.

### 8.7 Onaycı
- Yalnız linkle açılır; klavye kısayolu yok. Kalan süre düz metindir. Onayla/Reddet teyit penceresiyle.
- Karar sonrası makbuz; süresi dolmuş/kullanılmış link (410) ve geçersiz link (404) ayrı ekranlar. Kimlik yerine yalnız rol gösterilir.

### 8.8 Yönetim (FINANCE, Dilim 8; geri alma ve olay kaydı Dilim 19)
- Adres `/?view=admin`; üst çubukta "Bütçe · Yönetim" sekmeleri. Düz sol tık sayfayı yenilemeden geçer (`pushState`), değiştirici tuşlu tık tarayıcıya bırakılır; F5 görünümü korur. OPERATOR bu adresi açarsa URL köke döner.
- Tek kaydırmalı sütun (24 px üst, 32 px yan, 72 px alt; ≤900 px'te 16 px), iki bölüm arası 40 px. Bölüm başlığı 16 px / 600 + gri "· N" sayısı; sağında tek ikincil küçük düğme.
```
┌ Spend|Gate   Bütçe   Yönetim             [ Ara…  ⌘K ]  finance@… (Finans)  TR|EN  ? ┐
│ Departmanlar · 3                                           [Yeni departman…]       │
│  Ad          Onaycı e-postası          Durum     Eylemler                          │
│  Operations  approver@…                Aktif     [Düzenle…] [Arşivle…]             │
│  Facilities  facilities-approver@…     Arşivli   [Geri al…]                        │
│ Kullanıcılar · 3                                            [Yeni kullanıcı…]       │
│  E-posta              Rol       Durum   Açılış             Eylemler                │
│  finance@… (siz)      Finans    Aktif   07.12.2026 10:00   [Şifre yenile…] [Pasife al…] │
│  eski@…               Operatör  Pasif   01.12.2026 09:00   [Yeniden aç…]           │
│ Olay kaydı · 42                     Olay [Tümü ▾]  Hedef [Tümü ▾]                   │
│  Zaman             Aktör        Olay                Hedef        Değişiklik          │
│  15.12.2026 10:02  finance@…    Departman güncel.   Operations   Yedek: b@… → —      │
│  15.12.2026 10:01  finance@…    Yeniden açıldı      eski@…       Durum: Pasif → Aktif│
│  07.12.2026 09:00  Sistem       Kullanıcı açıldı    finance@…    Rol: Finans         │
│  ‹ Önceki   1 / 2   Sonraki ›                                                       │
└────────────────────────────────────────────────────────────────────────────────────┘
```
- Tablolar `.tbl` ilkelidir. Rol ve durum düz metindir; "Arşivli" ve "Pasif" gri (`.mute`), rozet ya da renk yoktur. Arşivli satırın tek eylemi "Geri al…", pasif satırın tek eylemi "Yeniden aç…"tır (Dilim 19, ADR-0012 §7–§8).
- Bütün formlar `ConfirmDialog` + `Field` ile açılır; değerler göndermeden önce `src/contracts/admin.ts` şemasıyla doğrulanır. Şifre alanları `type="password"`, `autocomplete="new-password"`; pencere her açılışta boş başlar. Form penceresinde (yeniden açma dahil: yeni şifre zorunludur) ilk odak ilk alandadır; yalnız teyit olan ARCHIVE, DISABLE ve geri alma pencerelerinde Vazgeç'tedir.
- Hatalar pencere içinde `ErrorNotice` ile (kırmızı yalnız engelleyen bilgi, §5): `LAST_FINANCE_ADMIN`, `EMAIL_ALREADY_EXISTS`, `DEPARTMENT_ALREADY_EXISTS`, `DEPARTMENT_ARCHIVED`, `USER_DISABLED`, `USER_ACTIVE`, `DEPARTMENT_ACTIVE`. Başarı, sayfa başında `DoneNotice` canlı bölgesinde duyurulur.
- **Olay kaydı** (AC19.6) üçüncü bölümdür: başlık satırında iki seçici (Olay, Hedef; "Tümü" varsayılan), sayfa başına 25 satır, yeniden eskiye; altında Önceki / Sonraki. Süzgeç değişince sayfa 1'e döner. Aktör yoksa gri "Sistem" yazar. Değişiklik sütunu gri tek satırdır: değişen her alan `Alan: önce → sonra`; durum alanları "Aktif / Pasif / Arşivli" diye okunur; açılış olayı yalnız rolü ya da onaycıyı, şifre olayı "Yalnız şifre", değişmeyen güncelleme "Değişiklik yok" der. Ham jsonb gösterilmez. Olay kaydı ad ve e-postaları tekrarladığı için testler satırları Departmanlar/Kullanıcılar bölgelerinden arar.
- Kendi hesabını pasife alma ya da kendi şifresini yenileme oturumu bitirir: önbellek temizlenir, URL köke döner, giriş formu görünür (şifre yenilemede "Şifreniz değişti" notu).
- Arşivli departman her yerde adıyla okunur, yanına gri "(arşivli)" yazılır (liste, detay, bütçe, onay sayfası). Yükleme ve zarf seçicileri yalnız aktif departmanları listeler; karantina düzeltmesindeki seçici, belgenin mevcut arşivli departmanını "(arşivli)" etiketiyle tutar.

---

## 9. Prototip kusurlarının production çözümü

- **(a)** Tutmayan kontrol tek yerde ve canlıdır: düzenlenebilir denklem. Geçen kontroller kapalı `<details>` içindeki kontrol tablosundadır. Kırmızı "dur" bölmede bir kez.
- **(b)** "Düzelt" düğmesi yok; düzeltilebilir belge doğrudan düzenlenebilir gelir. `E` ilk tutmayan alana odaklar. Kaydet ve `⌘↵` değişiklik yokken ya da geçersiz alan varken pasiftir.
- **(c)** "AI okudu" açıklaması bölüm başında bir kez; yalnız insan değişikliği "elle" işareti ve üstü çizili eski değerle gösterilir.
- **(d)** Tüm kontrol sayıları domain `arithmeticChecks`'ten gelir; liste ve detay aynı kaynağı kullanır.
- **(e)** Reddedilen eylemin sonucu görünür satır içi nottur (ör. link bandında "Önce linki kopyalayın"); yalnız ekran okuyucuya yazılmaz.
- Düzeltme taslağı belge kimliğine bağlıdır; j/k geçişinde kirli girdi başka belgeye sızmaz.

---

## 10. Cilalama (ertelenen)

v2.0 sonrası; ROADMAP'e ancak ADR ile girer. Bu aşamada yapılmaz.

- [ ] Mono font uyumu: Source Code Pro'nun Nunito Sans yanında boyu, koyuluğu, satır hizası.
- [ ] Vurgu karakteri: gece lacivertinin mürekkepten ayrışması; seçili satır zemini ve odak halkasının belirginliği.
- [ ] Koyu tema (bütünüyle ertelendi; tema düğmesi yok).
- [ ] Vurucu anlar: kapıdan geçme, onaya sunma, link kopyalama geri bildirimi; gruba kayma hareketinin karakteri.
- [ ] Boş durumlar: boş süzgeç, hiç belge yok, sıradaki iş kalmadı, arama sonucu yok.
- [ ] Formül ipucunun alttaki satırın üstüne binmesi.
- [ ] 390 px'te yapışkan başlığın yüksekliği.
