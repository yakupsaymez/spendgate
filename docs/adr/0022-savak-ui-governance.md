# ADR 0022 — Savak Arayüz Yönetişimi

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0028 §2)
- Tarih: 2026-12-24
- Kabul: 2026-12-24, ürün sahibi (hazırlık PR'ı planı; eleştirmen notları dahil)

## Bağlam

Ürünün arayüzü Dilim 7'den beri Eşik v4 tasarım diliyle kilitlidir (ADR-0004 §3). Savak yeni tasarım
dilidir; onaylı levhaları depo dışındaki "Entegrasyona hazır" tuvalindedir. Dilim 25–42 onu ekran ekran
koda geçirir. Bu sürede depoda iki tasarım yan yana yaşar. Hangi ekranda hangi kuralın geçerli olduğu,
nelerin değiştiği ve nelerin değişmediği ilk kod satırından önce yazılmalıdır.

ADR-0001..0021 burada açıkça değiştirilen dışında geçerlidir. Kısmen değişen: ADR-0004 §3 (§1 ile).

## Karar

1. **Tasarım dili Savak'tır.** Arayüz tasarımının depodaki kaynağı `docs/DESIGN.md`'dir; ayrıntı ve örnek
   "Entegrasyona hazır" tuvalindeki levhalardır. Kaynak sırası değişmez: şema ve sözleşmeler, ADR'ler,
   `docs/PRODUCT.md`, sonra `docs/DESIGN.md`. Tasarım bir ürün kuralını sessizce değiştirmez; değiştirecekse
   ADR gerekir. Belge ile levha çelişirse tahminle çözülmez, sorulur.
   - Tasarım kapandı: "Entegrasyona hazır" `1798131838-10bd` sürümünde donduruldu. Kaynak yalnız bu tuval ve
     notlarıdır; "Son hâller" arşivdir, "Çalışma" boştur.
   - Tuvalin sürümü bununla aynı değilse ve ek not gelmemişse uygulanmaz, sorulur.
2. **Geçiş ekran ekran yapılır; eski ekran değişmez.** Savak stilleri ayrı dosyalarda ve ayrı stil
   katmanındadır. Katman sırası `reset, base, primitives, screens, savak` olur. Savak bileşenleri ayrı adla
   gelir; eski bileşen yerinde değiştirilmez. `src/client/screens/screens.css` Dilim 42'ye kadar donuktur
   (`0 diff`), 42'de silinir.
3. **Geçiş tablosu bağlayıcıdır.** Bir ekran kendi dilimi birleşince Savak'a geçer; o ana kadar o ekranda
   Eşik kuralı geçerlidir.

   | Ekran | Dilim |
   |---|---|
   | Giriş, yeni üst şerit | 25 |
   | Onaycı, masaüstü | 27 |
   | Onaycı, telefon; yeni sekmedeki fatura hata sayfası | 28 |
   | Masa: liste | 29 |
   | Masa: satırdaki işler | 30 |
   | Yükleme | 31 |
   | Belge: sayfa | 32 |
   | Belge: düzeltme | 33 |
   | Bütçe: grafik ve defter | 35 |
   | Bütçe: bütçe, dönem kapatma, ters kayıt | 36 |
   | Yönetim | 37 |
   | Klavye yardımı ve palet | 38 |
   | Telefon: Masa ve yükleme | 39 |
   | Telefon: Belge ve fatura | 40 |
   | Telefon: Bütçe, arama, hesap menüsü | 41 |
   | Eşik'in silinmesi | 42 |

   Yeni üst şerit geçiş boyunca yalnız Savak'a geçmiş sayfalarda görünür; geçmemiş sayfa eski üst çubuğunu
   korur (adı 25'te değişir, ADR-0023 §2).
4. **Eşik'ten değişen kurallar.** Savak'a geçen ekranda:
   - Tek sinyal rengi yerine dört anlam rengi vardır: geçen, duran, elle düzeltilen, henüz olmamış.
   - Ortada teyit penceresi yerine yerinde teyit vardır. İstisnalar: telefonda onaycının kararı alttan açılan
     penceredir; Bütçe, Yönetim ve palette ayrılma sorusu ortadaki penceredir.
   - Kalıcı iki bölme yerine açılan satır ve ayrı Belge sayfası vardır.
   - Süzgeç sekmeleri yerine gruplar vardır; `1`–`5` kısayolları kalkar.
   - 1280, 900 ve 700 px eşikleri yerine 768 ve 1200 px gelir (§6).
   - Kısa yazılan tutarın tamı, üzerine gelince ya da basınca görünür. Eşik üzerine gelince içerik
     göstermeyi yasaklıyordu.
5. **Kilit değişmez.** Ham renk ve ham boşluk yalnız `src/client/tokens.css` ile `src/client/ui/`
   içindedir; satır içi stil yoktur; `scripts/boundaries/design-lock.mjs` aynen koşar. Yazı dosyaları depodadır,
   CDN yoktur. En kalın yazı 600'dür ve `font-synthesis: none` geçerlidir. `prefers-reduced-motion` uygulanır.
   Teyitte ilk odak Vazgeç'tedir.
6. **Sayfa düzenini yalnız iki eşik değiştirir.** 767 px'e kadar telefon, 768–1199 px tek sütun, 1200 px ve
   üstü iki sütun.
   - 900, 927,98 ve 1429,98 px tablo ve satır sığdırır; 560, 374 ve 359,98 px telefonda düğme ve sütun
     ayarıdır. Bunlar düzen eşiği değil, içerik sığdırma ayarıdır.
7. **Dokunma alt sınırları.** 768–1199 px'te dokunulan her şey en az 40 px, telefonda en az 44 px'tir;
   dokunma alanları birbirine binmez. Telefonda giriş alanı 48 px, yazısı 16 px'tir. Düğme boyları
   `docs/DESIGN.md`'dedir ve ortak bileşende tek yerden gelir.
8. **Veriye bağlı genişlik satır içi stil istemez.** Oranlı çubuklar ve görsel yakınlaştırma, adları önceden
   yazılı yüzde sınıflarıyla çizilir. JSX'te `style` niteliği yasağı gevşemez.
9. **Tuvalden koda taşınmayanlar.** Tuval stilleri kopyalanmaz, token'larla yeniden yazılır. Deneme
   takımları (`.sim-deutan`, `.sim-protan`, `.sim-gri`) hiç taşınmaz.
10. **Eşik metni arşivde kalır.** `docs/archive/DESIGN-esik-v4.md`, `main`'deki son Eşik metninin bayt
    düzeyinde kopyasıdır; bölüm numaraları korunur. Koddaki "DESIGN §" atıfları, o ekran Savak'a geçene kadar bu
    dosyayı gösterir. Atıf, ekranı geçiren dilimde yenilenir.
11. **Arayüz planı ve kanıtı.** Planda ASCII taslak kalır ve yanında levhaların adları yazılır; taslak levhanın
    yerini tutmaz. Her levha canlı kontrolde ekran görüntüsüyle yan yana karşılaştırılır ve sapma listesi
    verilir. Tuvalde sonradan görülen fark, numaralı bir ek not gelmeden koda geçmez.

## Reddedilen alternatifler

- **`screens.css`'i yerinde değiştirmek:** bütün ekranlar aynı anda değişir; ekran ekran geri dönülemez.
- **Tuval stillerini kopyalamak:** ham renk ve boşluk getirir, `design-lock` düşer.
- **Geçişte üst şeridi her sayfada yenilemek:** yeni şerit eski sayfanın üstünde iki tasarımı aynı ekranda
  karıştırır.
- **Bileşenleri yerinde yenilemek:** paylaşılan bileşen değişince henüz geçmemiş ekranlar da değişir.

## Sonuçlar

- 25'ten 42'ye kadar iki renk takımı, iki font takımı ve iki bileşen takımı birlikte durur; paket büyür. Boyut
  her PR'da ölçülür, karar 42'dedir.
- `screens.css`'in donukluğu ve "levha ile karşılaştırma" yalnız metindir; bakmak incelemenin işidir.
- `docs/DESIGN.md`'nin geçiş tablosu 42'de kalkar.
