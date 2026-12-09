# Dilim 14 — Keşif ve Ön Koşul Kanıtı

Dal: `slice/14-smoke-first-run`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; kanıtı dilim içinde ya da merge sonrasında tamamlanacak kısım `| KALAN: <adım>` ile yazılır.

## Ön koşullar

- **G14.1** KARŞILANDI: `smoke` işi bu dalda `.github/workflows/ci.yml`'e girer; ROADMAP:128 sırası gereği ruleset'e ancak merge'den ve işin bir sonuç bildirmesinden sonra eklenir | KALAN: merge sonrası — ürün sahibi `smoke`'u `main-branch-lock` ruleset'ine zorunlu durum denetimi olarak ekler; o güne kadar AC14.7'deki "zorunlu" ifadesi yalnız metindir.

## Kapsam kararları

- **N6 — 25 dosyalık tek PR (ürün sahibi kararı):** `/slice-start` sınırı 15 dosyadır. Aşımın nedenleri: TR+EN zorunluluğundan 6 küçük i18n dosyası; dört belge (discovery, `CLAUDE.md`, `PRODUCT.md`, `DESIGN.md`); eleştirmen bulgularının eklediği `e2e/seed.spec.ts` (B5; planda `seed.setup.ts`, knip'in Playwright eklentisi yalnız `*.spec.ts`'i giriş saydığı için yeniden adlandırıldı), `docker-compose.livecheck.yml` (B6), `budget.tsx` (B4b) ve `tests/compose.test.ts` (N4). Dilimi bölmek AC14.4 metinlerini ayrı bir PR'a taşırdı; ilk kurulum E2E'si (AC14.3) bu metinleri doğruladığı için ikisi birlikte kalır.
- **N7 — "v2 canlı kontrol kusurları" maddesi kapsam dışı:** ROADMAP:124'teki kapsam cümlesinin AC'si yoktur. Tek aday #30'dur (`src/client/screens/desk/correction.tsx:197`, `<p>` içinde `<div>`). ROADMAP:9 `v2.0.1 (#30)`'u açıkça bu yol haritasının dışına koyar. Bu dilimin kalıcı testleri AC14.1–AC14.7 ile sınırlıdır. Karar PR'ın "Gözlenen tuhaflıklar" bölümüne de yazılır.

## Keşif olguları (file:line)

