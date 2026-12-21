# Dilim 23B — Keşif ve Ön Koşul Kanıtı

Dal: `slice/23b-gates-tests-ci`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`.
Keşif 2026-12-21'de `main` (`a6110d6`) üzerinde, `0 diff` iken yapıldı. Plan rev. 2, dış eleştirmenin dört engelleyici (B1–B4) ve altı orta (O1–O6) bulgusu cevaplandıktan sonra ürün sahibince onaylandı.
Kanıt dosyaları git'in yok saydığı `var/reports/k23b/` ve `var/reports/b4/` altındadır (`.gitignore:19`).

## Ön koşullar

- **G23B.1** KARŞILANDI: ürün sahibi 2026-12-21 19:19'da (+03) `gh secret list` çıktısını gösterdi; `DOCKERHUB_TOKEN` ve `DOCKERHUB_USERNAME` tanımlı. Token'ın geçerliliği AC23B.10'un PR kanıtıdır (PR gövdesindeki AC kutusu, CI logunda giriş adımı).
- **K23B.1** KARŞILANDI: #138'in nedeni makinenin kapak uykusudur, kilit değil. Kanıt aşağıda "K23B.1 — #138 takılması".
- **K23B.2** KARŞILANDI: soğuk başlangıç üç ardışık tam kapıda ölçüldü (≈ +250–400 ms, sınır 5000 ms); #127'nin nedeni kanıtlanmadı. Kanıt aşağıda "K23B.2 — #127 soğuk başlangıç".

`docs/ROADMAP.md` Dilim 23B bölümünde başka `G…`/`K…` kimliği yoktur.

## K23B.1 — #138 takılması

Kayıt (1):
- #138'in yorumu yok. 2026-12-20 oturum dökümü (`~/.claude/projects/-Users-yakupsaymez-projects-spendgate/fe622fdb-e33f-4890-b2f2-6bf6c538777a.jsonl`): kapı 17:20:24Z'de `git commit`'in pre-commit'i olarak başladı. Çıktı `| grep -E "Tests |Test Files|failed|error|skip|replay|built in"` ile süzüldüğü için düşen testin adı kayboldu. Bash aracının 600 s bildirimi 17:31:27.224Z'de geldi (beklenen 17:30:24Z); 17:31:50Z'de kapı bitmişti: `tests/budget.test.ts (7 tests | 1 failed) 557999ms`, 1560 geçti.
- 17:15–17:33Z arasında başka Claude oturumu ya da alt ajan olayı yok. Dış psql ya da başka bir süreç kayıtla dışlanamaz.
- `pmset -g log` (`var/reports/k23b/pmset-20261220-2015-2035.txt`): 20:21:41 (+03) "Clamshell Sleep … 2 secs"; **20:22:08 (17:22:08Z) "Entering Sleep state due to 'Clamshell Sleep' … 559 secs"**; **20:31:27 (17:31:27Z) DarkWake**; 20:31:57 yeniden uyku.
- P0001 (17:21:56Z) budget'tan değil, `tests/admin-events.test.ts` AC19.3'ün kasıtlı tetikleyicisinden gelir; bugünkü her koşuda da görülür.
- Bugünkü sıralarda budget, admin-events'ten 10,0 / 13,9 / 16,7 s sonra başlar (`run1-3.vitest.json`) → 20 Aralık'ta ≈17:22:06–13Z. Uyku 17:22:08Z'de başlar, 559 s sürer; budget'ın 558 s süresi ve uyanış anı kayıtla eşleşir.

Kör koşular (3), sıralı, `main` `a6110d6`: tam `npm run check` 3/3 exit 0 (132/126/128 s; 1646 geçti, 1 atlandı); budget dosyası 379/333/343 ms (`run1-3.log`, `summary.txt`).

Hedefli deneyler (2), `spendgate_test`, en çok 5 geçerli deneme:
- E1: başka bağlantı `budget_envelopes` üzerinde ACCESS SHARE tutarken yalnız `budget.test.ts` → `beforeAll` TRUNCATE kilit bekler (`e1-snapshot.txt`: AccessExclusiveLock granted=f), HookTimeout, 7 atlandı, 21 s. Farklı belirti.
- E2: başka bağlantı `pg_advisory_xact_lock(doc_sha:<"%PDF-replay invoice-1.pdf">)` tutarken → `budget.test.ts (7 tests | 1 failed) 15461ms`, AC4.1 TestTimeout, sorgu Lock/advisory bekler (`e2-snapshot.txt`). Şekil aynı, süre farklı.
- E3: tam `vitest run` ile eşzamanlı 6 `budget` koşusu → 6/6 yeşil. Tam koşuda yalnız `load-xml.test.ts` düştü: 3. yüklemede 401 (`e3-full-vitest.log:14`), çünkü eşzamanlı budget `beforeAll`'ı `sessions`'ı TRUNCATE etti. Yapay eşzamanlılık; ayrı tuhaflık değil.
- E4 (uyku benzetimi, SIGSTOP 60 s, `beforeAll` sırasında) → `budget.test.ts (7 tests | 7 skipped) 60118ms`, HookTimeout.
- **E5** (SIGSTOP 60 s, test sırasında) → **`budget.test.ts (7 tests | 1 failed) 60412ms`**, AC4.3 `TestTimeoutError` (`e5-vitest.log`). Mekanizma: süreç uyandığında vitest'in zaman aşımı birikmiş duvar saatiyle hemen düşer; dosya süresi donma süresini içerir.
- Geçersiz denemeler sayılmadı, kayıtları saklı: E1a (zsh `$P` sözcüklere bölünmedi, kilit tutulmadı), E4a/E5a (süreç donmadan bitmişti).

Sonuç: neden kapak uykusudur; kayıt eşleşir. O sırada `caffeinate -i` iddiası etkindi ve kapak uykusunu önlemedi. Kod bu koşulda "takılmaz" diyemez; AC23B.9 ürün sahibi kararıyla belgeyle kapanır (ADR-0018). Otomatik uyku tespiti #148 (`idea`).

## K23B.2 — #127 soğuk başlangıç

- Ölçüm: yukarıdaki üç tam kapı (pre-commit ile aynı komut, makine başka iş yapmıyorken). `tests/restore-offsite.test.ts` 6209/5797/5812 ms; ilk test (`offsite:fetch` + `age`) 1072/941/931 ms; sonraki spawn testleri 520–752 ms → soğuk başlangıç ≈ +250–400 ms; vitest sınırı 5000 ms.
- #127 penceresi: 2026-12-18 14:16:51Z–14:18:52Z (`e389eeac-8d6f-4791-81b9-649af3c97c63.jsonl`: commit çağrısı → `exit=1` sonucu; o koşuda dosya `9757ms`).
  - `pmset` (`pmset-20261218-1705-1725.txt`): uyku ya da DarkWake yok.
  - Reviewer alt ajanı 14:16:12Z'de bitmişti ve yalnız grep/git çalıştırdı; `npm run smoke` 14:12:58Z'de başlayıp 14:14:20Z'den önce bitmişti; arka plana alınmış iş yok.
  - #128'in eşzamanlı vitest olayı ayrı: oturum `2299326f`, gate-runner `npm run check` 13:31:46Z, reviewer vitest 13:33:40Z.
- Sonuç: soğuk başlangıç #127'yi açıklamaz; #127'nin nedeni kanıtlanmadı ve #138 ile aynı sınıf değil. Ürün sahibi kararı: test dosyasına dokunulmaz; AC23B.8 kanıtı dilimin sonunda son kodla ardışık üç tam kapıdır.

## Keşif bulguları (file:line, `a6110d6`)

- AC23B.1: `scripts/check-slice-preconditions.mjs:42` `/\*\*([GK]\d+[A-Z]?\.\d+)\*\*/g`, cevap regex'i `:49-51`. `**G17.1 (isteğe bağlı)**` biçimi kaçar (`docs/ROADMAP.md:148,194-196,254,272-273,292,317`); `**ID** (ek)` biçiminin gerçek örneği yok.
- AC23B.2: `scripts/check-boundaries.mjs:19-29` yasak specifier'lar, `:30-38` yasak metin; `src/domain` ve `src/contracts`'ta `randomUUID`, `getRandomValues`, `node:crypto` yok.
- AC23B.3: hiçbir yerde `GIT_*` temizlenmiyor; geçici depoda git çağıran testler env'i miras alır: `tests/check-skips.test.ts:235-246`, `tests/check-eval-tracked.test.ts:22,27`, `tests/guard-bash.test.ts:39-42`; betikler `scripts/check-skips.mjs:116`, `scripts/check-eval-tracked.mjs:14,26`. `vitest.config.ts:12-22` setupFiles yok. `.githooks/pre-commit:13` `exec npm run check`. Temizlenecek liste `git rev-parse --local-env-vars`: `GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_CONFIG GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT GIT_OBJECT_DIRECTORY GIT_DIR GIT_WORK_TREE GIT_IMPLICIT_WORK_TREE GIT_GRAFT_FILE GIT_INDEX_FILE GIT_NO_REPLACE_OBJECTS GIT_REPLACE_REF_BASE GIT_PREFIX GIT_SHALLOW_FILE GIT_COMMON_DIR`.
- AC23B.4–6: `scripts/handoff.mjs:84-96` ADR atıflarını basar, `Durum:` zincirini izlemez; `scripts/handoff/claude.mjs:26,57` `root` alan export'lar; `settings.local.json` ve `.claude/rules/` basılmaz. Zincir verisi `docs/adr/*:3-7` `- Durum: Kısmen değiştirildi (ADR-000N §…)`.
- AC23B.7: `scripts/secret-scan.mjs:89` alt sürecin stderr'inin 200 baytını hata mesajına koyar, `:219-222` basar.
- AC23B.10: `.github/workflows/ci.yml:12-25` `postgres:18` servisinde `credentials:` yok; `:95-100` giriş adımı `if: env.DOCKERHUB_TOKEN != ''` ile sessizce atlanabilir; son main koşusunda (`50840315546`) adım `skipped`.
- AC23B.11 (B4): taban ölçümü (yalnız `spendgate:smoke` ve `spendgate-ops:smoke` etiketleri silinerek):
  - `npm run smoke` 83 s OK, `pull access denied` yok (`var/reports/b4/baseline.log`); iki etiket ikişer kez derlenir (`scripts/smoke-offsite.mjs:18` `compose build`, sonra `scripts/smoke.mjs:142` `up --build`).
  - CI: 2026-12-16 `49831143725` smoke logu `:135` "Image spendgate:smoke Error pull access denied" var; slice 22 sonrası `50503610542`, `50839053677`, `50840315546` yok.
  - Livecheck (`--livecheck up --port 3250`, `--tls`/`--ops` yok, sonra `down`): `var/reports/b4/livecheck-up.log:5-6` "Image spendgate:smoke Pulling" → "Error pull access denied for spendgate, repository does not exist or may require 'docker login'". Belirti bugün yalnız livecheck yolunda (`scripts/smoke-livecheck.mjs:290`, önce build yok).
  - Livecheck varyantları (scratchpad klonu, `var/reports/b4/livecheck-v*-up.log`): v1 (hepsine build + `pull_policy: build`) denied 0, 17 s, `spendgate:smoke` 4 derleme; v2 (yalnız migrate/ops) denied 1, 23 s; v3 (migrate/ops `build`, api/seed `never`) denied 0, 11 s; **v4 (dört `:smoke` servisine `pull_policy: build`, build bölümü eklenmeden) denied 0, 12 s, uyarı yok**. Hepsinde healthz 200, down exit 0. Ürün sahibi kararı: v4, iki dosyada.
  - `up --dry-run --build` hatası "api is missing dependency migrate" açıklanamadı; yalnız dry-run ve scratch override'da görüldü (`var/reports/b4/dryrun-v4-smoke-scratch.log:59`); gerçek v4 koşusunda yok (`livecheck-v4-up.log`: migrate `:248` Started, seed-run `:353` Created).
  - Compose sürümü: yerel v5.5.0, CI v5.1.3 (`ci-50840315546-smoke.log:135`). PR CI smoke v4 ile kırmızıysa v3'e dönülür ve AC23B.11 metni AC23B.9 paketine girer (ürün sahibine sorularak).
- AC23B.12: `docker-compose.yml:174` `axllent/mailpit:latest`. `docker buildx imagetools inspect axllent/mailpit:v1.34.1` → `application/vnd.oci.image.index.v1+json`, Digest `sha256:1c0beb8db617aa61841cfcbb166529a6c246f606059038e3b0bf08d609fbfb3d` (linux/amd64 `4aaafd88…` içinde). Emsal caddy `docker-compose.yml:183`, `tests/tls-config.test.ts:59-61`.

## Satır bütçesi

`tests/smoke.test.ts` 306 satır → önce "CI (AC14.7)" bloğu (`:291-306`) yalnız taşımayla `tests/ci-workflow.test.ts`'e. Değişecek diğer dosyalar 300'ün altında: `scripts/check-slice-preconditions.mjs` 72, `scripts/check-boundaries.mjs` 208, `scripts/handoff.mjs` 169, `scripts/handoff/claude.mjs` 88, `scripts/secret-scan.mjs` 222, `tests/check-slice-preconditions.test.ts` 98, `tests/check-boundaries-purity.test.ts` 55, `tests/handoff.test.ts` 133, `tests/secret-scan.test.ts` 196, `tests/tls-config.test.ts` 97, `.github/workflows/ci.yml` 105, `docker-compose*.yml` 202/117/43, `vitest.config.ts` 24.

## Ürün sahibi kararları (2026-12-21)

- AC23B.9: belgeyle kapanır. ROADMAP metni yalnız "RUNBOOK uyku kayıtlarına bakma tarifini verir, CLAUDE.md kapak satırını yalnız metin olarak taşır, kod ve test değişmez" der; komut ve kalıp yalnız `docs/RUNBOOK.md`'de. Patch ADR-0018 ile aynı pakette; eleştirmenin temiz kopyasında denenmeden ürün sahibine gitmez.
- #144: biçim bulgusu çıktığı için v3 sonrasına kalır; ADR-0018'de ayrı madde (ADR-0017 §6 listesine eklenir); ROADMAP bu yüzden değişmez. Ölçüm ve karar #144 yorumunda.
- AC23B.8: test dosyasına dokunulmaz; kanıt son kodla ardışık üç tam kapı. #127 kapanış yorumu dürüst yazılır, kapatma ürün sahibinde.
- AC23B.11: v4.
- Lock_timeout ve süreli kapanış plandan çıkarıldı (neden kilit değil).

## Gözlenen tuhaflıklar

- **Üretim kabında `docker exec`:** keşifte mailpit sürümünü okumak için `docker exec spendgate-mailpit-1 /mailpit version` çalıştırıldı (ayrıca `docker inspect spendgate-mailpit-1`). Kapta bir süreç başlattı; durum değiştirmedi ama salt okunur değildi. Ürün sahibi talimatı: bundan sonra `spendgate-` ile başlayan kaplarda `exec`, `inspect`, `logs` dahil hiçbir komut çalıştırılmaz.
- zsh `$P`/`$C` değişkenlerini sözcüklere bölmez; iki keşif komutu bu yüzden boşa koştu (E1a ve ilk B4 denemesi). Sonraki komutlar `bash -c` ile.
- Son main CI koşusunda (`50840315546`) "Docker Hub login (#113)" adımı `skipped`; koşu, secret'ların gösterilmesinden önce başladı.
- **guard-bash göreli yolu proje köküne göre çözer, komuttaki `cd`'yi izlemez (#149):** scratchpad klonunda `cd <klon> && git checkout -q -- .` ve `cd <worktree> && echo … > docs/ac23b3-live.md` engellendi. Düzeltilmedi (ürün sahibi kararı: yalnız kayıt). Yerine `git stash -u` ve `Write` kullanıldı; `stash -u` klonun izlenmeyen `node_modules` symlink'ini de aldı, symlink yeniden kuruldu.
- **guard-bash biçimleyicinin yazma bayrağını görmez (#150):** C4'te `biome check --write` `tests/handoff.test.ts`'i yeniden biçimledi (yalnız biçim); dosya yazımı Edit/Write dışında oldu ve koruma geçirdi. Düzeltilmedi (ürün sahibi kararı: yalnız kayıt).
- **log-privacy port yarışı (#152):** C6'da AC23B.11 commit'inin tam kapısı `tests/log-privacy.test.ts` beforeAll'da `listen EADDRINUSE :::65348` ile düştü (`var/reports/23b/c6c-commit.log`). `freePort()` portu `127.0.0.1`'de deneyip bırakıyor, API `::`'da dinliyor. Değişiklikle ilgisiz; düzeltilmedi, commit yeniden denendi.
- RUNBOOK'a eklenen `pmset` teşhis tarifinin AC24.6 kapsamına girip girmediği Dilim 24'te sorulacak (#151, `idea`).
- Filtre 2'de bir kez daha zsh sözcük bölmeme hatası (`set -- $p`, CI log çekme) ve iki `sed -i` denemesi (ikincisi bir C4 komutuna kaçmış anlamsız bir parça; guard-bash ikisini de engelledi, düzenleme `Edit` ile yapıldı).
