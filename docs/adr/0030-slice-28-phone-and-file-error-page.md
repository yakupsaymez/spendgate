# ADR 0030 — Dilim 28: Onaycı Telefonu ve Fatura Hata Sayfası

- Durum: Accepted
- Tarih: 2026-12-30

## Bağlam

Onaycının dosya adresinde token sorgu dizesindedir ve PDF yeni sekmede açılınca adres çubuğunda görünür (#105).
Aynı adres başarısız olunca sekmede ham JSON ya da boş sayfa kalır (L145, L148). Keşif ve onaylı plan:
`docs/discovery/slice-28.md`.

ADR-0001..0029 geçerlidir; yalnız ADR-0028 §5'teki %100'ün tanımı telefonda değişir (§6).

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
6. **Telefonda %100, görselin tamamıdır.** 767 px ve altında görsel pencerenin enine ve boyuna birlikte sığar, en çok
   640 px enindedir, oranı korunur ve ortada durur. ADR-0028 §5'in "%100, iç en ile 640 px'in küçüğüdür" tanımı
   768 px ve üstünde geçerli kalır; yedi basamak her genişlikte aynıdır. Satır içi stil yasak olduğu için basamak,
   görselin kutusunu büyütür: büyük görselin çevresinde kutunun boş payı da kayar.
7. **İki parmak ve çift dokunuş yalnız telefonda, yedi basamakla çalışır.** Parmakların açıklığı en yakın basamağa
   yuvarlanır, aralarındaki nokta yerinde kalır; çift dokunuş %100 ile %200 arasında geçer, başka basamaktan %100'e
   döner. Tek parmak tarayıcınındır. Sayfanın kendisi bu pencerede büyümez.
8. **Görsel alınamazsa link bir kez sorulur.** Tarayıcı görselin neden gelmediğini söylemez; onay görünümü her
   başarısız görsel için bir kez yeniden istenir. 410 ve 404'te görüntüleyicide linkin kendi metni çıkar, "Yeniden
   dene" yoktur ve yeniden açınca sunucuya sorulmaz. Başka her cevapta "Fatura alınamadı." ve "Yeniden dene" kalır.
9. **Birleştirme için iOS Simulator denemesi yeter** (ürün sahibinin kararı, 2026-12-31; yalnız Dilim 28).
   AC28.4 ve AC28.5 birleştirmeden önce e2e'de ve iOS Simulator'da (Safari), sonra gerçek iPhone'da denenir;
   Android şimdilik aranmaz. Simülatör gerçek telefonun yerini tutmaz: gerçek iPhone denemesi yapılana kadar açık iştir.
   Dilim 39, 40 ve 41'in gerçek iPhone ve Android şartı değişmez.

## Reddedilen alternatifler

- **Kısa ömürlü çerez:** yeni bir uç ve ayrı bir güvenlik kararı ister.
- **Token'ı başlıkla göndermek:** yeni sekmede açılmaz ve istemcide ham `fetch` yasağını bozar.
- **Parmaklarla sürekli oran (levha):** satır içi stil ister (ADR-0022 §8).

## Sonuçlar

- Token adres çubuğunda ve tarayıcı geçmişinde görünmeye devam eder; kapanan yol log ve yönlendirme başlığıdır.
- Android'de denenmedi ve şimdilik aranmaz. Dilim, gerçek iPhone'da denenmeden birleştirilebilir; o deneme issue'suyla
  açık kalır (§9).
