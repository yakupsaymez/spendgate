# Dilim 21 — Keşif ve Ön Koşul Kanıtı

Dal: `slice/21-tls-structured-log`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; sonradan tamamlanacak kanıt `| KALAN: <adım>` ile yazılır.
Keşif 2026-12-16'da `main` (`75be85f`) üzerinde, `0 diff` iken yapıldı. Plan rev. 2 ürün sahibince onaylandı (rev. 1 incelemesinin 9 maddesi ve onay notundaki 2 ek işlendi).

## Ön koşullar

- **G21.1** KARŞILANDI: yerel sertifika makamı (Caddy `tls internal`), ana makine adı `yakup-MacBook-Pro-3.local` (Mac'in Bonjour adı, `scutil --get LocalHostName`; 2026-12-16 oturum mesajı). URL host'u küçültür: `new URL("https://yakup-MacBook-Pro-3.local").origin` → `https://yakup-macbook-pro-3.local` (ölçüldü). `env.ts:57` `new URL(u).origin === u` ister, `originGuard` (`src/server/security.ts:82`) katı `!==` karşılaştırır: `APP_ORIGIN`, Caddyfile ve canlı kontrol listesi her yerde **küçük harf** yazılır.
- **G21.2** KARŞILANDI: ikinci cihaz iPhone, aynı Wi-Fi (misafir ağı değil; 2026-12-16 oturum mesajı). Canlı kontrolde iPhone `192.168.0.147` ile AC21.1 geçti (2026-12-16).

`docs/ROADMAP.md` Dilim 21 bölümünde (`:264-278`) başka `G…` ya da `K…` kimliği yoktur. Not (#104, #88): `scripts/check-slice-preconditions.mjs` `**G21.1 (isteğe bağlı)**` biçimini yakalamayabilir; satır yine yazıldı.

- **#106** (ön koşul değil, ortam): eski `spendgate` yığını (`spendgate-api-1` `127.0.0.1:3200`, postgres `5433`, mailpit `8125`; `docker ps`, 2026-12-16) çalışıyor. Ürün sahibi `-v`'siz kapatır; TLS canlı kontrolü `spendgate-livecheck` projesinde `tls` profiliyle kalkar. Canlı kontrol öncesi yapılır.

## Ürün sahibi kararları (plan rev. 1 incelemesi ve rev. 2 onayı, 2026-12-16)

1. Tek dilim kabul (dosya sayısı ~30, 15 sınırının üstünde). Kontrol noktası: JSON log + istek kimliği + XFF kısmı yeşil commit'lendikten sonra bağlam %60'ı geçtiyse `/devir`.
2. **AC21.6 (AC yorumu, ürün sahibi onayı 2026-12-16):** "sağlık denetimi" ayrı bir `npm run cert:check` komutudur; `/healthz` değişmez.
3. En sağdaki XFF değeri ADR-0005 §9'u da değiştirir; ADR-0005'e de `Durum: Kısmen değiştirildi (ADR-0014 §n)` satırı.
4. `TRUST_PROXY=true` iken api `127.0.0.1:<port>`'tan da yayınlıdır; vekile uğramayan aynı makinedeki istek XFF'i kendisi yazabilir. Sınır ADR-0014'e yazılır (yalnız aynı makine).
5. OrbStack istemci IP'sini maskeliyorsa bütün yerel ağ istemcileri tek rate-limit kovasını paylaşır: ayrıca issue açılır ve canlı kontrol raporunda açıkça yazılır.
6. Canlı kontrolde AC21.1 (iPhone'dan başarılı giriş), AC21.4'ün 5 hatalı denemesinden önce yapılır; hatalı denemeler ayrı bir e-postayla yapılır.
7. Caddy kökü Mac'in anahtar zincirine yüklenmez. Mac'teki HTTPS denetimleri `curl --cacert var/livecheck/root.crt` ile, arayüz adımları iPhone'dan; liste her adımın cihazını yazar. Son adım: iPhone'dan SpendGate kök profilini kaldırmak.
8. PR çakışmayı yapısal olarak gidermez (livecheck varsayılan portları değişmez; kapatma operasyonel adımdır): #106 PR'la değil, ürün sahibinin `down`'undan sonra yorumla elle kapatılır. #105 token taşımayı değiştirmez, kapanmaz.
9. Caddy imajı sabit sürüm etiketi ve digest ile; `latest` yok.
10. Canlı kontrol listesinin XML adımı fixture yolunu, `invoice_date` ayını, açılacak zarfı ve limitini, alıcı VKN = livecheck `COMPANY_TAX_ID` eşleşmesini ve iPhone'a aktarımı (AirDrop → Dosyalar) adıyla yazar.

## Keşif olguları (`dosya:satır`)

### Log çıkışları (bugün düz metin)
- API süreci: `src/server/index.ts:24` (migration kapısı), `:45-47` (açılış), `:58` (SLA), `:61` (outbox); `src/server/worker.ts:40`; `src/server/app.ts:100` (`onError`); `src/server/document-file.ts:91`; `src/server/document-store.ts:269-271`; `src/server/llm/anthropic.ts:33`. Logger kütüphanesi ve istek logu yok; `X-Request-Id`/`requestId` hiçbir yerde yok (tek eşleşme Anthropic hata alanı `anthropic.ts:39`).
- `src/server/log-safe.ts` (22 satır): `SafeMessageError`, `describeError` (sınıf adı + `code` `/^[A-Za-z0-9_]{1,32}$/`, `cause` 3 seviye).
- CLI'lar (`src/db/*`: migrate, seed, seed-production, file-retention, backup-manifest, check-migrations, dev-*) düz metin; dokunulmaz.
- `docs/adr/0013-data-protection-and-file-retention.md:42` (§8) "İstek logu yoktur."; `docs/PRODUCT.md:179` R2; `docs/DATA.md:42`.

### Log testleri
- `tests/log-capture.ts` (83): `captureOutput` stdout/stderr ve `console`'u yamar (`:23-25`); `startApiProcess` `tsx src/server/index.ts`'i sıfır ortamla başlatır (`:49-55`).
- `tests/log-privacy.test.ts` (169): `TRUST_PROXY: "false"` (`:63`); başlangıç bekleyişi `:65` (`SpendGate API listening`); `:150` `includes("failed")`; pozitif kontrol `:163-164`; negatif liste `:165-167` (`TCKN`, e-postalar, onaycı, token, `/approve/`).
- `tests/log-privacy-paths.test.ts` (113) düz metin önekleri `:67-69`, `:86-88`, `:110-111`; `tests/log-privacy-routes.test.ts` (66) `:62-64` yalnız negatif.
- `scripts/smoke.mjs:214-217` `assertNoLlmCall` `/llm\.extract/` düz metin arar.

### HTTP katmanı
- `src/server/app.ts` (107): ara katmanlar `:53` `originGuard`, `:54` `/approvals/*` rate-limit, `:55` resend rate-limit; giriş `:56-79`; `.route` bağlamaları `:90-94`; `onError` `:98-102` (500 `c.text("Internal Server Error")`). Hata gövdesi `{ error: <ApiErrorCode> }`.
- Çerez `app.ts:72-78`: `httpOnly`, `sameSite: "Strict"`, `secure: NODE_ENV === "production"` (compose `x-app-env` `NODE_ENV: production`, `docker-compose.yml:8`).
- Giriş sayacı anahtarı `login:${email}|${ip}` (`app.ts:59`); kullanıcı yoksa da sayılır (`:66-67`).
- `src/server/security.ts` (108): `clientIp` `:51-62`, `TRUST_PROXY` iken XFF'in **en soldaki** değeri (`:53`), yoksa soket adresi; `originGuard` `:77-87`.
- Sahte XFF gönderen testler tek değerlidir: `tests/rate-limit.test.ts:14,17,74`, `tests/approvers.ts:72`, `tests/approval-resend.test.ts:132,145`; `tests/harness.ts:103-109` `trustProxy: true`.
- `src/server/env.ts` (174): `APP_ORIGIN` `:66` (çıplak origin `:57`), `TRUST_PROXY` `:67`. `PORT` `index.ts:15`.
- `/healthz` `src/server/ops.ts:31`, gövde `{status, db, storage}`; `tests/healthz.test.ts:33` tam `toEqual`.
- Gizli taşıyan yollar: `/approvals/:token` (`src/server/budget.ts:135`), `/approvals/:token/approve|reject` (`:141-142`), `/documents/:id/file?approval=` (`src/server/document-file.ts:47`), SPA `/approve/<token>` (`ops.ts:46`, `serveUi` `app.get("*")`). Masa araması sunucuya gitmez (istemci süzer; `ledgerFilterSchema` `src/contracts/budget.ts:41-45`).
- E-posta linki: göreli `/approve/${token}` (`src/server/approval-link.ts:38`), `absoluteApprovalText(body, appOrigin)` ile mutlak (`src/server/outbox-store.ts:88`); `appOrigin` `index.ts:54` → işçi.

### Hono rota şablonu (4.13.23)
- `node_modules/hono/dist/compose.js:32` `context.req.routeIndex = i`: indeks, gönderilen en derin işleyicide kalır (yanıtı veren).
- `node_modules/hono/dist/helper/route/index.js:53` `routePath(c, index)` varsayılan `c.req.routeIndex`'i okur. `routePath(c, -1)` son **eşleşen** rotayı verir; `serveUi`'nin `app.get("*")`'ı her GET'e eşleştiği için `-1` yanlıştır. `await next()` sonra varsayılan indeks kullanılır.
- `app.route` öneki şablona katar (`node_modules/hono/dist/hono-base.js:247` `mergePath`). `c.req.routePath`/`matchedRoutes` deprecated (`request.js:227,257`).

### Compose ve smoke
- `docker-compose.yml` (108): `name: spendgate`; api `127.0.0.1:${SPENDGATE_HTTP_PORT:-3200}:3000` (`:64`), env `APP_ORIGIN` `:49`, `TRUST_PROXY: "false"` `:55`; mailpit `127.0.0.1:${SPENDGATE_MAILPIT_PORT:-8125}:8025` (`:104`); hacim `pgdata` (`:107-108`).
- `docker-compose.livecheck.yml` (21): postgres ve mailpit `ports: !reset []` (`:7-8`, `:17-18`), api hacmi `storage` (`:13-14`).
- `docker-compose.smoke.yml` (45): bütün portlar `!reset []`; istemci `smoke.mjs` ve `smoke-chain.mjs`'i tek tek bağlar (`:32-34`); ağ `internal: true` (`:40-42`).
- `scripts/check-ports.mjs` (119): `TLS_PROXY` `:13`, `REPO_SETS` `:16-20`, istisna `:90-94`. `tests/check-ports.test.ts:67-118`; `tests/smoke.test.ts:28` (smoke kümesinde her servis portsuz), `:119-131` (livecheck), `:179` env izin listesi; `tests/compose.test.ts:13-15` `APP_ORIGIN` metni.
- `scripts/smoke.mjs` **296 satır**: `STACKS` `:39-50` (livecheck şifresi `:48`), `composeEnv` `:53-69`, `compose` `:71-86`, `appOrigin` `:89-94`, ağ içi istemci `:153-218`, `retentionArgs` `:227-245`, `livecheck` `:247-270` (şifre basımı `:268`), `main` `:272-291`.
- `scripts/backup.sh` Docker hacmi okumaz (`:94`, `:116`).
- `.gitignore` `var/` (`:19`); `.dockerignore` `var/` (`:5`).

### Ortam
- Docker çalışma zamanı OrbStack 29.8.2 (`docker info`).
- 80 ve 443 boş: `nc -z -G 2 127.0.0.1 80` → 1, `443` → 1 (2026-12-16).

### Caddy ölçümü (atılabilir konteyner, 2026-12-16; `127.0.0.1:18080/18443`, upstream node yankı sunucusu)
- İmaj: `caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0` (`docker buildx imagetools inspect`; `caddy:2-alpine` ile aynı index digest'i). `caddy version` → `v2.11.9`.
- HTTP → HTTPS: `308`, `Location: https://measure.local/approve/SECRETTOKEN` (yol korunur; çerez yok).
- CA dosyaları: `/data/caddy/pki/authorities/local/{root.crt,root.key,intermediate.crt,intermediate.key}` (0600, root).
- Ömürler: yaprak 12 s (`16:05:58` → `04:05:58`), ara 7 g (→ `Dec 23`), kök 3600 g (→ `Oct 24 2036`). El sıkışmada sunulan zincir 2 sertifika (yaprak + ara); kök sunulmaz.
- `X-Forwarded-For: 6.6.6.6` gönderen istemci: upstream `xff: "192.168.107.1"` gördü; gelen değer **atıldı**, eklenmedi. Mac'ten loopback ile gelen istek OrbStack ağ geçidi adresiyle görünür.
- Erişim logu yok (`log` yönergesi yok). **Ancak** upstream düşükken 502'de `http.log.error` tam isteği basar: `"uri":"/approve/SECRETTOKEN?approval=QSECRET"` + başlıklar. Global `log default { exclude http.log.error }` ile aynı deneme 0 eşleşme; çalışma logları (sertifika vb.) sürer.

## Kalan ölçümler
- OrbStack'in **yerel ağdaki** bir istemcinin IP'sini koruyup korumadığı: canlı kontrolde ölçüldü (2026-12-16, iPhone `192.168.0.147`). **Maskeliyor:** vekil her bağlantıyı `192.168.97.1` görür; iPhone'dan ayrı e-postayla 5 hatalı girişten sonra Mac aynı e-postayla 429 aldı. Bütün yerel ağ istemcileri tek kovayı paylaşır → #110 (ADR-0014 §4). AC21.4'ün kanıtı `tests/rate-limit.test.ts`.

## Canlı kontrol (ürün sahibi, 2026-12-16)
`spendgate-livecheck` + `tls` profili, iPhone `192.168.0.147`. AC21.1, AC21.2, AC21.3, AC21.5, AC21.6 canlıda geçti; 502 sonrası API ve vekil loglarında token/e-posta/sorgu 0 eşleşme. AC21.4: yukarıda (#110). #106 canlı kontrol sonrası elle kapatıldı.

## Uygulama notları

- **Rota şablonu ölçüldü:** SPA geri dönüşü (`serveUi` `app.get("*")`), eşleşmeyen yol ve global ara katmanın kestiği istek (403) `routePath(c)` ile `"/*"` döner (`"*"` değil); `tests/request-log.test.ts` bu değeri sabitler.
- **Test uygulaması:** paylaşılan suite uygulaması ilk istekten sonra rota kabul etmez (Hono "matcher is already built"); istek logu testi aynı veritabanında, UI bağlı kendi uygulamasını kurar.
- **Log biçimi:** `log()` tek JSON metnini `console.log`/`console.error`'a tek argüman olarak verir; `captureOutput` ve konsol casusları değişmeden çalışır. İstek satırları Vitest çıktısından `onConsoleLog` ile süzülür (`vitest.config.ts`); log okuyan testler süreç akışını kendisi yakalar.
- **Giriş sayacı:** var olmayan e-posta da sayılır (`app.ts:66-67`); canlı AC21.4 için ayrı hesap açılmaz.
- **Compose iç içe interpolasyon** (`${SPENDGATE_APP_ORIGIN:-http://localhost:${SPENDGATE_HTTP_PORT:-3200}}`) `docker compose config` ile doğrulandı: değişkensiz `http://localhost:3201`, verilince `https://yakup-macbook-pro-3.local`.
- **AC21.6 testi** her koşuda openssl ile kök + yaprak üretir ve `node:tls` sunucusuna karşı `checkCertificate`'i çalıştırır (OK / FAIL başka kök / WARN 20 günlük kök).

## İnceleme (adversarial-reviewer, kapılardan sonra)

Sonuç CLEAN (BLOCKER/HIGH yok). LOW bulgular:
1. LLM hata satırı Anthropic'in kimliğini `requestId` anahtarıyla yazıyordu; sunucunun istek kimliğiyle karışır → `providerRequestId` (düzeltildi).
2. Error olmayan bir değer fırlatılırsa `compose` onu `onError`'a vermez; istek satırı varsayılan 200'ü yazardı → 500 yazar (düzeltildi; `tests/request-log.test.ts` düzeltmesiz kırmızı, düzeltmeyle yeşil).
3. TLS `up`'ta seed'in her başarısızlığı "hesap zaten var" sayılıyordu → mesaj genelleştirildi (düzeltildi).
4. Production `.env`'de `SPENDGATE_TLS_HOST` verilip `SPENDGATE_TRUST_PROXY=true` verilmezse bütün istemciler tek kovaya düşer → #108 (kapsam dışı).

Gözlenen tuhaflık: `mailpit` imajı `latest` → #109.

## TLS ön koşusu (2026-12-16, ajan, Mac üzerinden)

Eski `spendgate` yığını 3200/8125'i tuttuğu için (#106, dokunulmadı) `--port 3201 --mail-port 8126` ile:

- `npm run smoke -- --livecheck up --tls --port 3201 --mail-port 8126` → çıkış 0. Kendi denetimi: `http://` → `308 https://yakup-macbook-pro-3.local/approve/livecheck`; HTTPS `/healthz` 200 ve `X-Request-Id`; HTTPS giriş 200, çerez `Secure; HttpOnly; SameSite=Strict`.
- `npm run cert:check -- --url https://yakup-macbook-pro-3.local --ca var/livecheck/root.crt` (mDNS ile, `--address`'siz) → `OK root 3599 days left, leaf 11 hours left, chain verified`, çıkış 0.
- Vekil üzerinden, her denemede farklı sahte `X-Forwarded-For` ile aynı e-postaya 6 hatalı giriş → `401 401 401 401 401 429`: istemcinin yazdığı değer sayacı seçemedi.
- Rastgele bir token'la `GET /approvals/<t>?approval=<t>` (400), sonra api durdurulup `GET /approve/<t>?approval=<t>` (502). `--livecheck logs --tls`: token 0, e-posta 0 eşleşme; api'nin 13 satırının 13'ü JSON (11 istek satırı); vekilin 24 satırının hiçbiri hata günlüğü değil.
- `--livecheck down` → bütün hacimler (`caddy_data` dahil) silindi; `docker volume ls` boş.