### E2E (AC14.3, AC14.4)
- API webServer komutu `migrate → check-migrations → src/db/seed.ts → server` (`playwright.config.ts:36-37`); tek proje `chromium` (`:31`); `workers: 1`, `fullyParallel: false` (`:20-23`); `LLM_ADAPTER=fake`, `SMTP_HOST=""` (`:53,59`).
- `src/db/seed.ts:11-31` idempotent: OPERATOR + FINANCE + "Operations" departmanı; zarf ve belge yok.
- `e2e/global-setup.ts:19` yalnız `documents` ve `budget_envelopes`'u truncate eder; kullanıcılar ve departmanlar koşular arasında kalır.
- `tests/db-guard.ts:17-25` `truncateTestTables`: `current_database()` `_test` değilse reddeder; yalnız adı verilen tabloları `TRUNCATE … CASCADE` eder (`:24`). `documents.uploaded_by` FK'sı yüzünden `users` CASCADE'siz truncate edilemez; CASCADE bunu çözer.
- `drizzle.__drizzle_migrations` (`src/db/migration-gate.ts:35`) adla verilmediği için truncate listesine girmez.
- L1 trigger'ları satır düzeyinde `BEFORE UPDATE OR DELETE`'dir (`drizzle/0001_documents_and_audit.sql:64`, `drizzle/0003_budget_ledger.sql:75`); `TRUNCATE` onları tetiklemez (bugün `global-setup.ts:19` zaten `documents CASCADE` ile `audit_events`/`ledger_entries`'e iner).
- Vite tek sunucu kilidi kodda yoktur; yalnız `vite.config.ts:17-18` (`port: 5175`, `strictPort`) ve `CLAUDE.md` metni. Bu dilim yeni sunucu açmaz.
- FINANCE Masa'yı görmez: `src/client/screens/frame.tsx:16-21` (OPERATOR → desk; FINANCE → budget, admin).
- Boş durumlar: Masa `desk-list.tsx:136` (`desk.empty`, `tr/desk.ts:18`); Bütçe sol `budget.tsx:156` (`budget.empty`, `tr/budget.ts:24`); Bütçe sağ bölme zarf yokken boş (`budget.tsx:191-196`); defter `ledger-entries.tsx:57` (`tr/budget.ts:52`); Yönetim `sections.tsx:50` (`tr/admin.ts:8,13`). Tablolar boşken çizilmez (`sections.tsx:51`, `ledger-entries.tsx:58`). `.empty` sınıfı `screens.css:295-298`.

### Konteyner ve smoke (AC14.1, AC14.2, AC14.5)
- `docker-compose.yml`: tek dosya; `container_name` yok; `name: spendgate` (`:5`); portlar `:24`, `:62`, `:102` (hepsi `127.0.0.1:${…}`); tek profil `seed` (`:88`); `APP_ORIGIN: http://localhost:${SPENDGATE_HTTP_PORT:-3200}` (`:49`); `LLM_ADAPTER` hiçbir serviste yok (`:43-81`); api deposu `./var/compose/storage` bind mount'u (`:65`).
- `Dockerfile:26-30`: runtime'da yalnız `node_modules`, `dist`, `dist-server`, `drizzle`, `package.json`; `scripts/` yok. `:32` `/app/var` `node` sahipli.
- `/healthz` depoya yazmaz: `src/server/blob-store.ts:64-71` yalnız `stat` + `access(R_OK|W_OK|X_OK)`.
- Anthropic `.extract` yalnız `src/server/documents.ts:26`'dan çağrılır; açılış yalnız adaptörü kurar (`src/server/index.ts:26`).
- Oturum çerezi `Secure` = `NODE_ENV === "production"` (`src/server/app.ts:67-73`). Origin guard GET'i geçirir, Origin varsa `APP_ORIGIN`'e eşit olmalı (`src/server/security.ts:77-87`).
- Ana liste uçları (`src/contracts/api-prefixes.ts:6-16`): `/auth/me` (`app.ts:81`), `/documents` (`documents.ts:59`), `/departments` (`documents.ts:48`), `/envelopes` (`budget.ts:37`), `/desk` (`desk.ts:14`), `/budget/ledger` (`desk.ts:15`), `/budget/entries` (`desk.ts:18`), `/budget/entries.csv` (`desk.ts:25`), `/admin/users` (`admin.ts:30`), `/admin/departments` (`admin.ts:55`). Zorunlu query yok.
- **Deney (S2):** `DOCKER_HOST=unix:///nonexistent` ile `docker info` exit 1 iken `docker compose config --no-interpolate` exit 0. `--env-file /dev/null` ile `--no-interpolate` exit 0, interpolasyonlu `config -q` exit 1 (`${POSTGRES_PASSWORD:?}`, `docker-compose.yml:9,17`). Sonuç: port denetimi daemon ve `.env` olmadan, sır üretmeden çalışır.
- `package.json` `yaml`/`js-yaml` içermez.

### Production seed (AC14.6)
- `src/db/seed-production.ts:36-38` doğrulama hash ve DB'den önce; `:63` hata → `exitCode = 1`. Mesaj alan adını söyler (`:17-22`, `password: must be at least 12 characters`), değişken adını değil. `tests/seed-production.test.ts:42-57` yalnız fonksiyonu test eder; CLI ve çıkış kodu testsiz.

### Süreç
- Ruleset `main-branch-lock` (id 28837103) zorunlu denetimleri: `adr-gate`, `check`, `product-sync`, `oddities` (`gh api repos/{owner}/{repo}/rulesets/28837103`, bu dilimde okundu) → G13B.3 tamamlanmış; `CLAUDE.md:35` bayattır.
- **Deney (S3):** argümanlı `gh api repos/{owner}/{repo}/rulesets/28837103` otomatik kipte `settings.json` `ask` kuralıyla izin sorusu açtı (ürün sahibi gözlemi; ajan yalnız çağrının onaydan sonra döndüğünü görür). Aynı çağrı `/slice-finish` öncesinde yeniden koştu ve zorunlu denetimleri `adr-gate`, `check`, `product-sync`, `oddities` olarak döndürdü. `/slice-finish` oturumunda soru yeniden açıldı (ürün sahibi gözlemi). Çağrı zincirli bir komutun ikinci parçasıyken (`docker ps … && gh api …`) de açıldı. Argümansız `gh api` denenmedi; onun için kural yoktur.
- İzin: `Bash(npm *)`, `Bash(node *)`, `Bash(docker compose *)` izinli (`.claude/settings.json:5,7,8`); yeni izin gerekmez.

## Onay koşulları (Filtre 1 revizyon 2 onayı)

Her biri `/slice-finish` raporunda numarasıyla sonuçlandırılır.

- **K1** first-run spec'i boş durumları TR ve EN'de doğrular: Bütçe sol ve sağ bölme, Yönetim › Departmanlar, OPERATOR'ün Masa'sı; ham çeviri anahtarı ve `table`/`thead` yok.
- **K2** first-run `beforeAll` sonrası: `public` şemasındaki her tablo 0 satır, `users` 1 satır (FINANCE). CASCADE kanıtı `tests/db-guard.ts:24`.
- **K3** `smoke.mjs` compose'u `process.env`'i miras almadan çağırır (`PATH`, `HOME`, `DOCKER_*` + açık yer tutucular); `--livecheck` dahil.
- **K4** 120 sn `/healthz` yoklaması `--client` kipinde ağın içinden yapılır; `depends_on: api: service_started`. Gerekçe: `service_healthy`'nin süresi healthcheck ayarlarından (`docker-compose.yml:71-80`) türer ve dolaylıdır; AC14.1'in süre sınırı ölçülen açık bir sayıdır.
- **K5** `npm run test:e2e` sonrasında `npm run check` yeşil; tek spec filtreli koşuda seed/teardown zinciri raporlanır.
- **K6** `smoke` işi `actions/checkout@v4` ve `actions/setup-node@v4` kullanır (`ci.yml:31,35`).
- **K7** `budget.tsx` boş metinleri departman ve zarf sorgularının ikisi de başarıyla bitince gösterir.

## Filtre 2 sonuçları

- **K1** KARŞILANDI: `e2e/first-run.spec.ts` TR ve EN'de doğruluyor: Bütçe sol (`emptyNoDepartments`, sonra `empty`) ve sağ bölme (`noEnvelopeLedger`), seçili zarfın defter kayıtları (`entries.empty`), Yönetim › Departmanlar, OPERATOR Masa'sı. Her birinde sözlük anahtarı yolu yok (`flattenDictionary`) ve kapsamda `table`/`thead` yok.
- **K2** KARŞILANDI: `beforeAll` `information_schema.tables` (`public`, `BASE TABLE`) üzerinde her tabloyu sayar; `users` 1 (FINANCE), diğerleri 0. CASCADE: `tests/db-guard.ts:24`.
- **K3** KARŞILANDI: `scripts/smoke.mjs` `composeEnv` yalnız `PATH`, `HOME`, `DOCKER_*` ve yer tutucuları geçirir; `tests/smoke.test.ts` ortama konan sahte `ANTHROPIC_API_KEY` ve `DATABASE_URL`'in plana girmediğini doğrular. `--livecheck` aynı fonksiyonu kullanır.
- **K4** KARŞILANDI: yoklama `--client` kipinde ağın içinden; yerel koşuda `/healthz 200 after 20 ms (limit 120000 ms)`. Bu sayı istemcinin başlangıcından ölçülür ve arada seed adımı vardır. Bu yüzden `hostSmoke` `up -d` döner dönmez tek seferlik bir `--healthz` istemcisi koşturur ve süreyi host saatiyle ölçer. İstemci konteynerinin açılışı da bu süreye dahildir, yani sayı bir üst sınırdır ve 120 sn'yi aşarsa smoke düşer. Yerel koşu: `/healthz 200 within 1486 ms of \`up -d\` returning (host clock, upper bound)`.
- **K5** KARŞILANDI: `npm run test:e2e` (37 geçti, 1 izinli atlama; sıra seed → chromium → first-run) sonrasında DB first-run durumundayken `npm run check` yeşil (vitest 543/543, 1 izinli atlama). Vitest kendi tablolarını her dosyada truncate/seed ettiği için etkilenmez. Tek spec (`npx playwright test e2e/desk.spec.ts`): dosya filtresi bağımlılık ve teardown projelerine uygulanmaz; `seed` + 6 desk testi + 2 `first-run` testi koşar (9/9).
- **K6** KARŞILANDI: `smoke` işi `actions/checkout@v4`, `actions/setup-node@v4`; `tests/smoke.test.ts` denetler.
- **K7** KARŞILANDI: `budget.tsx` boş metinleri `envelopes.isSuccess && departments.isSuccess` iken gösterir; beklemede tek `<Loading />`.
- **Bilinçli kırmızı:** çerezsiz istemciyle smoke `GET /auth/me: 401` ile düştü, loglar basıldı, `down -v` çalıştı (kalan konteyner 0). Kısa şifre ve `0.0.0.0` portu Vitest'te kırmızı vakalardır.
- **Commit sırası sapması:** pre-commit her commit'te tam `npm run check`'i çalışma ağacında koştuğu için ayrı kırmızı-test commit'i atılamaz; testler uygulamadan önce kırmızı koşturuldu, commit'ler AC grubuna göre yeşil atıldı. Park: [#60] (`SPENDGATE_WIP=1` bunu karşılamaz: `check:fast` var olmayan sembolü import eden kırmızı testte de düşer ve mesaj `wip(...)` olmak zorundadır).
- **Livecheck egress:** `docker-compose.livecheck.yml` `internal` ağda değildir; yer tutucu anahtarla bile yüklenen belge sağlayıcıya gider. Koruma yalnız metindir: canlı kontrolde belge yüklenmez. Park: [#61].
