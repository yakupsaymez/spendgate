# ADR 0014 — TLS Sonlandırıcı Vekil ve Yapılandırılmış İstek Logu

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0015 §7)
- Durum: Kısmen değiştirildi (ADR-0019 §3)
- Tarih: 2026-12-16
- Kabul: 2026-12-16, ürün sahibi (`docs/discovery/slice-21.md`, "Ürün sahibi kararları"; plan rev. 2 onayı, rev. 1 incelemesinin 9 maddesi dahil)

## Bağlam

Kurulum yalnız loopback'ten HTTP ile açılıyordu (ADR-0007 §6). Oturum çerezi production'da `Secure`'dur (PRODUCT S1), ama yerel ağdaki ikinci bir cihazdan HTTPS ile giriş hiç denenmemişti. Vekil arkasında rate-limit `X-Forwarded-For`'un en soldaki değerini alıyordu (`security.ts:53`); o değeri istemci yazar. API'nin istek logu yoktu (ADR-0013 §8); hatalar düz metin, istek kimliği olmadan basılıyordu, bir 500'ü bir isteğe bağlamanın yolu yoktu. Dilim 21 (AC21.1–AC21.6) bunları birlikte ele alır.

ADR-0001..0013 bu belgede açıkça değiştirilenler dışında aynen geçerlidir. ADR-0005 §9 (§4 ile), ADR-0007 §4 ve §6 (§1 ile) ve ADR-0013 §8 (§5 ile) kısmen değişir.

## Karar

1. **Vekil yalnız TLS sonlandırır.**
   - Compose'a `tls` profilinde `proxy` servisi eklenir: Caddy, imaj sürüm etiketi ve digest ile sabit (`caddy:2.11.9-alpine@sha256:…`; `latest` yok). Arayüzü yine API sunar; ADR-0007 §4'teki "arayüz için ayrı statik sunucu ya da nginx" reddi aynen geçerlidir. Vekil yalnız `reverse_proxy api:3000` yapar.
   - **ADR-0007 §6 değişikliği:** yalnız `proxy`'nin 80 ve 443 portları loopback dışına açılabilir (AC14.5, PRODUCT X10). API, PostgreSQL ve Mailpit hiçbir profilde loopback dışına açılmaz.
   - `tls` profilinde `APP_ORIGIN` vekilin HTTPS adresidir ve **küçük harf** yazılır: `env.ts` çıplak origin ister (`new URL(u).origin === u`) ve URL host'u küçültür; Origin denetimi birebir karşılaştırır.
