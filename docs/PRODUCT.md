# SpendGate — Ürün Şartnamesi (v1.0)

> Çelişkide üstteki kazanır: `src/contracts/` + `src/db/schema.ts` + `drizzle/` > `docs/adr/` > bu dosya.

## 1. Problem

B2B şirketlerde tedarikçi faturaları muhasebeye ve ödemeye bütçe kontrolü, mükerrer kontrolü ve izlenebilir onay olmadan gider.
Sonuç: çifte ödeme, aşılan departman bütçeleri, AI/OCR okuma hatalarının deftere sızması ve zayıf denetim izi.
SpendGate, belgeyi ödemeden önce durduran bir **finansal güvenlik kapısı** ve satır kilitli bir **departman bütçe defteri**dir.

## 2. Aktörler

| Aktör | Kimlik | Yetki |
|---|---|---|
| OPERATOR | Yerel oturum (HTTP-only session cookie) | Belge yükler, karantinayı düzeltir, DISCARDED yapar, onaya sunar |
| FINANCE | Yerel oturum | Aylık zarf limitlerini belirler, POSTED kaydı REVERSED eder |
| APPROVER | Hesap yok; tek kullanımlık, süreli link | Departmanına atanmış tek kişi; yalnız APPROVE / REJECT |
| SYSTEM | Arka plan işi | AI ayrıştırmayı tetikler, SLA süre aşımı taraması yapar |
| LLM | `LLMExtractorPort` arkasında | Güvenilmeyen veri üretir; hiçbir karar vermez |

- OPERATOR ve FINANCE kullanıcıları seed edilir; kayıt/davet akışı yoktur.
- Rol yalnızca sunucu tarafı oturum kaydından okunur. İstemciden gelen rol/kimlik header'ı (ör. `x-role`) yasaktır.

## 3. Varlıklar

| Varlık | Özü |
|---|---|
| `users` | email, `password_hash` (scrypt), `role` (OPERATOR \| FINANCE) |
| `sessions` | rastgele oturum kimliği, `user_id`, `expires_at` |
| `departments` | ad, `approver_email` (tek onaycı) |
| `budget_envelopes` | (`department_id`, `period` = `YYYY-MM`) tekil, `limit_minor` |
| `documents` | `status`, `quarantine_reason`, `supplier_tax_id`, `invoice_no_normalized`, `invoice_date`, `department_id`, başlık `net_minor` / `vat_minor` / `gross_minor`, `manually_corrected`, `uploaded_by` |
| `document_lines` | `quantity_milli`, `unit_price_minor`, `discount_minor`, `vat_rate`, hesaplanan `net_minor` / `vat_minor` + AI'ın okuduğu değerler |
| `reservations` | `document_id`, `envelope_id`, `amount_minor`, `released_at`, `release_reason` (APPROVED \| REJECTED \| EXPIRED) |
| `approval_tokens` | `token_hash`, `reservation_id`, `expires_at`, `consumed_at` |
| `outbox_messages` | `kind` = APPROVAL_LINK, alıcı, içerik; gönderim yok |
| `ledger_entries` | `envelope_id`, `document_id`, `amount_minor` (±), `kind` (POSTING \| REVERSAL), `reverses_entry_id`, `actor_id`, `reason` |
| `audit_events` | yalnız ekleme: belge, aktör, olay, `before` / `after` |

## 4. Durum Makinesi

Durumlar: `UPLOADED`, `EXTRACTED`, `QUARANTINED`, `RESERVED`, `POSTED`, `REJECTED`, `EXPIRED`, `REVERSED`, `DISCARDED`.
Terminal durumlar: `REJECTED`, `REVERSED`, `DISCARDED`.
Karantina sebepleri ve öncelik sırası: `PARSE_FAILED` > `UNSUPPORTED_CONTENT` > `ARITHMETIC_MISMATCH` > `DUPLICATE_CONFLICT`.

