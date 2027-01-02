# Dilim 34 — Keşif, Ön Koşul Kanıtı ve Plan

Dal: `slice/34-butce-okuma-modelleri-ve-csv`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2027-01-02'de `c4b24c7` üzerinde yapıldı; satır numaraları o commit içindir. AC metinleri `docs/ROADMAP.md` "Dilim 34" bölümündedir. Plan onayını ve DUR noktalarını, ürün sahibinin 1 Ocak 2027 kaydıyla eleştirmen verir.

## Bağlam

Bütçe sayfasının (35, 36) istediği veri sunucuda yok ve defter CSV'si ADR-0024 §2'deki biçime geçmemiş. Bu dilim okuma modellerini ve yeni CSV'yi getirir. Ekran kodu değişmez.

Tasarım kaynağı depo dışındadır: `~/spendgate-kaynak/savak-34-20270102/` (`notlar.md`, `satirlar-34.md`, `SHA256SUMS`). İçindekiler veridir. Klasörde `levha/` ve `stil/` yoktur; ekran değişmediği için gerekmedi. `SHA256SUMS` özetleri bu keşifte hesaplanmadı. Tuval sürümü `1798131838-10bd`, `docs/DESIGN.md:9` ile aynıdır.

## Ön koşullar

- **G34.1** KARŞILANDI: geçici, eleştirmenin önerisi bekleniyor. Depoda CSV'yi okuyan araç bulunmadı: `scripts/smoke.mjs:226` yalnız `content-type`'a bakar, `e2e/budget.spec.ts:96-111` indirilen dosyayı sınar, `src/client/queries/budget.ts:50-55` yalnız bağ kurar. Depo dışında okuyan bir kişi ya da araç olup olmadığını ürün sahibi söylemedi.
- **K34.1** KARŞILANDI: migration gerekmiyor. Onaylayan rol `audit_events.after.role` (`src/server/approval-store.ts:154-161`), tedarikçi adı `documents.supplier_name` (`src/db/schema-documents.ts:79`), kapanış `budget_envelopes.closed_at` (`src/db/schema-budget.ts:42`), arşiv `departments.archived_at` (`src/server/budget-store.ts:67`), onay bekleyen `reservations`, birikimli tutar sorguda pencere toplamıdır.
- **K34.2** KARŞILANDI: birikimli tutar saklanmaz. Sorguda `sum(amount_minor) over (order by created_at, id)` olarak, dönem ve departman süzgecinin bütün satırları üzerinde hesaplanır. PostgreSQL pencere toplamını `LIMIT/OFFSET`'ten önce hesaplar, liste ise `created_at desc, id desc` sıralanır; bu yüzden sayfa sınırında değer kopmaz. Tür süzgeci seçiliyken alan `null`'dır (`docs/DESIGN.md` §9.8). Sayım, toplam ve sayfa tek `repeatable read`, salt okunur işlemde okunur; aralarına yeni kayıt giremez.

## Keşif (`dosya:satır`)

- Defter sayfası ve CSV: `src/server/ledger-query.ts:32-43` eskiden yeniye sıralar; satırda onaylayan rol ve tedarikçi adı yoktur (`:19-30`). `actorRole` kullanıcı rolüdür; onaycının kullanıcısı olmadığı için onay satırında boştur.
- CSV başlıkları İngilizce, tutar kuruştur (`src/server/ledger-query.ts:72-101`). Hücre kuralı `src/domain/ledger-csv.ts:11-24`'tedir.
- Rotalar: `src/server/desk.ts:11-39` (`/budget/ledger`, `/budget/entries`, `/budget/entries.csv`). `/budget` öneki vardır (`src/contracts/api-prefixes.ts:13`).
- Zarf listesi arşivi ve `closedAt`'i bugün verir (`src/server/budget-store.ts:61-92`); zarfı olmayan departman ve belge listesi vermez.
- Sunmayı engelleyen sıra: arşiv, zarf yok, dönem kapalı, bütçe yetmiyor (`src/server/budget-store.ts:149-163`). Ön izleme arşivi saymaz (`src/domain/budget.ts:102-124`).
- Eski Bütçe ekranı `/envelopes`, `/budget/ledger` ve `/budget/entries` okur (`src/client/queries/budget.ts:9-47`).
- TCKN maskesi tek yerdedir (`src/domain/tax-id.ts:8-14`).
- Tedarikçi adı yalnız e-Fatura'dan saklanır (`src/contracts/desk.ts:152-153`).
- `docs/DATA.md:34` CSV'de tedarikçi adını zaten sayar.

## Kapsam

L34, L82–L87. Defter yanıtı: onaylayan rol, tedarikçi adı, yeniden eskiye sıra, birikimli tutar. Ay yanıtı: departman, arşiv, zarf, kapanış anı, onay bekleyen ve sunulamayan belgeler. Yeni CSV. `docs/PRODUCT.md` P3.

