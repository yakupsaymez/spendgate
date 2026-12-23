# ADR 0017 — v3.0.0 Mührü Öncesi Bakım: Dilim 23B, 23C ve 23D

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0018 §2)
- Durum: Kısmen değiştirildi (ADR-0019 §5)
- Durum: Kısmen değiştirildi (ADR-0020 §3)
- Durum: Kısmen değiştirildi (ADR-0021 §5, §6)
- Tarih: 2026-12-21

## Bağlam

Dilim 23 ile v3 kapsamındaki özellik dilimleri bitti; sırada `v3.0.0` mührü (Dilim 24) var. 21 Aralık'ta 75 açık issue vardır. Bir kısmı mührün güvencesine dokunur: yedek kabı denetimi (#130), CI'ın Docker Hub'a bağımlılığı (#113, #63), worktree'de pre-commit (#69), tam kapıda takılan test (#138). Bir kısmı yalnız kanıtla kapanabilir; çoğu mühürden sonraya kalabilir.

Bu işler tek dilime sığmaz. Kanıt türleri de farklıdır: kapı ve CI düzeltmeleri betik ve CI çıktısıyla, şema ve ops düzeltmeleri migration provası ve `--ops` canlı kontrolüyle, arayüz düzeltmeleri ASCII taslak ve arayüz canlı kontrolüyle kanıtlanır.

ADR-0001..0016 bu belgede açıkça değiştirilenler dışında aynen geçerlidir. Değiştirilen yer: ADR-0008 §1 (dilim listesi).

## Karar

1. **Dilim 23 ile 24 arasına 23B, 23C ve 23D girer.** Sıra `23 → 23B → 23C → 23D → 24`'tür. Bu madde ADR-0008 §1'deki dilim listesini (13A, 13B, 14–24) değiştirir; liste `docs/ROADMAP.md`'dedir.
2. **Bölme gerekçesi kanıt türüdür.**
   - 23B (kapılar, testler, CI): CI ve betik çıktısı.
   - 23C (şema ve ops): migration provası (ADR-0006) ve `npm run smoke -- --livecheck up --tls --ops` canlı kontrolü.
   - 23D (arayüz): Eşik v4 ASCII taslak ve arayüz canlı kontrolü.
3. **`v3.0.0` mühründen önce kapanacak issue'lar:** #130, #113, #63, #83, #121, #69, #138. Ürün sahibi kararıdır: liste 19 Aralık'ta önerildi, 21 Aralık'ta #69 ve #138 eklendi. Kapanacakları yer:
   - #113, #63, #69, #138 → Dilim 23B.
   - #130 → Dilim 23C.
   - #83 → Dilim 23D.
   - #121 → §4 (kanıtla).
4. **Kanıtla kapanacaklar** (kod değişmez):
   - #114: `.claude/skills/slice-merge/SKILL.md` 5. adım, yerel dal silinmiş olsa da `pull/<n>/head` ile merge commit'ini karşılaştırır.
   - #124: `docker-compose.livecheck.yml:16` `ALERT_SUBJECT_TAG: livecheck`.
   - #94: ADR-0012 §4'te bilinçli kabul edildi.
   - #121: `docs/RUNBOOK.md:63`; kabul edildi ve belgelendi.
5. **Dilim dışı yama:** #56, #51, #119, #82, #77, #128. Ajan hazırlar, ürün sahibi uygular; ayrı bir yama PR'ıdır, bu hazırlık PR'ından sonra ve 23B'den önce gelir.
6. **Geri kalan açık issue'lar v3 sonrasına kalır** (39): #19, #29, #37, #40, #41, #42, #43, #46, #47, #48, #49, #50, #52, #55, #58, #60, #61, #68, #71, #79, #80, #87, #90, #93, #95, #97, #98, #101, #102, #105, #110, #111, #117, #118, #120, #123, #126, #129, #135.
   - Karar bekliyor, Dilim 24 öncesi: #140.

## Reddedilen alternatifler

- **Tek 23B dilimi:** yaklaşık 24 AC, migration, iki ayrı canlı kontrol düzeni ve ASCII taslak tek oturumda bağlamın %60'ını aşar.
- **İkili bölme (23C ile 23D aynı oturumda):** migration provası ve `--ops` canlı kontrolü ile arayüz taslağı ve arayüz canlı kontrolü aynı oturuma girer; kanıt türleri karışır ve oturum yine sınırı aşar.

## Sonuçlar

- Dilim sayısı 13'ten 16'ya çıkar; `docs/ROADMAP.md` ve `docs/MILESTONES.md` değişikliği patch olarak ürün sahibince uygulanır.
- AC24.7'nin "AC13A–AC23" kapsamı 23B, 23C ve 23D'yi içerir.