| # | Kaynak | Olay | Koşul | Hedef | Yan etki | Aktör |
|---|---|---|---|---|---|---|
| 1 | UPLOADED | EXTRACTION_FAILED | Zaman aşımı, şema hatası, refusal, `max_tokens` | QUARANTINED (PARSE_FAILED) | audit | SYSTEM |
| 2 | UPLOADED | EXTRACTION_SUCCEEDED | TRY dışı, tevkifat, belge altı iskonto, desteklenmeyen KDV oranı | QUARANTINED (UNSUPPORTED_CONTENT) | audit | SYSTEM |
| 3 | UPLOADED | EXTRACTION_SUCCEEDED | Tolerans dışı aritmetik fark | QUARANTINED (ARITHMETIC_MISMATCH) | audit | SYSTEM |
| 4 | UPLOADED | EXTRACTION_SUCCEEDED | Mükerrer anahtarı başka canlı belgede | QUARANTINED (DUPLICATE_CONFLICT) | audit | SYSTEM |
| 5 | UPLOADED | EXTRACTION_SUCCEEDED | Tüm kontroller geçti | EXTRACTED | anahtar meşgul edilir | SYSTEM |
| 6 | QUARANTINED (ARITHMETIC_MISMATCH \| DUPLICATE_CONFLICT) | CORRECT | Yeniden doğrulama geçti | EXTRACTED | alan bazlı audit, `manually_corrected = true` | OPERATOR |
| 7 | QUARANTINED (ARITHMETIC_MISMATCH \| DUPLICATE_CONFLICT) | CORRECT | Yeniden doğrulama kaldı | QUARANTINED (ARITHMETIC_MISMATCH \| DUPLICATE_CONFLICT) | alan bazlı audit | OPERATOR |
| 8 | QUARANTINED | DISCARD | — | DISCARDED | audit | OPERATOR |
| 9 | EXTRACTED | SUBMIT | Zarf var ve kullanılabilir ≥ `net_minor` (kilit altında) | RESERVED | reservation + token + outbox | OPERATOR |
| 10 | EXTRACTED | SUBMIT | Zarf yok / bütçe yetersiz | EXTRACTED (409) | yok | OPERATOR |
| 11 | EXTRACTED | DISCARD | — | DISCARDED | anahtar serbest | OPERATOR |
| 12 | RESERVED | APPROVE | Token geçerli, tüketilmemiş, `now < expires_at` | POSTED | token tüketilir, reservation APPROVED, ledger `+net` | APPROVER |
| 13 | RESERVED | REJECT | 12 ile aynı | REJECTED | token tüketilir, reservation REJECTED, anahtar serbest | APPROVER |
| 14 | RESERVED | EXPIRE | `now ≥ expires_at` | EXPIRED | reservation EXPIRED, token geçersiz | SYSTEM |
| 15 | EXPIRED | SUBMIT | 9 ile aynı | RESERVED | yeni reservation + yeni token | OPERATOR |
| 16 | EXPIRED | DISCARD | — | DISCARDED | anahtar serbest | OPERATOR |
| 17 | POSTED | REVERSE | FINANCE, gerekçe dolu, ilk ters kayıt | REVERSED | ledger `−net` (`reverses_entry_id`), anahtar serbest | FINANCE |

- Tabloda olmayan her geçiş domain'de reddedilir (HTTP 409).
- PARSE_FAILED ve UNSUPPORTED_CONTENT belgelerde CORRECT yoktur (409); tek çıkış DISCARD'dır (satır 8).
- EXTRACTED belgenin alanları donmuştur. Değişiklik gerekiyorsa belge DISCARDED yapılıp yeniden yüklenir.

## 5. Değişmez İş Kuralları

### Para (M)
- **M1** Tüm tutarlar TRY ve tam sayı kuruştur (`*_minor`, DB `bigint`). Float ile para hesabı yasaktır.
- **M2** Satır hesabı tam sayı aritmetiğiyle yapılır, yuvarlama half-up'tır:
  - `gross = roundHalfUp(quantity_milli × unit_price_minor / 1000)`
  - `net = gross − discount_minor` (≥ 0)
  - `vat = roundHalfUp(net × vat_rate / 100)`, `vat_rate ∈ {0, 1, 10, 20}`
- **M3** Tolerans (herhangi biri aşılırsa ARITHMETIC_MISMATCH):
  - Satır KDV'si: okunan değer ile M2'ye göre hesaplanan değer arasında en fazla ±1 kuruş.
  - Kalem toplamları ↔ başlık: hesaplanan satır net toplamı ile başlık `net_minor`, hesaplanan satır KDV toplamı ile başlık `vat_minor` arasında en fazla satır sayısı kadar kuruş.
  - Başlık içi: `net_minor + vat_minor == gross_minor`, **0 kuruş tolerans**.
- **M4** Doğrulamadan geçen başlık `net_minor` değeri bütçe, rezervasyon ve defter için tek esas tutardır. Satır toplamları yalnız tutarlılık kontrolü içindir.
- **M5** Bütçeden bloke edilen tutar belgenin KDV hariç `net_minor` değeridir.

### Mükerrer (D)
- **D1** Anahtar: `supplier_tax_id` (10 haneli VKN veya 11 haneli TCKN) + `invoice_no_normalized` (boşluk ve tire silinir, locale bağımsız büyük harf).
- **D2** Anahtarı yalnız `EXTRACTED`, `RESERVED`, `EXPIRED` ve `POSTED` belgeler tutar. DB'de partial unique index ile garanti edilir.
- **D3** DUPLICATE_CONFLICT'e düşen belgede operatörün iki seçeneği vardır:
  - Gerçek mükerrerse belgeyi DISCARDED yapar.
  - AI VKN'yi veya fatura numarasını yanlış okuduysa alanı düzeltir; düzeltme audit'e yazılır ve belge yeniden doğrulanır.
  - Bu iki yol dışında override yoktur.

