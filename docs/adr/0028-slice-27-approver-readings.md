# ADR 0028 — Dilim 27: Onaycı Sayfasının Kararları ve Arayüz Dilimlerinin Kaynak Klasörü

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0030 §6)
- Tarih: 2026-12-26

## Bağlam

Dilim 27 keşfi (`docs/discovery/slice-27.md`) onaycının sekiz levhasını `docs/DESIGN.md` ve `docs/ROADMAP.md` ile
karşılaştırdı. Levhanın belgeden ayrıldığı, sustuğu ya da kabul ölçütünün iki türlü okunduğu yerler ürün sahibine
soruldu (ADR-0022 §1: tahminle çözülmez). Cevaplar burada toplanır; `docs/DESIGN.md` aynı PR'da düzeltilir.

ADR-0001..0027 burada açıkça değiştirilenler dışında geçerlidir. Değişenler:

- `docs/DESIGN.md` §3'teki "ölçeğe eklenmez" kuralı: tek istisna alır (§1).
- ADR-0022 §3'teki geçiş tablosu, "Onaycı, telefon" satırı (§2).
- ADR-0027 §4'teki 15 kod dosyası sınırı: yalnız Dilim 27 için (§9).
- ADR-0027 §5'teki "`gate-runner` dosya değiştirmez" sınırı (§11).
- `docs/ROADMAP.md`: Dilim 27'nin "Kapsam dışı" satırı, AC27.1, AC27.9 ve 13 dilimin girdi ön koşulu (§2, §3, §8,
  §10; yamayı ürün sahibi uygular).

## Karar

1. **Onaycının büyük tutarı 34 px'tir.** Token'ı `--fs-amount`'tur ve yalnız burada kullanılır. Firma adı (levhada
   24 px) ile makbuz başlığı (levhada 26 px) 22 px kalır.
2. **767 px ve altında da yeni sayfa açılır.** Onaycının tek sayfası vardır; eski görünüş telefon için saklanmaz.
   Dilim 27'de telefonda sade tek sütundur: kararlar çalışır, sayfa yatay kaymaz. Telefon levhasına Dilim 28'de uyar.
3. **Süre dolunca 768–1199 px'te açık fatura kapanır ve altındaki satırlar yukarı çıkar.** Bu genişlikte fatura
   kararın altındadır; yerini boş tutmak yarım sayfalık bir boşluk bırakır. "Yerinden oynamaz" kuralı fatura
   kapalıyken her genişlikte, 1200 px ve üstünde açıkken de geçerlidir. 1200 px ve üstünde bunun için kapanan
   faturanın sütunu, solundaki çizgiyle birlikte boş kalır; "Kapat"a elle basılınca sütun levhadaki gibi kalkar.
4. **Onaycı sayfasında levhanın sözü geçer:** "e-Fatura · ticari · satış", "KDV dahil toplam". Eski ekranların sözü
   kendi dilimlerine kadar değişmez.
5. **Görsel, PDF gibi açılır:** 1200 px ve üstünde açık, altında kapalı. e-Fatura her genişlikte kapalı gelir.
   Görselin yakınlaştırması yedi sabit basamaktır (%100, 125, 150, 200, 250, 300, 400); satır içi stil yazmadan sabit
   sınıflarla verilir (ADR-0022 §8). Levhada her basamak bir öncekinin 1,25 katıdır. %100, görselin penceresinin iç
   eni ile 640 px'in küçüğüdür; levhada sayfanın tamamıdır. 1200 px ve üstünde pencere 210 / 297 oranındadır ve her
   basamakta aynı boydadır; kısa görsel üstte durur, altı `--sv-surface-2` zemindir. Pencere kendi içinde kayar,
   sayfa yana kaymaz.
6. **Teyitte hata cümlesinin yeri baştan ayrılır.** Teyit açılınca altındaki satırlar aşağı inebilir. En uzun cümle
   sığar, düğmeler oynamaz (`docs/DESIGN.md` §8.4). Levhada yer ayrılmamıştır.
7. **Teyit adımındaki "Vazgeç" 768 px ve üstünde 44 px'tir.** "Link bulunamadı" (eksik ya da bozuk adres) "Link
   geçersiz"den ayrı bir sayfadır.
8. **İngilizcede yıl her zaman yazılır** (`2026-12-17 21:53`); Türkçede bu yılın anı kısadır (`17.12 21:53`), başka
   yılınki yılıyladır. Fatura tarihi iki dilde de yılıyladır. "Bu yıl" Europe/Istanbul'a göredir. Kural yalnız
   Savak'a geçmiş ekranlardadır.
