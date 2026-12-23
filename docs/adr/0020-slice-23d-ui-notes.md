# ADR 0020 — Dilim 23D: AC23D.7, PDF Karantina Sebebinin Hesaplanması ve Dilim 24 Öncesi Sıra

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0021 §6)
- Tarih: 2026-12-22

## Bağlam
Dilim 23D keşfi (docs/discovery/slice-23d.md), ROADMAP AC'lerinin dışında kalan iki AI ifadesi
buldu: alanı saklanmamış XML'in "alan yok" satırı ve XML'in düzeltme başlığı. AC23D.3 her
UNSUPPORTED_CONTENT belgesinde sebep listesi ister; XML sebebi audit'tedir (ADR-0010 §11), PDF'inki
hiçbir yerde saklanmaz. ADR-0017 §6 #140'ı "karar bekliyor" bırakmıştı.
ADR-0001..0019 burada açıkça değiştirilen dışında geçerlidir. Kısmen değişen: ADR-0017 §6 (§3 ile).

## Karar
1. AC23D.7 eklenir. XML yolunda AI çalışmaz (ADR-0010 §5); XML belgenin hiçbir notu AI'dan söz etmez.
2. PDF'in UNSUPPORTED_CONTENT sebebi saklı alanlardan (para birimi, satır KDV oranı, satır tevkifat
   oranı) hesaplanır. Kuralın tek kaynağı src/domain/document.ts'tir; kapı ve arayüz aynı fonksiyonu
   çağırır. Audit biçimi değişmez. Bugünkü listelerle sebep bulunamayan eski belgede yalnız
   kaynaktan bağımsız cümle görünür.
3. #140 ve #159 Dilim 24'ten önce, #151 Dilim 24'te ele alınır. Altı issue v3 sonrasına kalır:
   ADR-0017 §6 listesine #164 (Masa'da "(arşivli)" işareti), #163 (XML ARITHMETIC_MISMATCH'te
   tutmayan kontrol), #162 (CI'daki Node 20 uyarısı), #165 (USD belgenin tutarlarında ₺ işareti),
   #166 (iki kez görünen "Kalemler" başlığı) ve #167 (başlık toplamlarında Net'in hizası) eklenir.
   ADR-0019 §5 ile 49 olan liste 55 issue olur. Ürün sahibi kararıdır (2026-12-22).

## Reddedilen alternatifler
- PDF sebebini audit'e yazmak: audit biçimini değiştirir, eski belgelere yararı olmaz.
- Kuralı istemcide yeniden yazmak: kapı ile ekran ayrışabilir.

## Sonuçlar
- Desteklenen oran listesi değişirse eski PDF'in gösterilen sebebi de değişir ya da kaybolur;
  karantina sebebi değişmez.
- #30, #81, #83, #84, #136 ve #139 bu dilimle kapanır.
