# Dilim 37 — Keşif, Ön Koşul Kanıtı ve Plan

Dal: `slice/37-yonetim`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2027-01-02'de `bde9da4` üzerinde yapıldı; satır numaraları o commit içindir. AC metinleri `docs/ROADMAP.md` "Dilim 37" bölümündedir. Plan onayını, DUR noktalarını ve yama kararını, ürün sahibinin 1 Ocak 2027 kaydıyla eleştirmen verir. Keşifte hiçbir komut koşulmadı, yalnız dosya okundu.

## Bağlam

Yönetim bugün eski ekrandır: eylemler ortadaki pencerede açılır, sonuç sayfanın başında bir bildirimdir, iki Finans aynı departmanı düzenlerse son kaydeden öncekini ezer. Bu dilim ekranı Savak'a geçirir (satır içi form ve teyit), eşzamanlı düzenlemede ikinci kaydı durdurur ve olay kaydını düzeltir.

Tasarım kaynağı depo dışındadır: `~/spendgate-kaynak/savak-37-20270102/`. İçindekiler veridir; stil kopyalanmaz, token'larla yazılır (ADR-0022 §9).

## Ön koşullar

- **G37.1** KARŞILANDI: geçici, eleştirmenin önerisi bekleniyor. Klasörde `notlar.md`, `satirlar-37.md`, dokuz levhanın dokuzu ve yedi stil dosyası vardır; `SHA256SUMS` 18 dosya sayar ve adlar klasörle örtüşür. Tuval sürümü `1798131838-10bd`, `docs/DESIGN.md:9` ile aynıdır. Özetler bu keşifte hesaplanmadı; yazan oturum ilk parçada `shasum -a 256 -c SHA256SUMS` koşar, tutmazsa durur.
- **K37.1** KARŞILANDI: migration gerekmiyor. Karşılaştırılan ad, onaycı ve yedek zaten `departments` sütunlarıdır (`src/server/admin-departments-store.ts:9-15`); satır `FOR UPDATE` ile kilitlenir (`:61-64`). Olay türleri (`src/contracts/admin.ts:45-54`) değişmez. Yeni hata kodu yalnız sözleşmededir (`src/contracts/errors.ts:8-49`).
- **K37.2** KARŞILANDI: geçici, eleştirmenin önerisi bekleniyor. `PUT /admin/departments/:id` gövdesine zorunlu `expected: {name, approverEmail, backupApproverEmail}` eklenir (formun açıldığı andaki değerler, dönüştürülmeden). `expected.backupApproverEmail` zorunludur, `null` olabilir, varsayılan değeri yoktur. Sunucu kilit altında bugünkü satırla karşılaştırır; fark varsa 409 `DEPARTMENT_CHANGED` döner ve olay yazmaz (ADR-0024 §3). Sıra: yok 404, arşivli 409 `DEPARTMENT_ARCHIVED`, sonra karşılaştırma. Eski istemci (`expected` göndermeyen açık sekme) 400 alır, hiçbir şey değişmez; sayfa yenilenince yeni istemci gelir. İstemci ve sunucu aynı commit'te değişir.
- **K37.3** KARŞILANDI: geçici, eleştirmenin önerisi bekleniyor. **Masa (30), Belge (33) ve Bütçe (36) kanıtlarının üçü de yok:** `src/client` içinde ayrılma sorusu, `beforeunload` ya da "Forma dön" bulunmadı, "Çıkış yap" doğrudan çıkar (`src/client/screens/frame.tsx:78`), ayrı Belge sayfası yoktur (`src/client/main.tsx:35-36`). ROADMAP bu durumda ■ DUR ve SOR ister. Plan, eleştirmenin önceki plandaki 2. bulgusuna göre yazıldı: 37 yalnız Yönetim parçasını kanıtlar, L111 Dilim 38'de kapanır (ADR-0031 ve ROADMAP yaması). Geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı.

## Keşif (`dosya:satır`)