9. **Dilim 27'nin kod dosyası sınırı bir kerelik 28'dir.** Dilim iki e-postayı, bir sayfayı ve ortak kuralları
   birlikte taşır. 28 aşılırsa durulur ve sorulur. Öteki dilimlerde sınır 15 kalır.
10. **Levhası olan her dilimin kaynak klasörü girdi ön koşuludur.** Klasör depo dışındadır
    (`~/spendgate-kaynak/savak-<n>-<tarih>/`); notları, dilimin satırlarını, levhaları ve stil dosyalarını taşır.
    `SHA256SUMS` tutmuyorsa ya da tuvalin sürümü `docs/DESIGN.md`'dekiyle aynı değilse ön koşul `ENGEL`'dir. 28–33 ve
    35–41 için geçerlidir; 34 ve 42'nin levhası yoktur. Klasörü biten dilimin eleştirmeni hazırlar
    (`docs/ELESTIRMEN.md` §7).
11. **`gate-runner` yalnız `var/` altına çıktı dosyası yazabilir.** Kapıyı boruya bağlamadan koşar, PASS'ı yalnız
    çıkış kodu 0 ise yazar ve kodu yanıtta gösterir (#188). Bunun dışında dosya oluşturmaz, değiştirmez, silmez.
12. **"Rolünüz: asıl onaycı." karar sayfasındadır, düğmelerin altında.** Makbuzda yazmaz; rolü damga söyler. Satırın
    yeri baştan iki satırdır: süre dolunca yerine geçen cümle iki satırdır ve gövde oynamaz (AC27.9).
13. **Satır iskontosu kalemin alt satırında yazar** ("iskonto 100,00"), yoksa hiçbir şey çizilmez. Levhalarda satır
    iskontolu kalem yoktur; miktar × birim fiyat, iskonto yazmazsa satırın netini tutmaz.
14. **Karar isteğine yanıt gelmediyse süre dolsa da teyit açık kalır** (AC27.7'nin cümlesiyle), çünkü karar
    kaydedilmiş olabilir. Aynı düğme yeniden dener, sonucu sunucu söyler. Hangisinin önce geldiği fark etmez. Vazgeç'e
    basılınca ya da başka bir hata gelince süre kuralı işler. Süre dolunca kapanan her şey (düğmeler, "Faturayı
    göster", açık fatura) aynı değere bağlıdır; bu istisnada fatura da açık kalır. Süre dolunca kalkan ya da kapanan
    şey (teyit, Onayla, Reddet, "Faturayı göster", açık fatura ve içindeki düğmeler) odağı taşıyorsa odak süre
    cümlesine gider ve sayfa kaymaz. Odak başka yerdeyse yerinde kalır; hiçbir yerde değilse cümle onu almaz.

## Reddedilen alternatifler

- **Telefonda eski sayfayı 28'e kadar tutmak:** aynı karar iki ayrı sayfada yaşar, süre ve teyit düzeltmeleri iki kez
  yazılır.
- **34 px yerine 22 px:** kararın en önemli bilgisi firma adıyla aynı boyda kalır.
- **768–1199'da kapanan faturanın yerini boş tutmak:** kalemler ekranın dışında kalır.
- **Dilim 27'yi ikiye bölmek:** makbuz ve link sayfaları kararla aynı dosyadadır; arada yarısı eski bir onaycı akışı
  yayına hazır görünürdü.
- **Çıktıyı `tail` ile kısaltıp `pipefail` açmak:** çıkış kodu doğru olur, ama kesilen satırlar kaybolur. Yamada çıktı
  dosyaya yazılır.

## Sonuçlar

- Levhadan bilinen sapmalar §1 (24 ve 26 px'in 22'ye yazılması), §2, §3, §5 (basamaklar), §6, §12 (iki satırlık yer) ve
  §13'tür; canlı kontrolün sapma listesinde yer alırlar.
- `docs/PRODUCT.md` EF8 (AC16.4'ün yeni metni) ve X16 bu dilimde değişir; Q2 ile F3 sayfanın iki commit'inde, levhanın
  sözüyle yazılır (§4): kaynağın sözü kararın commit'inde, bölme kısmı bölmenin commit'inde.
- `gate-runner` yaması `/slice-finish`'ten önce uygulanır. Ajan tanımı yeni oturumda yüklendiği için `/slice-finish`
  yeni oturumda koşar.
