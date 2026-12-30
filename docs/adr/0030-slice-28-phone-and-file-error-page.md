# ADR 0030 — Dilim 28: Onaycı Telefonu ve Fatura Hata Sayfası

- Durum: Accepted
- Tarih: 2026-12-30

## Bağlam

Onaycının dosya adresinde token sorgu dizesindedir ve PDF yeni sekmede açılınca adres çubuğunda görünür (#105).
Aynı adres başarısız olunca sekmede ham JSON ya da boş sayfa kalır (L145, L148). Keşif ve onaylı plan:
`docs/discovery/slice-28.md`.

ADR-0001..0029 geçerlidir.

## Karar

1. **Token sorgu dizesinde kalır, sızıntı kapanır.** Dosya rotasının her yanıtı (200, 401, 403, 404, 410, `onError`'un
   500'ü) `Referrer-Policy: no-referrer` taşır; `index.html` de `<meta name="referrer" content="no-referrer">` taşır.
   İstek logu zaten rota şablonunu yazar (ADR-0014).
2. **Hata sayfası yalnız gezinme isteğinde döner:** `Sec-Fetch-Dest: document`; başlık yoksa `Accept: text/html`.
   Öteki her istek aynı durum kodunu ve bugünkü gövdeyi alır.
3. **Sayfanın hâli istekten ve durum kodundan çıkar.** `?approval` varsa onaycıdır: 401, 403, 410 "Link geçersiz";
   404 ve 500 "Fatura alınamadı". Operatörde 401 "Oturumunuz kapandı", 410 saklama cümlesi, 404 ve 500 "Fatura
   alınamadı". "Yeniden dene" yalnız "Fatura alınamadı"dadır.
4. **Sayfa kendine yeter ve adresi taşımaz.** Stil ve betik sayfanın içindedir, CSP onları özetle açar
   (`default-src 'none'`); token, adres ve belge kimliği gövdeye yazılmaz. "Yeniden dene" `href=""` bağıdır. Yazı tipi
   sistemindir; renkler `tokens.css` değerleridir.
5. **Dil, bağla taşınır.** Yeni sekme bağlarına `lang=tr|en` eklenir; yoksa ya da başka bir değerse sayfa Türkçedir.

## Reddedilen alternatifler

- **Kısa ömürlü çerez:** yeni bir uç ve ayrı bir güvenlik kararı ister.
- **Token'ı başlıkla göndermek:** yeni sekmede açılmaz ve istemcide ham `fetch` yasağını bozar.

## Sonuçlar

- Token adres çubuğunda ve tarayıcı geçmişinde görünmeye devam eder; kapanan yol log ve yönlendirme başlığıdır.
- Android'de denenmedi: bu dilimin gerçek telefon denemesi yalnız iPhone'dadır.