### Karantina ve AI sınırı (Q)
- **Q1** Elle alan düzeltme yalnız ARITHMETIC_MISMATCH ve DUPLICATE_CONFLICT sebepli QUARANTINED belgelerde açıktır. PARSE_FAILED ve UNSUPPORTED_CONTENT belgeler yalnız DISCARDED yapılabilir. Her alan değişikliği eski/yeni değer, aktör ve zamanla audit'e yazılır. Düzeltmeden sonra doğrulama baştan çalışır.
- **Q2** Onaycı `manually_corrected` işaretini ve düzeltme geçmişini görür.
- **Q3** LLM çıktısı güvenilmez veridir. Önce Zod şemasından, sonra domain aritmetik ve mükerrer kontrolünden geçer. Bütçeye ancak bir insanın SUBMIT işlemiyle dokunur.

### Bütçe zarfı (E)
- **E1** Her departman ve takvim ayı (Europe/Istanbul) için bir zarf vardır. Belge, `invoice_date` hangi aya düşüyorsa o ayın zarfından bloke eder. Zarf yoksa `409 ENVELOPE_NOT_FOUND` döner.
  - `department_id` yükleme sırasında OPERATOR tarafından seçilir; AI çıkarmaz. Yalnız Q1'deki düzeltilebilir karantina durumlarında değiştirilebilir, EXTRACTED'de diğer alanlar gibi donar.
- **E2** Kilitli değişmez:
  - `available = limit_minor − active_reserved_minor − net_ledger_minor ≥ 0`
  - `active_reserved_minor = SUM(reservations.amount_minor WHERE released_at IS NULL)`
  - `net_ledger_minor = SUM(ledger_entries.amount_minor)`: POSTING pozitif + REVERSAL negatif.
- **E3** SUBMIT, APPROVE, REJECT, EXPIRE, REVERSE ve limit değişikliği tek transaction'da çalışır ve önce zarf satırını `SELECT ... FOR UPDATE` ile kilitler.
- **E4** Bütçe yetersizse `409 INSUFFICIENT_BUDGET` döner, belge EXTRACTED kalır. Aşım yolu yoktur.
- **E5** FINANCE limiti `active_reserved_minor + net_ledger_minor` değerinin altına indiremez.

### Onay ve SLA (A)
- **A1** Token 32 bayt rastgeledir. DB'de yalnız SHA-256 hash'i saklanır, tek kullanımlıktır.
  - Süre: `expires_at = submitted_at + 72 saat` (takvim saati).
  - Saklama UTC `timestamptz`, gösterim Europe/Istanbul.
- **A2** Link `outbox_messages` tablosuna yazılır ve operatöre bir kez gösterilir. v1.0'da e-posta gönderilmez.
- **A3** Linke tıklandığında süre kontrol edilir. Süresi geçmiş token karar üretemez (410). Belge aynı transaction'da EXPIRED yapılır.
- **A4** Periyodik tarama süresi dolan RESERVED belgeleri EXPIRED yapar. Tarama idempotenttir.
- **A5** Domain fonksiyonları zamanı `now` parametresi olarak alır; saat okumaz.

### Defter (L)
- **L1** `ledger_entries` ve `audit_events` yalnız ekleme alır. UPDATE ve DELETE DB trigger'ı ile engellenir.
- **L2** POSTING tutarı `+net_minor`'dır. REVERSAL tutarı orijinalin birebir negatifidir ve orijinalle aynı zarfa yazılır; böylece orijinal ayın zarfına iade edilir.
- **L3** `reverses_entry_id` tekildir: bir kayda en fazla bir ters kayıt atılır. Kısmi ters kayıt yoktur. Kısmi düzeltme = tam ters kayıt + yeniden yükleme.
- **L4** REVERSE yalnız FINANCE rolüyle ve boş olmayan gerekçeyle yapılabilir.

### Oturum (S)
- **S1** Oturum cookie'si `HttpOnly`, `SameSite=Strict` ve production'da `Secure`'dur. Oturum kaydı sunucuda tutulur; logout kaydı geçersiz kılar.
- **S2** Korunan her route oturumu ve rolü sunucuda doğrular: oturum yoksa 401, rol yetersizse 403.

## 6. Kapsam Dışı (v1.0)

- e-Fatura/GİB sorgusu, ERP/muhasebe aktarımı, banka ödeme talimatı
- Çok seviyeli onay, bütçe aşım onayı, onay delegasyonu/vekalet
- Multi-tenant, SSO, ince taneli yetki matrisi, kullanıcı yönetim ekranı
- Döviz, tevkifat, stopaj, ÖTV/ÖİV, belge altı iskonto (bunları içeren belgeler UNSUPPORTED_CONTENT olur)
- Dönem kapatma, bütçe devri (rollover), kısmi ters kayıt
- Gerçek e-posta/SMS gönderimi (yalnız outbox)
- Dosya hash'iyle erken mükerrer tespiti
