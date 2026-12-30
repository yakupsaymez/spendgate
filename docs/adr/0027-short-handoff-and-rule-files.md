# ADR 0027 — Kısa Devir Paketi ve Kural Dosyaları

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0028 §9, §11)
- Durum: Kısmen değiştirildi (ADR-0029 §2, §3, §6)
- Tarih: 2026-12-26

## Bağlam

Her oturum gereğinden çok metinle başlıyor (#183). Dilim 27'nin devir paketi 1.593 satır ve 209 KB; içindeki
metnin hemen hepsi depoda duran dosyaların kopyası. `CLAUDE.md` 21 KB ve komut ayrıntısı ile deney kayıtları
taşıyor. `/slice-start` `docs/adr/` klasörünün tamamını okutuyor. ROADMAP'in yarısı mühürlenmiş dilimler.

ADR-0001..0026 burada açıkça değiştirilenler dışında geçerlidir. Değişenler: ADR-0008 §2 (AC kimliklerinin
arandığı dosyalar) ve §9 (devir paketinin içeriği, `/advisor` noktaları); AC13B.5'teki plan sınırı; AC13B.11 ile
AC23B.4–AC23B.6'nın dilim paketine ilişkin kısmı.

## Karar

1. **Biten dilimler arşive gider, dilim tablosu tek yerdedir.** 13A–24 bölümleri bayt düzeyinde
   `docs/archive/ROADMAP-v3.md`'ye taşınır. ADR-0008 §2'nin v1/v2 arşivi için dediği bunun için de geçerlidir:
   atıf kaynağıdır, kural kaynağı değildir; `check-product-refs` AC kimliklerini üç dosyada arar. Arşive giden
   bir ölçütün ileri bir dilimde yürürlüğe girecek metni o dilimin bölümüne birebir kopyalanır ve hangi ölçütün
   yerine geçtiği yazılır; aynı AC kimliği iki yerde tanımlanmaz. Özet tablosu yalnız `docs/MILESTONES.md`'dedir.
2. **Dilim paketi kısadır, uzun paket bayrakla gelir.** `npm run handoff -- <n>` en çok 200 satırdır ve depoyu
   açabilen bir ajana yazılır: dosyanın metnini değil yolunu verir. İstisnası dilimin bölümü ile Savak
   dilimlerinin ortak bölümüdür. Bu iki bölümün andığı her ADR bütün `Durum:` satırlarıyla görünür, çünkü yalnız
   yolu verilen kısmen değişmiş bir ADR geçerli sanılır. Açık issue'ların yalnız sayısı ve bakılacak komut
   yazılır. En yeni devir notu tam metniyle en sondadır ve sınıra girmez; son commit'ten eskiyse başında uyarı
   vardır. `--full` bugünkü paketi verir (AC13B.11, AC23B.4–AC23B.6 onun için geçerlidir); numarasız çağrı
   değişmez.
3. **`CLAUDE.md` en çok 10.000 bayttır.** Kural ve onu zorlayan mekanizmanın adı (ya da "yalnız metin") orada
   kalır; komut ayrıntısı, deney kayıtları ve sınırların uzun metni `docs/PROCESS.md`'dedir. RUNBOOK'a taşınmaz,
   çünkü oradaki her komut tatbikat haritası ister (ADR-0021 §3). `/advisor` kuralı kalkar: bağlı olduğu dört
   dilim bitmiştir. Ajanın durduğu noktalar beştir: plan onayı, planın `■ DUR ve SOR` durakları, `ENGEL` olan ön
   koşul, canlı kontrol onayı, kilitli dosyanın yaması.
4. **Plan sınırı 15 kod dosyası ve 75 dolu satırdır.** Kod dosyası, test (`tests/`, `e2e/`) ve belge (`*.md`)
   dışındaki her dosyadır. Ön koşul satırları iki sınıra da girmez. `/slice-start` ADR'lerin başlık ve `Durum:`
   satırlarını okur, sonra yalnız ilgili olanları açar: dilimin ve ortak bölümün andıkları, dilimin dokunduğu
   `docs/PRODUCT.md` maddelerinin andıkları, bunları değiştirenler ve başlığı dilime değenler.
5. **Ajanlar.** `adversarial-reviewer` `claude-opus-5-6`, `xray-explorer` `claude-sonnet-5-6` ile çalışır.
   `gate-runner` `CLAUDE.md`'yi okumaz (`omitClaudeMd`, Claude Code 2.1.271 ve sonrası); ona gereken sınırlar
   kendi metnindedir: dosya değiştirmez, docker çalıştırmaz, 3200 portuna istek atmaz, iki kapıyı birlikte koşmaz.
6. **Eleştirmenin usulü `docs/ELESTIRMEN.md`'dedir.** Eleştirmen sohbetinin değişmeyen usulü bu dosyadadır; kural
   kaynağı değildir, depo ile çelişirse depo geçerlidir. Kısa paket yolunu verir.

## Reddedilen alternatifler

- **Uzun paketi kaldırmak:** depoyu açamayan eleştirmen oturumu onu okur.
- **Kısa pakette ADR metnini de basmak:** okuyan dosyayı kendisi açabilir; paket yeniden büyür.
- **Komut ayrıntısını RUNBOOK'a taşımak:** her komut tatbikatta koşmalı ya da kayıtlı istisna olmalıdır.
- **İleri tarihli metinleri yalnız arşivde bırakmak:** arşiv kural kaynağı değildir; Dilim 27, 29 ve 33 kendi
  ölçütünün metnini bulamazdı.

## Sonuçlar

- `docs/ROADMAP.md`, `docs/archive/`, skill ve ajan dosyaları yamayla değişir; yamaları ürün sahibi uygular.
- Arşivdeki bir dilim için kısa paket bölümü basmaz, yalnız arşivin yolunu verir.
- Ajan tanımı yeni oturumda yüklenir; model ve `omitClaudeMd` değişikliği o oturumda görünür.
