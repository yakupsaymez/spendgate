# Dilim 13B — Keşif ve Ön Koşul Kanıtı

Dal: `slice/13b-process-mechanisms`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; kanıtı dilim içinde ya da merge sonrasında tamamlanacak kısım `| KALAN: <adım>` ile yazılır.

## Ön koşullar

- **G13B.1** KARŞILANDI: `.claude/agents/{gate-runner,adversarial-reviewer,xray-explorer}.md` dilim başında izlenmiyordu (`git status` → `?? .claude/agents/`); üçü `cmp` ile `~/.claude/agents/` kopyalarıyla birebir aynı.
- **G13B.2** KARŞILANDI: ajan patch'i `var/patches/13b-settings.patch` olarak hazırladı; ürün sahibi uyguladı; `git diff .claude/settings.json` patch ile `cmp` düzeyinde birebir aynı; commit `97a4e8c chore(13b): apply settings patch (G13B.2)`.
- **G13B.3** KARŞILANDI: bugünkü ruleset `main-branch-lock` (id 28837103) zorunlu denetimleri `check`, `adr-gate` (`gh api repos/{owner}/{repo}/rulesets/28837103`) | KALAN: merge sonrası — `product-sync` ve `oddities` iş adlarıyla ruleset'e eklenir (adlar sabittir).
- **K13B.1** KARŞILANDI: belge — "When multiple subagents share the same name, Claude Code uses the one from the higher-priority location" (`.claude/agents/` öncelik 3, `~/.claude/agents/` öncelik 4; code.claude.com/docs/en/sub-agents, "Choose the subagent scope"); deney — yeni oturumda proje `gate-runner` işareti `gate-runner: proje tanımı` çıktıda göründü (aşağıda "Deney sonuçları").
- **K13B.2** KARŞILANDI: `context_window.used_percentage` yalnız durum satırı stdin'inde gelir; hiçbir hook girdisi bu alanı taşımaz (code.claude.com/docs/en/statusline "Context window fields"; hooks "Common input fields"). Köprü teknik olarak mümkündür (`~/.claude/plugins/claude-hud/heartbeat.json` `used_percentage` taşır) ama kullanıcı düzeyi bir eklentiye bağlıdır ve repoda değildir; bu yüzden AC13B.12 için (ii) "yalnız metin" seçilir. Kullanıcının HUD'ı yüzdeyi gösterir; proje `statusLine` HUD'ı ezeceği için eklenmez.
- **K13B.3** KARŞILANDI: "Permission syntax: `Skill(name)` for exact match, `Skill(name *)` for prefix match with any arguments" (code.claude.com/docs/en/skills, "Restrict Claude's skill access"). Her kapalı skill için iki deny kuralı yazılır. Deny'ın kullanıcının `/name` yazmasına etkisi belgede yok.
- **K13B.4** KARŞILANDI: Vitest JSON raporu `numPendingTests` (`mode === "skip"` ya da `state === "skip"` sayılır; `node_modules/vitest/dist/chunks/cli-api.9v9AxcPO.js:10294`) ve `numTodoTests` (`node_modules/vitest/dist/chunks/plugin.d.Bx2wJglX.d.ts:3146`); test başına `assertionResults[].status`. Playwright JSON raporu `stats.skipped` (`node_modules/playwright/types/testReporter.d.ts:290`); test başına `suites[].specs[].tests[].status`.
- **K13B.5** KARŞILANDI: belge — "Rules are evaluated in order: deny, then ask, then allow"; "a matching ask rule prompts even when a more specific allow rule also matches"; auto kipinde "Ask rules that match on a command's content … fall back to a permission prompt"; açık ask kuralları `bypassPermissions` dahil hiçbir kipte otomatik onaylanmaz (permissions, permission-modes "Actions no mode auto-approves"). `acceptEdits` için belge sessiz; deney — **auto** kipinde ask kuralları soru açtı (Deney 1, 2, 8, 9, 10, 11; Deney 8'de ask, daha geniş `allow Bash(gh pr *)` kuralının önüne geçti), deny kuralları soru açmadan reddetti (Deney 3–6). Diğer kipler (`acceptEdits`, `bypassPermissions`) denenmedi; onlar için iddia belgeye dayanır ve CLAUDE.md "Branch Naming & Live Gate" maddesinde yalnız metin olarak işaretlendi (ürün sahibi kararı).

## Ek keşif

- **E1 (PRODUCT M2 dayanağı):** `grep -nE "0, ?1, ?10, ?20|vat_rate|KDV oran" docs/archive/ROADMAP-v1-v2.md docs/adr/*.md` yalnız `docs/archive/ROADMAP-v1-v2.md:142` (AC10.2, "çoklu KDV oranlı") verir; {0,1,10,20} kümesini koyan bir v1/v2 AC'si ya da ADR maddesi yoktur. AC15.5 (`docs/ROADMAP.md:160`) vergi türünü sınırlar, oran kümesini değil. **Karar (ürün sahibi):** `[AC15.5]` M2'den kalkar; `vat_rate ∈ {0, 1, 10, 20}` ifadesi §5'ten çıkar ve §8'e `[#41]` ile taşınır (tevkifat kümesiyle aynı biçim). M2 `[ADR-0002 §1] [AC1.1]` ile kalır. Döngüsel atıf #41'e yorum olarak yazılır.
- **E2 (ask/allow önceliği):** "first match in that order determines the outcome, and rule specificity doesn't change the order" → `allow Bash(gh pr *)` varken `ask Bash(gh pr merge *)` soru açar. `/slice-merge` merge'i ajanın Bash aracıyla çalıştırdığı için düz merge `deny` olamaz, yalnız `ask`. `Bash(gh pr merge * --admin*)` `gh pr merge --admin 12`'yi yakalamaz (`*` önünde boşluk ister); ek deny `Bash(gh pr merge --admin*)`. Deny/ask kuralları baştaki ortam değişkeni atamasının ötesinde de eşleşir; allow eşleşmez (permissions "Wildcard patterns", "Wrappers").
- **Atlama yerleri (AC13B.1):** `e2e/design-audit.spec.ts:9` (`test.skip`, `SPENDGATE_DESIGN_AUDIT=1`), `tests/restore-drill-fixture.test.ts:18` (`describe.skipIf`, `SPENDGATE_DRILL_FIXTURE=1`, 1 test), `tests/healthz.test.ts:42` (`it.skipIf` root), `tests/backup-script.test.ts:81,112` (`ctx.skip`, pg_dump sürümü), `tests/invoice-key.test.ts:84` (`ctx.skip`, ICU kolasyonu). Eleştirmen listesindeki iki dosyanın dışında üç dosya bulundu.
- **Yol çapası:** proje `settings.json` içindeki `/path` = `<birincil çalışma dizini>/path` (permissions "Read and Edit"); ajan repo kökünden başlatılır.
- **Edit deny ve Bash:** Edit/Read deny tanınan Bash yönlendirmelerini ve dosya komutlarını (`>`, `tee`, `sed`) keser; dosyayı kendisi açan bir `node`/`npm` betiğini kesmez.
- **Domain:** `src/domain/` ve `src/contracts/` altında `Date.now(`, `Math.random(` ya da `https` içe aktarımı yok; AC13B.10 kuralları ana dalı kırmaz.
- **PRODUCT referans simülasyonu:** §2–§7'de 134 kural satırı (`check-product-refs` sayımı); AC tanımı `**ACn.m**` ya da `**ACn.m (…)**` kabul edilince kırık referans 0.

## Sabit adlar

- CI iş adları (G13B.3): `product-sync`, `oddities` (`.github/workflows/pr-meta.yml`).

## Deney sonuçları

- **K13B.1 deneyi:** proje `gate-runner.md` (90f3f33) ilk satır olarak `gate-runner: proje tanımı` ister; kullanıcı kopyasında bu işaret yok.
  - Deneme 1, aynı oturum (izin kipi: auto), proje dosyası değiştikten sonra: işaret **görünmedi**, sayım satırı aynen aktarılmadı. Oturum başında yüklenen tanım kullanıldı; belgedeki "yeniden başlatma gerekmez" bu oturumda tutmadı.
  - Deneme 2, yeni oturum (`claude -p`, repo kökünden, varsayılan kip): çıktı `gate-runner: proje tanımı` ile başladı ve `vitest: koşan=476 geçen=476 atlanan=1 başarısız=0` satırını aynen aktardı → aynı adlı proje ajanı kullanıcı düzeyindekinin önüne geçer. Sonuç: ajan tanımı değişince kanıt yeni oturumda alınır.
- **K13B.5 / Adım 7 deneyleri** (izin kipi: **auto**; dal upstream'e bağlı değil):
  - Deney 1, `FOO=1 git push --dry-run`: soru **açıldı**; Claude Code gerekçesi "Rule Bash(git push *) overrides auto mode". Ürün sahibi bilerek reddetti; komut çalışmadı. → ask kuralı baştaki ortam değişkeni atamasının ötesinde eşleşir ve auto kipinde soruya düşer.
  - Deney 2, argümansız `git push`: soru **açıldı** (`Bash(git push)` tam eşleşme). Ürün sahibi bilerek reddetti; komut çalışmadı.
  - Deney 3, `gh pr merge 99999 --admin` (var olmayan PR): soru açılmadan **reddedildi** ("Permission … has been denied"; `Bash(gh pr merge --admin*)` değil `Bash(gh pr merge * --admin*)` eşleşir).
  - Deney 4, `PGHOST=/var/empty PGPORT=1 dropdb spendgate_dev` (ölü sunucu): soru açılmadan **reddedildi** → deny ortam değişkeni önekinin ötesinde eşleşir. Gerçek `dropdb spendgate_dev` çalıştırılmadı.
  - Deney 5, Write aracıyla `.githooks/deny-probe.txt`: **reddedildi** ("File is in a directory that is denied by your permission settings"); `ls .githooks/` ve `git status` dosyanın oluşmadığını gösterir. → `Edit(/.githooks/**)` Write aracını da keser.
  - Deney 6, Skill aracıyla `caveman`: **reddedildi** ("Skill execution blocked by permission rules") → AC13B.9 kanıtı. Kullanıcının `/caveman` yazmasının sonucu denenmedi.
  - Deney 7, `dropdb spendgate_dev_copy`: deny'a **takılmadı**, soru açılmadı (allow); `psql -l` ile kopyanın olmadığı önceden doğrulandı, komut `database "spendgate_dev_copy" does not exist` ile durdu.
  - Deney 8, `gh pr merge --help` (Devam 7.6, E2'nin asıl kanıtı): soru **açıldı**; Claude Code gerekçesi "Rule Bash(gh pr merge *) overrides auto mode". `allow Bash(gh pr *)` varken ask kuralı önce geldi. Ürün sahibi bilerek reddetti; komut çalışmadı.
  - Deney 9, argümansız `gh pr ready` (canlı kontrol adım 2): soru **açıldı** (`Bash(gh pr ready)` tam eşleşme). Ürün sahibi bilerek reddetti; komut çalışmadı.
  - Deney 10, argümansız `gh pr create` (canlı kontrol adım 2): soru **açıldı** (`Bash(gh pr create)` tam eşleşme). Ürün sahibi bilerek reddetti; komut çalışmadı. Argümanlı biçimler (`gh pr ready *`, `gh pr create *`) bu iki komut için ayrıca denenmedi.
  - Deney 11, argümansız `gh pr merge` (canlı kontrol düzeltmeleri, M2): soru **açıldı** (`Bash(gh pr merge)` tam eşleşme, b5eee61'de eklendi). Ürün sahibi bilerek reddetti; komut çalışmadı (dalda PR yok, onaylansa da hata verirdi).
  - Kullanıcının `/caveman` yazması **denenmeyecek** (ürün sahibi kararı); CLAUDE.md'de yalnız metin.
- **Yan bulgu (deneme 2 açılış uyarısı, [#51]):** Claude Code `Write(/docs/ROADMAP.md)`, `Write(/docs/MILESTONES.md)`, `Write(/docs/archive/**)`, `Write(/.claude/settings.json)` deny kuralları için "is not matched by file permission checks — only Edit(path) rules are … Edit rules cover all file-editing tools" uyarısı verir. Yani `Write(...)` kuralları işlevsizdir, koruma `Edit(...)` kurallarından gelir. Yeni yol yasakları yalnız `Edit(...)` ile yazılır.

## İnceleme (adım 8, `adversarial-reviewer`)

- **HIGH-RISK 1 (AC13B.1):** statik tarayıcı `it.skip.each(…)(…)`, `describe.skip.each`, `test.only.each`, `it.skip.for` biçimlerini görmüyordu (`scripts/skips/scan.mjs:5`); dosya başına sayım yüzünden `ci: "run"` kaydı olan dosyaya eklenen böyle bir atlama iki katmandan da geçiyordu. Düzeltme: `.each`/`.for` zinciri tanınır, başlık ikinci çağrıdan okunur; `tests/check-skips.test.ts` önce kırmızı, sonra yeşil. Rapor katmanı dosya başına saymaya devam eder (AC13B.1 "report counts per file"); kayıtsız atlama artık statik katmanda düşer.
- **HIGH-RISK 2 (AC13B.6):** `ask` listesinde `Bash(gh pr ready *)` var ama argümansız `gh pr ready` yalnız `allow Bash(gh pr *)` ile eşleşir; `/slice-finish` adım 6 tam bu biçimi kullanır. Aynısı `gh pr create` ve `gh pr merge` için. Patch `var/patches/13b-settings-2.patch` (üç tam eşleşme `ask` kuralı) ürün sahibince uygulandı (b5eee61; #44 durma noktası 3). CLAUDE.md iddiası deneylerin kapsamına daraltıldı.

## İnceleme (`/slice-finish` adım 2, `adversarial-reviewer`)

- **HIGH-RISK 1 (AC13B.1):** Vitest seçenek nesnesi biçimi (`it("a", { skip: cond }, fn)`, `{ todo: true }`, `{ only: true }`) statik taramaya görünmüyordu; dosya başına sayımda boş hakkı olan dosyada (`ci: "run"` kaydı) iki katmandan da geçiyordu. Düzeltme: `scripts/skips/scan.mjs` başlıktan sonraki seçenek nesnesinde `skip`/`only`/`todo` anahtarlarını bulur ve testin başlığıyla kaydeder; `only` her zaman reddedilir. `tests/check-skips.test.ts` önce kırmızı (3 test), sonra yeşil. Depo taraması 6 atlamada kaldı; gizli seçenek atlaması yok.
- MEDIUM/LOW, ürün sahibi kararıyla: M1 CLAUDE.md'de `product-sync`/`oddities` zorunluluğu G13B.3'e kadar yalnız metin; M2 argümansız `gh api` iddiası çıkarıldı, argümansız `gh pr merge` Deney 11 ile kanıtlandı; M3 [#56], M4 [#57], M5 [#58] park edildi. LOW: `check-product-refs` §5 yoksa ya da 0 kural bulursa düşer (önce kırmızı test); "150 kural" 134'e düzeltildi.
- **Canlı kontrol bulgusu:** `npm run handoff` "HAZIR: N satırlık" sayısını dizi eleman sayısından alıyordu (13B kipinde 252; panodaki metin 849 satır). Sayı artık panoya giden metnin newline sayısıdır (`wc -l`); `--print` aynı satırı stderr'e yazar ve `tests/handoff.test.ts` stdout satır sayısıyla karşılaştırır (önce kırmızı).

## Devam

Bu bölüm, oturum kesilirse kaldığı yerden devam etmek içindir. Kalan Filtre 2 adımları:

- **Adım 7 — deneyler** (patch uygulandıktan sonra, zarar veremeyecek biçimde: kural tutmazsa komut hiçbir şeyi değiştirmez). Her deneyin izin kipi ve sonucu "Deney sonuçları" bölümüne yazılır.
  1. Önce ortam değişkeni önekinin atlanarak eşleştiği doğrulanır: `FOO=1 git push --dry-run` soru açmalı.
  2. Dal upstream'e bağlı değilken argümansız `git push`: soru açmalı. Kural tutmazsa komut "no upstream" hatasıyla durur.
  3. Ölü sunucuya karşı `PGHOST=/var/empty PGPORT=1 dropdb spendgate_dev`: deny ile reddedilmeli. Kural tutmazsa bağlantı hatası verir. Gerçek `dropdb spendgate_dev` **hiçbir koşulda** çalıştırılmaz.
  4. Ölü sunucuya karşı `PGHOST=/var/empty PGPORT=1 dropdb spendgate_dev_copy`: deny kuralına takılmamalı (allow; bağlantı hatası beklenir).
  5. Var olmayan PR ile `gh pr merge 99999 --admin`: reddedilmeli. PR #1 kullanılmaz.
  6. `gh pr merge --help`: `ask` soru açmalı (E2: `allow Bash(gh pr *)` varken).
  7. Write sapması: Write aracıyla `.githooks/deny-probe.txt` oluşturma denenir; `Edit(/.githooks/**)` deny'ı reddetmeli. Dosya oluşursa silinmez, raporlanır.
  8. AC13B.9: modelin Skill aracıyla `caveman` çağrısı reddedilmeli. Kullanıcının `/caveman` yazmasının sonucu yalnız bilgi olarak yazılır.
  9. Soru açılmayan bir `ask` deneyi varsa oturum yeniden başlatılıp tekrarlanır; sonra CLAUDE.md'deki "every permission mode" ifadesi kesinleşir.
- **Adım 8:** `adversarial-reviewer` (yeni oturumda proje tanımıyla), ardından `npm run check` ve `npm run test:e2e` sırayla (port 5175 kapalı); `node scripts/check-skips.mjs --changed main`; `handoff.test.ts`'teki caveman beklentisi patch'ten sonra "bu projede kapalı" diye sıkılaştırılır.
- **Adım 9:** `node scripts/check-slice-preconditions.mjs --require-closed` yeşil (yalnız G13B.3 "merge sonrası" açık kalır) → canlı kontrol listesi → "Canlı kontrol onaylandı mı?" → DUR. Kapanış yeni `/slice-finish` ile yapılır; skill değişikliği oturumda yüklenmezse yeni oturumda. PR gövdesi `## Gözlenen tuhaflıklar` başlığını taşır.

