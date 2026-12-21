# SpendGate — v3.0 Dilim Haritası

v1/v2: docs/archive/MILESTONES-v1-v2.md

| Dilim | Konu | Bitiş Kanıtı (Canlı Kontrol + CI) |
| :--- | :--- | :--- |
| 13A | Güncel kontrat (yalnız belge) | v1 metni arşivde bayt düzeyinde aynı; yeni `PRODUCT.md`'deki her kural makinece okunur bir ADR/AC referansı taşır; diff'te kod yok. |
| 13B | Süreç mekanizmaları | İzin listesinde olmayan atlanmış test `check`'i düşürür; ajanlar repoda; 18 kullanıcı skill'i projede kapalı; `/slice-finish` onay sormadan push etmez. |
| 14 | CI konteyner smoke testi + ilk kurulum E2E'si | CI'da build → compose up → healthz → ilk FINANCE girişi yeşil; boş veritabanından POSTED'a kadar E2E yeşil. |
| 15 | e-Fatura XML: ayrıştırma, güvenlik, yönlendirme, alıcı denetimi | Geçerli XML yapay zekâ çağrılmadan EXTRACTED; saldırgan XML ve izin listesi dışı her tip/vergi/para birimi karantinada. |
| 16 | e-Fatura XML: ETTN mükerrer, önizleme, ticari fatura uyarısı, kapı eşitliği | PDF ile XML birbirini engeller; XSLT hiçbir yerde çalışmaz; smoke testi XML ile uçtan uca onay akışını koşar. |
| 17 | Ayrıştırıcı değerlendirme düzeneği | Düzenek sentetik sette CI'da yeşil; rapor köken ve türe göre ayrı. Gerçek veri gelene kadar sağlayıcı seçilmez. |
| 18 | Onay dayanıklılığı (#33 + yedek onaycı) | Ölü e-posta ekranda görünür ve yeniden gönderilir; iki onaycıdan ilki karar verir, diğeri 410 alır. |
| 19 | Yönetim denetim izi ve geri alma (#22, #23) | Her yönetim işlemi silinemez kayıtta; pasif kullanıcı ve arşivli departman geri açılır. |
| 20 | Veri koruma | Loglarda TCKN/token taraması sıfır; saklama süresi ve sahipsiz dosya temizliği paylaşılan dosyayı silmez. |
| 21 | TLS ve yapılandırılmış log | Yerel ağdaki ikinci cihazdan HTTPS ile giriş; çerez `Secure`; düz HTTP'de oturum taşınmaz. |
| 22 | Zamanlanmış, şifreli, makine dışı yedek ve uyarılar | Yük altında alınan yedek S3 uyumlu depodan indirilip restore tatbikatını geçer; özel anahtar sunucuda yok. |
| 23 | e-Fatura imza doğrulaması (mali mühür) — park edilebilir | İçeriği değişmiş XML reddedilir; güvenilmeyen kök reddedilir. |
| 23B | Kapılar, testler ve CI | CI logunda `pull access denied` yok ve Docker Hub giriş adımı koştu; mailpit sürüm ve digest ile sabit; worktree'de pre-commit gerçek depoya dokunmaz; devir paketi ADR zincirini, `settings.local.json` durumunu ve `.claude/rules/`'u basar. |
| 23C | Şema ve işletim | İki ileri yönlü migration provadan geçer; `--livecheck up --tls --ops` canlı kontrolü onaylı; üretim yükseltmesi yalnız merge sonrası ve ürün sahibinin açık komutuyla. |
| 23D | Arayüz düzeltmeleri | Livecheck yığınında arayüz canlı kontrolü onaylı; e2e konsolunda DOM iç içelik uyarısı yok. |
| 24 | `v3.0.0` mührü: yükseltme ve geri dönüş tatbikatı | `~/spendgate-arsiv/` altındaki v2.0.0 yedeği v3'e kayıpsız yükselir; aynı yedek saklanan v2.0.0 imajıyla geri açılır. |
