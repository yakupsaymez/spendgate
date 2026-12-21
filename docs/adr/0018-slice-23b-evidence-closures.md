# ADR 0018 — Dilim 23B: #138 Belgeyle Kapanır, #144 v3 Sonrasına Kalır

- Durum: Accepted
- Tarih: 2026-12-21

## Bağlam

ADR-0017 §3, #138'i (tam kapıda `tests/budget.test.ts` takılması) mühürden önce kapanacaklar arasına koyar ve Dilim 23B'ye verir. `docs/ROADMAP.md`'deki AC23B.9 kapanışı bir kod düzeltmesi ve regresyon testi olarak yazar: "neden düzeltilir … aynı koşulda takılmaz ve bu bir regresyon testiyle kanıtlanır".

K23B.1 ölçümü nedeni buldu (`docs/discovery/slice-23b.md`, kanıt `var/reports/k23b/`). Takılma bir kod hatası değildir; makinenin tam kapı sırasındaki kapak uykusudur:

- `pmset -g log`: 2026-12-20 17:22:08Z `Clamshell Sleep … 559 secs`, 17:31:27Z `DarkWake`.
- Takılan koşuda `budget.test.ts` 557999 ms sürdü; Bash zaman aşımı bildirimi uyanışla aynı saniyededir.
- Uyku benzetimi (SIGSTOP 60 s) aynı belirtiyi üretir: test sırasında `TestTimeout`, `beforeAll` sırasında `HookTimeout`; dosya süresi donma süresini içerir.
- Kilit hipotezi neden değildir; kör tekrarlar 3/3 yeşildir.

Vitest süreleri duvar saatiyle sayar. Uyku testin içinden önlenemez; süreyi uzatmak ya da kilit zaman aşımı eklemek nedeni gidermez, yalnız belirtiyi saklar.

Ayrıca #144 (350 satır sınırı `scripts/` ve `.claude/hooks/`'u saymıyor) 23B keşfinde ölçüldü: 37 dosyanın hiçbiri 350 satırı aşmıyor; `biome check .claude/` 0 dosya denetliyor, kapsam genişletilince 1 biçim bulgusu çıkıyor (`guard-bash-interp.mjs`). Ölçüm #144 yorumundadır.

ADR-0001..0017 bu belgede açıkça değiştirilenler dışında aynen geçerlidir. Değiştirilen yer: ADR-0017 §6 (v3 sonrasına kalan issue listesi).

## Karar

1. **AC23B.9 belgeyle kapanır; kod ve test değişmez.** `docs/RUNBOOK.md`, açıklanamayan süre ya da zaman aşımında koşu penceresinin uyku kayıtlarına bakma tarifini taşır. `CLAUDE.md`, kapı koşarken kapağın kapatılmayacağını ve `caffeinate -i`'nin kapak uykusunu önlemediğini yalnız metin olarak taşır. AC23B.9'un `docs/ROADMAP.md` metni buna göre yeniden yazılır (patch ürün sahibince uygulanır). Otomatik uyku tespiti mühür kapsamı dışında bir fikirdir (#148).
2. **#144 v3 sonrasına kalır.** ADR-0017 §6 listesine #144 eklenir; liste 40 issue olur. Ürün sahibi kararıdır (2026-12-21). `docs/ROADMAP.md` bu madde yüzünden değişmez.

## Reddedilen alternatifler

- **Regresyon testi:** uyku test sürecinin dışındadır; bir test uykuyu ancak benzetir (SIGSTOP), bu da vitest'in zaman aşımı davranışını sınar, projenin kodunu değil.
- **Süre artırma ya da `lock_timeout`:** neden kilit ya da yavaşlık değildir; ikisi de yalnız belirtiyi değiştirir ve yan etkileri kanıtlanmamıştır.
- **#144'ü 23B'de kapatmak:** bugün sınırı aşan dosya yok; kapsamı genişletmek `.claude/hooks/`'ta biçim değişikliği ister ve o yol ajan için kilitlidir.

## Sonuçlar

- #138 kodsuz kapanır; aynı belirti yeniden görülürse önce RUNBOOK tarifi uygulanır.
- `v3.0.0` öncesi kapanacaklar listesi (ADR-0017 §3) değişmez.
- AC24.7'nin denetimi AC23B.9'u belge AC'si olarak görür; AC başına test istemez.
