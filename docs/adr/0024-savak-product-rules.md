# ADR 0024 — Savak'la Değişen Dört Ürün Kuralı

- Durum: Accepted
- Tarih: 2026-12-24
- Kabul: 2026-12-24, ürün sahibi (hazırlık PR'ı planı; eleştirmen notları dahil)

## Bağlam

Savak tasarımı dört yerde yalnız görünüşü değil, ürünün davranışını değiştirir. Tasarım bir ürün kuralını sessizce
değiştiremez (ADR-0022 §1); bu dört kural burada karara bağlanır. Hiçbiri bu ADR'nin kabul edildiği gün yürürlüğe
girmez (§5).

ADR-0001..0021 burada açıkça değiştirilen dışında geçerlidir. Kısmen değişen: ADR-0008 §3 ve ADR-0010 §13 (§1 ile),
ADR-0012 §3 (§3 ile).

## Karar

1. **e-Fatura'da departman da değişmez (Dilim 33).** `source = EINVOICE_XML` belgede hiçbir alan elle
   düzeltilemez; `department_id` istisnası kalkar. Düzeltme isteği `409` alır. Karantinadaki e-Fatura'nın tek çıkışı
   `DISCARD`'dır. PDF ve görselde düzeltme kuralı değişmez.
2. **Defter CSV'sinin biçimi değişir (Dilim 34).** Ayırıcı `;` ve dosya başındaki BOM kalır. Başlıklar her dilde
   Türkçedir, tutar lira ve virgülle yazılır, vergi kimliği "VKN …" ya da "TCKN …" diye başlar, tedarikçi adı
   sütunu eklenir.
   - TCKN bugünkü gibi maskeli kalır (PRODUCT R1, ADR-0013 §2).
   - Tutar sayı hücresidir: binlik ayırıcı yoktur, ters kaydın eksisi sayı olarak kalır, başına kesme işareti
     gelmez.
   - AC10.5'in iki değişmezi geçerli kalır: formül güvenliği ve dönem toplamına kuruşu kuruşuna eşitlik. Değişen
     yalnız biçimdir; hesap tam sayı kuruşla yapılır.
3. **Departman düzenlemesinde ikinci kayıt durur (Dilim 37).** Her departman güncellemesi, formun açıldığı andaki
   ad, onaycı ve yedek onaycıyla karşılaştırılır. Eski hâle dayanan istek reddedilir ve olay yazmaz. Bugün son
   kaydeden öncekini ezer.
4. **200 sınırı yalnız Kapandı'da kalır (Dilim 26).** Masa'da açık işler kesilmez. "Bu ay" seçiliyken Kapandı da
   kesilmez.
5. **Yürürlük dilimledir.** Her kural, parantezdeki dilim birleşince geçerli olur; o güne kadar eski kural
   geçerlidir. `docs/PRODUCT.md` aynı PR'da değişir. Kuralı taşıyan eski kabul ölçütlerinin yeni metni ve yürürlük
   dilimi `docs/ROADMAP.md`'dedir.

## Reddedilen alternatifler

- **e-Fatura'da departman istisnasını korumak:** kapalı bir düzeltme yolunu tek alan için açık tutar. Yanlış
  departman, belgeyi elden çıkarıp doğru departmanla yeniden yüklemekle düzelir (ADR-0004 §4).
- **CSV'de binlik ayırıcı:** hücreyi metne çevirir, toplam alınamaz.
- **Son kaydedenin geçerli olması:** iki Finans kullanıcısından birinin onaycı değişikliği iz bırakmadan ezilir.
- **Açık işlerde sınır bırakıp uyarı göstermek:** görünmeyen açık iş kaçar.

## Sonuçlar

- Dört kuralın hiçbiri migration istemez; bu, kendi diliminin planında yeniden doğrulanır.
- §3 için sunucu, istemcinin gönderdiği eski değerleri kilit altında bugünkü satırla karşılaştırır; yeni bir hata
  kodu gerekir.
- §4 ile yeni Masa'da kesilecek bir şey kalmaz: Kapandı seçicisi en geniş hâliyle "Bu ay"dır. Çok açık işle
  sorgunun hızı 26'da ölçülür.
- CSV'yi bugün okuyan bir araç varsa 34'te kırılır; ürün sahibine o dilimden önce sorulur.