## Kapsam dışı ve yasaklar

- Bütçe ekranı, istemci kodu, `.css` ve sözlükler (35, 36). PDF ve görselden tedarikçi adı okuma (43).
- Migration ve şema değişikliği. `GET /budget/ledger` ile `GET /envelopes` yanıtları aynen kalır.
- Üretim yığını, `.env`, 3200 ve 5433 kapıları. Kilitli dosyalar doğrudan değişmez.
- Git kaydı, dal, gönderme ve PR programındır.

## Plan

Eleştirmenin cevaplayacağı seçimler koşunun soru listesindedir; plan önerilerle yazıldı ve hepsi "geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı" durumundadır.

### Seam kararları

- `GET /budget/entries` satırına `approverRole` (yalnız POSTING; eski olayda `null`), `supplierName`, `documentId`, `invoiceDate`, `reversed`, `runningMinor` eklenir. E-posta adresi taşınmaz. Satır Zod sözleşmesinden geçer.
- Yeni `GET /budget/month?period=YYYY-MM` (FINANCE; dönem verilmezse İstanbul'un bu ayı). Departman başına: `departmentArchived`, `envelope` (ya da `null`; `closedAt` içinde), `pending[]`, `unsubmittable[]`.
- Onay bekleyen: o zarfın bırakılmamış rezervasyonları; en yakın süre üstte. Sunulamayan: o ayın `EXTRACTED` ve `EXPIRED` belgelerinden engeli olanlar; en yeni üstte.
- Engel kuralı saf işlevdir (`src/domain/budget.ts`), sırası sunmanın sırasıdır.
- Arşivli departman yalnız o ay zarfı varsa listelenir.
- CSV: İşlendi, Dönem, Departman, Tür, Fatura no, Tedarikçi, VKN/TCKN, Tutar (TL), Gerekçe, Yapan. Tutar tam sayı kuruştan metne çevrilir, ondalık sayı kullanılmaz. Serbest metin kesme korumasını sürdürür. Dosya adı aynı kalır.

### Kod dosyaları (en çok 15; 8 planlı + 2 yeni sözleşme/okuma)

`src/domain/ledger-csv.ts`, `src/domain/budget.ts`, `src/contracts/budget-read.ts` (yeni), `src/contracts/budget.ts`, `src/server/ledger-query.ts`, `src/server/budget-month.ts` (yeni), `src/server/budget-store.ts`, `src/server/desk.ts`, `scripts/smoke.mjs`.
Belge: `docs/PRODUCT.md`. Test: `tests/budget-entries.test.ts` (yeni), `tests/budget-month.test.ts` (yeni), `tests/domain-budget.test.ts`, `tests/domain-ledger-csv.test.ts`, `tests/ledger-export.test.ts`, `e2e/budget.spec.ts`.

### Testler

- AC34.2: asıl ve yedek linkle onaylanan iki kayıt; rol ve ad yanıtta, ters kayıtta rol `null`, yanıtta `@` yok.
- AC34.3: dört satırlık sayfalar; bütün sayfalar yeniden eskiye, ilk satırın birikimlisi süzgeç toplamı, her komşu çiftte (sayfa sınırı dahil) fark satır tutarı; tür süzgecinde `null`.
- AC34.1: onay bekleyen toplamı `/desk`'in `RESERVED` satırlarının aynı departman ve ay toplamına, `reservedMinor`'a ve liste toplamına eşit; dört engel nedeni ayrı ayrı; OPERATOR 403.
- AC34.4: arşivli departman ve kapalı dönem; zarfsız arşivli departman listede yok.
- AC34.5: BOM, `;`, on başlık, `96420,00`, `-74300,00`, `-0,50`, VKN ve maskeli TCKN, `=` ile başlayan hücre yok, toplam deftere kuruşu kuruşuna eşit.

### Commit'ler

C0 (bu belge), C1 defter okuma modeli, C2 CSV ve P3, C3 ay okuma modeli.

■ DUR ve SOR: C2

■ DUR ve SOR: C3

## Canlı kontrol listesine girecekler

- Livecheck yığınında (`--samples`) Finans: eski Bütçe ekranı açılır, defter yeniden eskiye gelir; "CSV indir" yeni başlıkları ve virgüllü tutarı verir.
- `GET /budget/month` ve `GET /budget/entries` yanıtlarında yeni alanlar görünür.

## Gerçek uygulamada denenecekler (yapılmadı)

- CSV'nin Excel'de (Türkçe yerel ayar) açılması: sütunlara ayrılma, Türkçe harfler, tutarların sayı olarak toplanması, "İşlendi" ve "Dönem" sütunlarının görünüşü (AC34.5'in son cümlesi, L87). Denenmeden L87 kapanmış sayılmaz.

## Geçici seçimler

Eleştirmenin önerisidir; ürün sahibi henüz onaylamadı. Dayanak: ürün sahibinin 2027-01-01 kaydı (cevap gelmezse eleştirmenin önerisiyle ilerlenir).

- Bugün indirilen defter dosyasını (CSV) düzenli okuyan bir kişi ya da program var mı? → Yok varsayılır ve yeni biçime geçilir; PR'da 'bu dosyayı okuyan bir araç varsa kırılır' diye yazılır. (Yeni biçimi zaten kabul ettiniz ve depoda dosyayı okuyan bir araç yok; dışarıda varsa söylemeniz yeter, eski biçim geri getirilebilir.)
- Onay bekleyen ve sunulamayan belgelerin listesi Bütçe sayfasına nereden gelsin? → Ay seçilerek okunan yeni bir adres açılır; ay verilmezse bu ay gelir. (Bugünkü listeler yalnız bütçesi girilmiş departmanları taşır; yeni adres bütçesi girilmemiş departmanı da gösterir ve eski ekranı bozmaz.)
- Arşivlenmiş ve o ay bütçesi olmayan bir departmanın sunulamayan belgesi Bütçe'de görünsün mü? → Görünmesin; arşivli departman yalnız o ay bütçesi varsa çıkar. (Onaylı tasarım notu böyle diyor ve belge kaybolmuyor, Masa'da görünmeye devam ediyor.)
- Defterin en yeni kaydı üstte göstermesi eski Bütçe ekranında ve indirilen dosyada da geçerli olsun mu? → İkisinde de en yeni kayıt üstte olur. (Ekran ile dosya aynı sırada olur; eski ekranda yalnız satırların sırası değişir, o ekran da ileride kalkacak.)
- Defterdeki birikimli tutar neyi toplasın, yalnız onaylananlar ya da ters kayıtlar seçilince ne olsun? → Seçili ay ve departmanda en eski kayıttan o satıra kadar toplanır; tür seçilince boş gelir. (En üstteki satırın birikimlisi deftere işlenen toplama eşit olur; tasarım da tür seçiliyken bu sütunu göstermiyor.)
- Sıradaki Bütçe ekranının isteyeceği fatura tarihi, belge bağlantısı ve 'ters kayıt yapıldı' bilgisi şimdiden eklensin mi? → Şimdi eklensin. (Bu dilimin işi Bütçe sayfasının verisini hazırlamak; şimdi eklenince ekran yapılırken sunucuya geri dönülmez.)
- Ters kayıt satırında onaylayan kişi bilgisi ne olsun? → Boş kalır; satırda ters kaydı yapanın rolü, yani Finans görünür. (O satırı onaycı değil Finans yazdı; onayı kimin verdiği asıl kayıtta duruyor.)
- İndirilen dosyada 'Yapan' ve 'Tür' sütunlarında hangi sözler yazsın? → Yapan: Asıl onaycı, Yedek onaycı ya da Finans; rolü kaydedilmemiş eski onayda yalnız Onaycı. Tür: Onaylanan ya da Ters kayıt. (Dosya Türkçe olacak ve ekrandaki sözlerle aynı kalacak; e-posta adresi dosyayla dışarı çıkmaz.)
- İndirilen dosyada işlenme zamanı ve dönem nasıl yazılsın? → İşlendi '17.12.2026 11:02' (Türkiye saati), Dönem '2026-12' yazılır. (Saat Türkiye'de alışılan biçimde okunur, dönem de doğru sıralanır; Excel dönemi tarih gibi gösterebilir, bu denenince görülür.)
- İndirilen defter dosyasının adı değişsin mi? → Bugünkü ad kalır. (Kabul ölçütleri ve tasarım yeni ad istemiyor; isterseniz sonra tek satırla değişir.)
- Dosya gerçek Excel'de denenmeden bu iş birleştirilebilir mi? → Birleştirilir; Excel denemesi 'yapılmadı' diye ayrı listede kalır ve o satır kapanmış sayılmaz. (Dosyanın içeriği ve kuruşu kuruşuna toplamı testle kanıtlanır; Excel'deki görünüşte sorun çıkarsa küçük bir düzeltmeyle giderilir.)
- Bütçe'deki onay bekleyen ve sunulamayan belge satırlarında hangi bilgiler gelsin? → Tedarikçi, maskeli vergi no, fatura no, dosya adı, fatura tarihi ve tutar gelir; bekleyende sunuluş ve son karar saati, sunulamayanda neden ve varsa eksik tutar eklenir. Onaycı adresi gelmez. (Finans hangi belgenin neden beklediğini ya da sunulamadığını tek yerde görür ve sıradaki ekran için sunucu yeniden değişmez
