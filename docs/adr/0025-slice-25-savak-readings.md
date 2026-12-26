# ADR 0025 — Dilim 25: Levha ile Belgenin Ayrıldığı Yerler ve Ölçek Kararları

- Durum: Accepted
- Tarih: 2026-12-24

## Bağlam

Dilim 25 keşfi (`docs/discovery/slice-25.md`, K25.4) donmuş tuvali (`1798131838-10bd`) `docs/DESIGN.md` ile
karşılaştırdı. İkisinin ayrıldığı ya da levhanın sustuğu yerler ürün sahibine tek tek soruldu (ADR-0022 §1:
belge ile levha çelişirse tahminle çözülmez). Cevaplar burada toplanır; `docs/DESIGN.md` aynı PR'da düzeltilir.

ADR-0001..0024 burada açıkça değiştirilen dışında geçerlidir. Değişen: `docs/ROADMAP.md`'deki AC25.2'nin glif
cümlesi (§1 ile; yamayı ürün sahibi uygular).

## Karar

1. **Oklar yazı değil çizimdir.** `←` ve `→` Barlow Semi Condensed ile Chivo Mono'nun kaynağında yoktur
   (`google/fonts`, `ba5b6e57`). Gereken yerde SVG çizilir; sistem yazı tipinden ödünç alınmaz. Alt küme testi
   Türkçe harfleri, `₺ − ≤ ≠` işaretlerini ve tablo rakamlarını ölçer.
2. **Üst şeridin zemini `#171B1D`'dir.** Bu, metin rengidir; düğmenin mürekkebi (`#2A2F32`) değildir. Şeritteki
   odak çizgisi açık renktir.
3. **Alanın köşesi 0'dır, hata kenarlığı 2 px'tir.** 2 px köşe düğmededir.
4. **Boşluk ölçeği büyümez.** 26, 30 ve 1,5 px eklenmez; 24, 28 ve 2 px'e yazılır. Yazı ölçeğine 14,5 px eklenir.
5. **Odak çizgisi düğmede 2 px dışarıdadır.** "Kenarlığın yerine geçer" kuralı yalnız alan içindir.
6. **Girişte `FORBIDDEN_ORIGIN` tek cümledir,** kiremit ve noktalı: "Bu istek engellendi; Savak'ı kendi
   adresinden açıp yeniden deneyin." Geçmemiş ekranların iki cümlelik metninde yalnız ad değişir.
7. **Girişin başlığı 22 px, üst boşluğu 72 px'tir.** Levhada 26 ve 80'dir; ikisi de ölçekte yoktur ve en
   yakınına yazılır.
8. **Eski üst çubuk düz "Savak" yazar.** İki parçalı adın arasındaki kırmızı çubuk kalkar; yazı tipi ve renk
   kalır. Bu biçim geçicidir, Dilim 42'ye kadar durur.
9. **Giriş alanları `username` ve `current-password` olarak kalır.** Levhadaki `off` uygulanmaz: şifre
   yöneticisi alanları tanımalıdır.

## Reddedilen alternatifler

- **Okları başka bir yazı tipinden almak:** iki yazı tipi aynı satırda karışır; hangisinin çizileceği makineye
  bağlı kalır.
- **26 ve 80 px'i ölçeğe eklemek:** tek sayfada geçen iki değer için ölçek büyür, sonraki sayfalar da kendi
  değerini ister.
- **Eski çubukta kırmızı çubuğu adın başına almak:** levhada karşılığı yoktur ve geçici bir logo üretir.

## Sonuçlar

- §7 ve §9 levhadan bilinen sapmalardır; canlı kontrolün sapma listesinde yer alırlar.
- §1, §3, §4 ve §5 sonraki sayfalar için de geçerlidir; `docs/DESIGN.md` §3 ve §5'te yazar.