- Güncelleme karşılaştırmasız yazar: `src/server/admin-departments-store.ts:71-95`; rota `src/server/admin.ts:84-93`. Değişiklik içermeyen PUT da olay yazar (AC37.3'ün sunucu yarısı hazır).
- Pasife alma, şifre yenileme ve yeniden açma kilit altında durum denetler; "bu arada" cümlelerinin kodları zaten vardır: `src/server/admin-users-store.ts:76-101`, `:111-146`, `:153-181`.
- Form her Kaydet'te istek gönderir (`src/client/screens/admin/department-dialogs.tsx:50-60`, AC37.2); yedek hatası alanın altında değil penceredir (AC37.5).
- Olay kaydı: değişim metni `events-section.tsx:22-50` (oluşturmada yalnız onaycı, `:40-43`, L91), süzgeçlerde Olay önce ve Hedef'ten bağımsız (`:74-112`), aktör "Sistem" (`:135-137`, `i18n/tr/admin.ts:101`).
- Bölümler ayrı sorgudur ama "Yeniden dene" yoktur ve "Yeni …" veri gelmeden açıktır (`sections.tsx:23-56`, `:69-73`).
- Sonuç bildirimi çevrilmiş metin olarak tutulur (`admin.tsx:63`, `:116-119`; #102'nin nedeni).
- `keepPreviousData` (`src/client/queries/admin.ts:146`) yeni sorgu düşünce eski satırları tutmaz; levha tutar. Son başarılı sayfa ekranda ayrıca saklanır.
- Yönetim sorgu ve işlemleri varsayılan `networkMode`'dadır: çevrimdışıyken işlem bekler, "yanıt gelmedi" görünmez. İşlemler `networkMode: "always"` alır.
- Savak'ta oturumlu sayfanın üst şeridi yoktur; `SvPage` yalnız ad ve dil taşır (`src/client/ui/savak.tsx:10-27`).
- `src/client/ui/savak.css` 410 satırdır; ona ekleme yapılmaz, yeni stil yeni dosyaya yazılır.
- #101 ve #102 `docs/discovery/slice-19.md:77`'de yazılıdır. **#97 ve #98'in metni depoda yoktur** (yalnız ADR-0017 §6 numaralarını sayar).
- `docs/MILESTONES.md:37` L111'i anmaz; değişmez.

### Bozulacak testler ve sahibi olan parça

| Dosya | Yer | Parça |
|---|---|---|
| `tests/admin-departments.test.ts`, `admin-events.test.ts`, `admin-users.test.ts` | PUT gövdeleri (`:17-18`, `:61-62`; `:23-24`; `:92-95`) | P1 |
| `e2e/admin-events.spec.ts` | `:86-100` süzgeç ve metin | P2 |
| `e2e/savak.spec.ts` | `:68` katman sayısı, `:89-91` "Yönetim değişmedi" | P2; sayı P3 ve P5'te yine artar |
| `e2e/admin.spec.ts` | `:73-79`, `:139-149` | P3 |
| `e2e/admin-events.spec.ts` | `:43-48`, `:75-81` | P3 |
| `e2e/approval-resend.spec.ts` | `:44-62` | P3 |
| `e2e/first-run.spec.ts` | `:112-117` | P3 |
| `e2e/admin.spec.ts` | `:81-87`, `:94-137`, `:171-211` | P4 |
| `e2e/admin-events.spec.ts` | `:50-65` | P4 |
| `e2e/first-run.spec.ts` | `:119-125` | P4 |
| `e2e/old-screens.spec.ts` | `:110-133` (Açılış artık yalnız tarih) | P4 |
| `e2e/support/ui.ts` `logout` | `:25-28`; `admin.spec.ts:191` Yönetim'de çağırır | P5 |
| `e2e/first-run.spec.ts` | `:67-77`, `:94-102` (dil düğmeleri hesap menüsüne girer) | P5 |
| `tests/old-screens.test.ts` | `:31` ("admin" artık eski ekran değil) | P5 |

`e2e/support/ui.ts:43-45` (`adminRow`) bölüm adının başını arar; yeni bölümler aynı adla çalışır.

## Kapsam

L46, L48, L88, L89, L90, L91, L174, L175, L202; L111 ve L221'in Yönetim parçaları. Yönetim'in Savak ekranı, yeni üst şerit (Bütçe, Yönetim, Ara, hesap menüsü), ortak ayrılma sorusu, `docs/PRODUCT.md`, ADR-0031, ROADMAP yaması.

## Kapsam dışı ve yasaklar

- Palet ve klavye yardımının içeriği ve görünüşü (38); bugünkü palet ve yardım kalır.
- Telefon düzeni ve "Yönetim masaüstünde açılır." (41); Masa, Belge ve Bütçe ekranları; `screens.css` (`0 diff`).
- Migration, şema, `src/domain/` değişikliği. #94 (yedeği göndermeyen PUT yedeği siler) değişmez.
- Üretim yığını, `.env`, 3200 ve 5433 kapıları. Kilitli dosyalar doğrudan değişmez; yama `var/otomasyon/yama/` altına yazılır.
- Git kaydı, dal, gönderme ve PR programındır.
- Savak CSS'i `savak` katmanında, dosya başına tek `@layer savak` bloğu, yalnız token ve `ui/` parçaları; JSX `style` yok; dosya en çok 350 satır.

## Taslaklar (ADR-0022 §11)

Taslak levhanın yerini tutmaz. Eleştirmenin plan kararıyla geçerlidir: geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı.

### 1. Üst şerit ve hesap menüsü — levha: `Yonetim`, `YonetimIngilizce`

```
┌────────────────────────────────────────────────────────────────────┐
│ Savak   Bütçe   Yönetim                    [Ara  ⌘K]    Finans ▾  │
└────────────────────────────────────────────────────────┬───────────┴─┐
                                                         │ finans@…    │
                                                         │ Rol: Finans │
                                                         │ ■ Türkçe    │
                                                         │   English   │
                                                         │   Çıkış yap │
                                                         └─────────────┘
```

### 2. Kapalı liste ve açık satır — levha: `Yonetim`, `Yonetim1024`, `YonetimAdimlar` (2, 9, 10), `YonetimKullanici` (3, 15), `YonetimUzun`

```
Yönetim
Departmanlar   7 aktif · 1 arşivli                      [Yeni departman…]
 Departman                Onaycı                 Yedek onaycı
 Ar-Ge                    okan.er@…
▌Tesis ve İdari İşler     selin.aydin@…          burak.demir@…
▌[Düzenle…] [Arşivle…]    Kaydedildi.
 Satın Alma (arşivli)     satinalma.onay@…       satinalma.yedek@…

Kullanıcılar   4 aktif · 1 pasif                        [Yeni kullanıcı…]
 E-posta                               Rol          Açılış
 operator@…                            Operatör     02.03.2026
▌finans@… (siz)                        Finans       02.03.2026
▌[Şifre yenile…] [Pasife al… kapalı]   Son aktif Finans hesabı pasife alınamaz.
```

Teyit aynı açık alandadır: "**Departman arşivlensin mi?** …" ve altında [Arşivle] [Vazgeç] (odak Vazgeç).

### 3. Düzenleme formu — levha: `YonetimAdimlar` (3–8, 11–19), `Yonetim1024`, `Yonetim768`

```
▌Departman adı             Onaycı e-postası            Yedek onaycı (isteğe bağlı)
▌[Tesis ve İdari İşler ]   [yeni.onayci@…        ]     [burak.demir@…        ]
▌                          Onay linkleri bu adrese…    Ayrı link gider; ilk karar…   ← alan hatası ipucunun yerinde
▌Onayda bekleyen belgelerin linki eski adreste kalır; yeni adrese operatör gönderir.  ← notun yeri ayrılı
▌[Kaydet] [Vazgeç]   Kaydediliyor… / Kaydedilmedi; departman bu arada değişmiş.       ← sonucun yeri ayrılı
```

768'de alanlar iki sütundur; ad iki sütunu kaplar.

### 4. Yeni kullanıcı formu ve düşen bölüm — levha: `YonetimKullanici` (1, 2, 9, 10), `Yonetim768`, `BHY_Yonetim`

```
Kullanıcılar                                            [Yeni kullanıcı… kapalı]
▌Yeni kullanıcı
▌E-posta [                  ]  Rol [●Operatör][ Finans]   Şifre [••••••] [Göster]
▌                              Rol sonradan değişmez.     En az 12 karakter.
▌[Oluştur] [Vazgeç]

Olay kaydı
 ● Olay kaydı alınamadı.   [Yeniden dene]
```

### 5. Olay kaydı — levha: `YonetimOlay`, `Yonetim`, `YonetimIngilizce`

```
Olay kaydı   32 olay · kayıtlar silinmez
Hedef [Tümü ▾]   Olay [Tümü ▾]    Yükleniyor…
 Zaman              Olay                                              Hedef
 17.12.2026 09:05   Şifre yenilendi                                   operator@…
                    finans@…
 19.11.2026 14:26   Departman güncellendi                             Bilgi Teknolojileri
                    Değişiklik yok · finans2@…
 02.03.2026 09:14   Departman açıldı                                  Tesis ve İdari İşler
                    Onaycı: selin.aydin@…; Yedek: burak.demir@… · finans@…
 02.03.2026 09:00   Kullanıcı açıldı                                  finans@…
                    Rol: Finans · sistem
 32 olayın 1–25 arası                             [‹ Önceki]  1 / 2  [Sonraki ›]
```

### 6. Ayrılma penceresi — levha: `Yonetim`, `YonetimAdimlar` (pencere `kt-so`; stil `savak-palet.css`)

```
              ┌──────────────────────────────────────────────┐
              │ Yazılanlar silinsin mi? 2 değer kaydedilmedi.│
              │ [Sil ve çık]   [Forma dön]  ← odak           │
              └──────────────────────────────────────────────┘
```

## Plan

### Seam kararları

- Sözleşme: `departmentUpdateSchema = departmentInputSchema.extend({ expected })`; oluşturma gövdesi değişmez.
- Formun açıldığı anda satırın bir kopyası alınır. "Değişti mi" hesabı, "Kaydet kapalı", yedek/onaycı notu ve `expected` bu kopyadan gelir; liste arkada yenilense de kopya değişmez. Karşılaştırma `departmentInputSchema`'nın normalleştirmesiyle aynıdır (ad boşlukları, e-postada büyük harf).
- Ekran durumu tek yerdedir: aynı anda tek açık satır ya da tek yeni form. Sonuç ve alan hatası metin değil anahtar olarak tutulur.
- Kaydedilmemiş değer sayısı: düzenlemede değişen alan; yeni formda dolu yazı alanı (rol sayılmaz); şifre formunda dolu şifre; teyitte 0; "bu arada değişmiş" ve "yanıt gelmedi" hâllerinde 0.
- Ayrılma sorusu ortak parçadır (`src/client/ui/`): sayfa sayıyı bildirir; üst menü, "Çıkış yap" ve palet gezinmesi ortadaki pencereden geçer; sekme kapatma ve yenileme `beforeunload`. Masa, Belge ve Bütçe sonra buna bağlanır.
- İş sürerken üst menü ve "Çıkış yap" çalışmaz, palet açılmaz, Esc ve Vazgeç kapalıdır.
- "Bu arada" yanıtlarında (`DEPARTMENT_CHANGED`, `DEPARTMENT_ARCHIVED`, `DEPARTMENT_ACTIVE`, `USER_DISABLED`, `USER_ACTIVE`, `LAST_FINANCE_ADMIN`) satır yenilenir, form yerinde durur ve yalnız kapatılır.
- "Son aktif Finans" istemcide kullanıcı listesinden hesaplanır; sunucu kuralı aynen kalır.
- Düzenlenen satır sayfa yenilenene kadar yerinde kalır; yeni kayıt sıralı yerine girer ve açık gelir. Departmanlar ada, kullanıcılar role (Operatör, Finans) sonra e-postaya göre sıralanır.
- Olay zamanı iki dilde de yılıyladır (`formatInstant`); kullanıcı "Açılış" yalnız tarihtir.

### Parçalar

P1 sunucu ve sözleşme · P2 olay kaydı · P3 departmanlar · P4 kullanıcılar · P5 üst şerit, ayrılma sorusu, ADR-0031 ve yama · P6 ölçüler ve kanıt. Her parça, sildiği pencereyi kullanan bütün e2e adımlarını kendi içinde günceller ve bütün denetim yeşil biter.

P2–P4 arasında yeni bölümler eski üst çubuğun altında görünür; yeni şerit P5'te gelir.

■ DUR ve SOR: P1 (sözleşme değişikliği)

■ DUR ve SOR: P5 (L111'in taşınması, kilitli dosya yaması)

### #97 ve #98

P2'nin ilk adımı `gh issue view 97` ve `gh issue view 98`'dir; metinler bu belgeye eklenir ve her biri için önce başarısız test yazılır. Okunamazsa P2'nin kalanı yapılır, kusur tahmin edilmez, AC37.4 ve L202 "kapandı" yazılmaz ve PR'dan önce eleştirmene dönülür.

**P2 sonucu: #97 ve #98 okunamadı** (yazan oturumun araçlarında `gh` yoktu). #101 ve #102 testleriyle giderildi (`e2e/admin-event-log.spec.ts`).

**P6 sonucu: dört kusur da giderildi.** #97 ve #98'in metnini program P6'nın görevinde verdi:

- **#97** Olay sayısı ile sayfa satırları ayrı anlarda okunuyordu. Artık tek `repeatable read, read only` işlemindedir (`src/server/admin-events.ts`; `tests/admin-events-snapshot.test.ts` araya gerçek bir kayıt sokar, düzeltmeden önce "toplam 1, satır 2" ile düştü). Kayıttaki "sıra `created_at` ile verilir, commit sırasından farklı görünebilir" gözlemi değiştirilmedi.
- **#98** `as keyof` dönüşümü kalktı; etiketi olmayan anlık görüntü alanı artık derlenmez (`event-line.ts` `fieldLabel`; `tests/admin-event-line.test.ts`).

**G37.1 özeti (P6):** `SHA256SUMS`'ın saydığı 18 dosyanın 18'i tutuyor. Depoda kalmayan, dosyaları yalnız okuyan tek seferlik bir testle hesaplandı. Hesap plandaki gibi ilk parçada değil, son parçada yapıldı.

### Testler

- AC37.1: `tests/admin-department-conflict.test.ts` (eski `expected`, eşzamanlı iki istek, olay sayısı, 400'ler); `e2e/admin-departments.spec.ts` iki oturum ve cümle.
- AC37.2: e2e'de PUT isteği sayılır; `tests/admin-department-form.test.ts`.
- AC37.3: sunucuya değişikliksiz PUT, olay kaydında "Değişiklik yok".
- AC37.4: `tests/admin-event-line.test.ts` ("sistem", yedek, "Değişiklik yok"), `e2e/admin-event-log.spec.ts`, `e2e/admin-events.spec.ts`.
- AC37.5: alanın altında hata (`e2e/admin-departments.spec.ts`, `approval-resend.spec.ts`).
- AC37.6, AC37.7: `e2e/admin-users.spec.ts`.
- AC37.8 (yamayla Yönetim): `e2e/admin-leave.spec.ts`.
- AC37.9: `e2e/admin-layout.spec.ts`.

## Önceki plana bulgular

1 → P5'te ADR-0031 (`Proposed`). 2 → P5'te ROADMAP yaması. 3 → yukarıda "#97 ve #98". 4 → yukarıda altı taslak. 5 → P3 ve P4'ün e2e listeleri. 6 → P2'de `savak.spec` güncellenir. 7 → P5'te çıkış yardımcısı. 8 → P5 kuralı ve testi. 9 → P5'te üç palet komutu. 10 → seam kararları, P1 ve P3. 11 → P5'te `admin.css` silinir.

## Canlı kontrol listesine girecekler

- Livecheck yığınında iki ayrı oturum: aynı departman açılır, biri kaydeder, öteki "Kaydedilmedi; departman bu arada değişmiş." görür; olay kaydında tek satır vardır.
- Değişiklik yapılmadan "Kaydet" kapalıdır; ağ listesinde istek yoktur.
- Olay kaydı: e-posta ya da "sistem", "Departman açıldı"da yedek, Hedef süzgeci Olay'ı daraltır.
- Son aktif Finans'ta "Pasife al…" kapalıdır ve nedeni yanındadır.
- Bir bölümün isteği kesilir: ötekiler çalışır, o bölümde "Yeniden dene".
- Form doluyken "Bütçe", "Çıkış yap" ve palet komutları sorar; dil değişince yazılan kalır; sekme yenilenince tarayıcı uyarır.
- 768, 1024 ve 1440 px'te TR ve EN, dokuz levhayla yan yana ekran görüntüsü ve sapma listesi.
- Ana JS parçasının boyutu önce ve sonra PR'a yazılır (L185).

## Levhadan bilinen sapmalar

- Palet ve klavye yardımı eski görünüşüyle kalır (38).
- Paletten ayrılırken soru paletin içinde değil, ortadaki pencerededir (paletin içi 38'in işi, AC38.9).
- Satır içi formun alanları 768–1199'da iki, 1200 ve üstünde üç sütundur (notlar S9'un eşikleri); levhanın stili üç sütuna 928 px'te geçer.
- Dil değiştirilince sonuç cümlesi ve alan hatası silinmez, yeni dile döner (geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı).
- Tarayıcının geri tuşu yazılanı sormadan siler; ayrı iş olarak kaydedilecek (geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı).
- Açık satırın kendisine yeniden basıp kapatmak da sorar (yazılan onunla da kaybolurdu).

P6'da eklenenler. Karşılaştırma levhaların kodu ve `stil/savak-yonetim.css` ile uygulamanın ekran görüntüleri arasında yapıldı; levhalar çizdirilip yan yana konmadı.

- Bölümler arası 34 px, boşluk ölçeğinde olmadığı için 32 yazıldı (DESIGN §5).
- Kullanıcı tablosunun %60'lık ilk sütunu ve olay kaydının 170 px'lik zaman sütunu levhada 928 px'ten, uygulamada 1200'den başlar (Savak stilinde yalnız 768 ve 1200 eşikleri vardır, `tests/savak-layer.test.ts`). 928–1199'da %56 ve 142 px görünür.
- Şifre yenileme ve yeniden açmadaki tek alan 380 px'tir (`--sv-form-w`); levhada 410.
- Teyit cümlesinin 760 px'lik en çok eni yoktur.
- "Göster" düğmesinin en az eni yoktur (levhada 78 px); "Gizle"ye dönünce alanın eni birkaç piksel değişir.
- Satırı klavyede ilk hücredeki düğme açar; levhada satırın kendisi odak alır. Bu düğme kısa adda da 40 px enindedir.
- Telefon genişliğinde şerit iki satıra sarar (telefon düzeni Dilim 41).

## Ana JS parçasının boyutu (L185)

- **Sonra** (P6, `npm run check` içindeki `vite build`): `index-*.js` **573,59 kB** (gzip 172,94 kB).
- **Önce** (`bde9da4`): **ölçülmedi.** Yazan oturum eski commit'i derleyemiyor. Bu commit'te temiz `vite build` koşulup değer buraya ve PR'a yazılmalıdır. L185 o zamana kadar eksiktir.

## Gerçek uygulamada denenecekler (yapılmadı)

- 768–1199 px dokunmatik tablette 40 px hedefler.
- Safari ve Firefox'ta satır içi formlar ve sekme kapatma uyarısı.
- Ekran okuyucuda açık satır, teyit ve sonuç cümlesi.
- Telefon maddesi yoktur (telefon düzeni kapsam dışı).

## Geçici seçimler

Koşunun soru listesindedir; plan önerilerle yazıldı. Eleştirmenin cevapları buraya "geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı" diye eklenir.

## Geçici seçimler

Eleştirmenin önerisidir; ürün sahibi henüz onaylamadı. Dayanak: ürün sahibinin 2027-01-01 kaydı (cevap gelmezse eleştirmenin önerisiyle ilerlenir).

- Tasarım dosyalarının bozulmadan geldiği nasıl kesinleşsin? → İlk iş olarak dosyaların özeti hesaplanır; tek dosya bile tutmazsa iş durur. (Dosya adları, sayıları ve tasarım sürümü tutuyor; ama içeriğin aynı olduğunu yalnız özet gösterir ve onu ben de hesaplayamadım.)
- Güncellemeden önce açık kalmış eski bir sekmeden departman kaydedilirse ne olsun? → Reddedilir, hiçbir şey değişmez; sayfa yenilenince çalışır. (Karşılaştırmasız kabul edilirse bir Finans kullanıcısı ötekinin değişikliğini yine fark etmeden ezebilir.)
- "Yazılanlar silinsin mi?" sorusu dört sayfada istenmişti; Masa, Belge ve Bütçe'nin yeni hâli henüz yok. Bu madde nasıl kapansın? → Bu dilim yalnız Yönetim'i kanıtlar; madde Dilim 38'de, dört sayfanın da testiyle kapanır. Karar kaydı "Proposed" kalır ve yol haritası yaması P5'te ayrıca incelenir. (Yönetim öteki sayfalara bağlı değil; hiçbir şart silinmiyor, yalnız kapanacağı yer değişiyor.)
- Formda yazı varken aynı sayfada başka satıra ya da "Yeni …" düğmesine basılırsa sorulsun mu? → Aynı ortadaki pencere sorar; Vazgeç ve Esc sormadan kapatır. (Onaylı 26. kural başka satıra geçmeyi de sayıyor ve yazılan değer yanlış bir tıklamayla kaybolmuyor.)
- Formda yazı varken tarayıcının geri tuşuna basılırsa sorulsun mu? → Bu dilimde sorulmaz; ayrı iş olarak kaydedilir ve sapma listesine "geri tuşu yazılanı sormadan siler" diye yazılır. (Onaylı kural geri tuşunu saymıyor ve bu iş bütün sayfaları etkiliyor; ama eksik olduğu açıkça görünmeli.)
- Dil değiştirilince satırdaki sonuç cümlesi ve alan hatası ne olsun? → Yerinde kalır ve yeni dile döner; sapma listesine yazılır. (Giriş sayfası da böyle çalışıyor ve kullanıcı işinin sonucunu kaybetmiyor.)
- Sunucu beklenmeyen bir hata verirse ekran ne desin? → "Sunucudan yanıt gelmedi; … olabilir." ve "Yönetimi yenile". Yalnız bağlantı kopmasında, sunucu hatasında ve tanınmayan yanıtta çıkar; sunucunun açıkça reddettiği istekte kendi hata cümlesi yazar. (Bu hâllerde işin yapılıp yapılmadığı bilinemez; yeniden basmak yerine önce gerçek duruma bakmak güvenlidir.)
- Olay kaydının başlığındaki sayı, süzgeç seçiliyken neyi saysın? → Levhadaki gibi bütün olayları. (Süzülen olayların sayısı sayfa satırında yazıyor; başlık kaydın tamamını gösterir.)
- Yeni üst şeritte klavye yardımını açan "?" düğmesi kalksın mı? → Kalkar; ? tuşu ve arama penceresindeki satır kalır. (Onaylı levhada bu düğme yok ve yardıma iki yoldan daha ulaşılıyor.)
- Yönetim telefon genişliğinde bu dilimde nasıl görünsün? → Aynı düzen dar ekrana sarar, sayfa yana kaymaz; cümle Dilim 41'de gelir. (Telefon düzeni Dilim 41'in işi; o güne kadar sayfa telefonda da kullanılabilir kalır.)
- Kullanıcı kendi kaydından hemen sonra aynı departmanı yeniden düzenlerse form hangi bilgiyle açılsın? → Sunucunun az önce döndürdüğü yeni bilgiyle; geciken listeyle testi yazılır. (Yoksa kişi kendi değişikliği yüzünden "departman bu arada değişmiş" uyarısı görür.)
- Olay kaydının 97 ve 98 numaralı iki eski kusurunun metni depoda yok. Okunamazsa ne olsun? → Kalan iş yapılır, bu iki kusur kapandı sayılmaz ve birleştirmeden önce bana dönülür. (Ne olduğu okunmamış bir kusura "düzeldi" denemez.)
- Formda yazı varken arama penceresinden (Ctrl K) başka yere gidilirse soru nerede çıksın? → Şimdilik ortadaki ayrılma penceresinde; arama penceresinin içindeki hâli Dilim 38'de gelir. (Yazılan değer bugünden korunur; arama penceresinin yenilenmesi zaten Dilim 38'in işi.)