2. **Sertifika: yerel sertifika makamı (`tls internal`).**
   - Ömürler (2026-12-16'da imajda ölçüldü): kök 3600 gün, ara 7 gün, yaprak 12 saat. Ara ve yaprak Caddy tarafından kendiliğinden yenilenir; kökün bitişi insan eylemi ister (cihazlara yeni kök).
   - İkinci cihaza yalnız `root.crt` verilir. Kökün ve aranın **özel anahtarı** yalnız `caddy_data` adlı Docker hacminde durur (`/data/caddy/pki/authorities/local/`): git'e girmez, `scripts/backup.sh` hacim okumaz, düz yedeğe girmez. Dilim 22'nin şifreli yedeği de onu almaz; kaybında Caddy yeni kök üretir ve cihazlar yeniden güvenir.
   - Canlı kontrol yığını `down -v` ile her seferinde yeni kök üretir; ikinci cihazdaki profil canlı kontrolün sonunda kaldırılır.
   - Alan adı ile genel sertifika (ACME) bu dilimde yoktur.
3. **Düz HTTP oturum taşımaz.** Vekil 80'deki isteği aynı yola `308` ile HTTPS'e yönlendirir (ölçüldü). Oturum çerezi `Secure`, `HttpOnly`, `SameSite=Strict`'tir; tarayıcı onu düz HTTP'ye göndermez.
4. **İstemci IP'si: en sağdaki `X-Forwarded-For` değeri.**
   - **ADR-0005 §9 değişikliği:** `TRUST_PROXY=true` iken IP, `X-Forwarded-For`'un en sağdaki değeridir (tek güvenilir vekilin eklediği). Soldaki değerleri istemci yazabilir; sayacı seçemezler. `TRUST_PROXY=false` iken soket adresi (değişmedi).
   - Caddy, güvenilir vekil listesinde olmayan istemcinin gönderdiği `X-Forwarded-For`'u atar ve yalnız gördüğü adresi yazar (ölçüldü). En sağ kuralı buna ek savunmadır.
   - **Sınır (yalnız aynı makine):** `TRUST_PROXY=true` iken API `127.0.0.1:<port>`'tan da yayınlıdır. Vekile uğramayan, aynı makinedeki bir istek `X-Forwarded-For`'u kendisi yazıp sayacı seçebilir. Ağdaki istemci için bu yol yoktur (API loopback dışına açılmaz).
   - **Sınır (konteyner çalışma zamanı):** Docker çalışma zamanının port yönlendirmesi istemci adresini ağ geçidi adresine çeviriyorsa, yerel ağdaki bütün istemciler tek rate-limit kovasını paylaşır. Canlı kontrolde (2026-12-16, OrbStack 29.8.2) ölçüldü: vekil her bağlantıyı `192.168.97.1` olarak görür; iPhone'un 5 hatalı denemesinden sonra Mac aynı e-postayla 429 aldı. Açık sınır: #110. AC21.4'ün kanıtı testtir (`tests/rate-limit.test.ts`).
5. **İstek logu vardır; yalnız şablon taşır.**
   - **ADR-0013 §8 değişikliği:** "İstek logu yoktur" cümlesi kalkar. §8'in öbür kuralları (hata yalnız sınıf adı ve kısa `code`, mesaj ve `detail` hiç) aynen geçerlidir.
   - Her istek tek JSON satırı yazar: `time`, `level` (5xx'te `error`, aksi `info`), `msg: "request"`, `requestId`, `method`, `path`, `status`, `durationMs` ve oturum varsa `userId`.
   - `path` cevap veren rotanın **şablonudur** (`hono/route` `routePath(c)`, `next()`'ten sonra okunur): `/approvals/:token/approve`, `/documents/:id/file`. SPA geri dönüşü, eşleşmeyen yol ve global ara katmanın kestiği istek `/*` yazar. `c.req.path`, URL ve sorgu dizesi hiç okunmaz; `/approve/<token>`, `/approvals/<token>` ve `?approval=<token>` loga düşmez.
   - Kullanıcı yalnız id ile yazılır. E-posta, IP, başlık ve gövde yazılmaz.
6. **İstek kimliği sunucuda üretilir.** `crypto.randomUUID()`; gelen `X-Request-Id` hiç okunmaz. Her yanıt `X-Request-Id` başlığını taşır; hata gövdesi (`{ error }`) değişmez. `onError` satırı (`msg: "request.failed"`, `err`) aynı kimliği taşır.
7. **Bütün API süreci JSON yazar.** `src/server/log.ts` `log(level, msg, alanlar)`: `time`, `level`, `msg` önce gelir ve alanlarca ezilemez; alan yalnız düz değerdir (metin, sayı, mantıksal, null), hata `describeError`'dan geçer. Açılış, migration kapısı, işçi, outbox, SLA, dosya eksikliği, karantinaya düşen kayıt ve LLM hatası bu biçimdedir. `src/db/*` komut satırı araçları düz metin kalır. Testler sürecin her satırını JSON olarak ayrıştırır; ayrıştırılamayan satır testi düşürür.
8. **Vekilin logu da gizli değer taşımaz.** Caddyfile'da `log` yönergesi yoktur (erişim logu yok). Caddy'nin `http.log.error` günlüğü upstream hatasında tam URI'yi ve başlıkları basar (ölçüldü: `"uri":"/approve/<token>?approval=<token>"`); global `log default { exclude http.log.error }` ile kapatılır. Sertifika ve çalışma logları kalır.
9. **Sertifika denetimi ayrı komuttur** (AC21.6 yorumu, ürün sahibi onayı 2026-12-16).
   - `npm run cert:check -- --url https://<host> --ca <root.crt>`: vekile TLS ile bağlanır, sunulan zinciri verilen köke karşı doğrular.
   - İzlenen sertifika **kök**tür (insan eylemi ister): kalan gün raporlanır, 30 gün ve altı `WARN`. Zincir şimdi doğrulanmıyorsa (yaprak ya da ara yenilenmemiş, kök değişmiş) `FAIL`. Yaprağın kalan saati bilgi olarak basılır.
   - `/healthz` değişmez (ADR-0007 §5): API TLS taşımaz, vekile bağlanması çember olur; sağlık sözleşmesi ve restore tatbikatı ona dayanır.
   - Uyarının gönderilmesi ve komutun production paketi Dilim 22'dedir.
10. **Canlı kontrol TLS kipi.** `npm run smoke -- --livecheck up --tls`: `tls` profili ve `docker-compose.livecheck-tls.yml` (Mailpit yalnız `127.0.0.1`). FINANCE şifresi her kalkışta rastgele üretilir, yalnız seed hesabı açtıysa terminale basılır, dosyaya yazılmaz. `root.crt` `var/livecheck/`'e çıkarılır (git ve Docker bağlamı dışı).

## Reddedilenler

- **Arayüz için vekilde statik sunum:** ADR-0007 §4 reddi geçerli; vekil yalnız TLS sonlandırır.
- **İstemcinin `X-Request-Id`'sini kullanmak:** istemci log satırını ve yanıt başlığını seçemez; biçim denetimi de gereksiz yüzey açar.
- **Ham yolu loglayıp gizli değerleri maskelemek:** maskeleme bir desen listesidir, yeni bir rota onu atlar. Şablon yapısal olarak değeri taşımaz.
- **Sertifika durumunu `/healthz`'e koymak:** çember bağımlılık; sağlık sözleşmesi ve restore tatbikatı değişirdi.
- **`caddy_data`'yı API'ye bağlamak:** özel anahtar API'nin görebileceği yere taşınırdı.
- **En soldaki `X-Forwarded-For`:** istemcinin yazdığı değer sayacı seçerdi.
