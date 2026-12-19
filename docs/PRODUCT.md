# SpendGate — Ürün Şartnamesi (güncel: v3.0.0-dev)

> Doğruluk kaynağı sıralaması (üstteki kazanır): `src/contracts/` + `src/db/schema*.ts` + `drizzle/` > `docs/adr/` > bu dosya ve `docs/ROADMAP.md`. Bu dosya kural **koymaz**, kuralları **özetler**; şartname ile ADR çelişirse ADR kazanır ve çelişki bir hatadır (ADR-0008 §2).
> v1.0 metni `docs/archive/PRODUCT-v1.0.md`'dedir; tarihseldir, doğruluk kaynağı değildir. v1'den farklar §7'dedir.
> **Referans biçimi:** §2–§7'deki her madde ve tablo satırı bir kuraldır ve en az bir referans taşır: `[ADR-000N §M]` (ADR'nin "Karar" bölümündeki M numaralı madde) ya da `[ACn.m]` (`docs/ROADMAP.md` veya `docs/archive/ROADMAP-v1-v2.md`). §1 anlatıdır. §8 eki kural sayılmaz ve ADR/AC referans denetimine girmez; her satırı bir GitHub issue referansı `[#N]` taşır.
> Kural kimlikleri (M1, E3, A3…) kodda atıf olarak kullanılır; kimlik değiştirilmez, yeni kural yeni kimlik alır.

## 1. Problem

B2B şirketlerde tedarikçi faturaları muhasebeye ve ödemeye bütçe kontrolü, mükerrer kontrolü ve izlenebilir onay olmadan gider.
Sonuç: çifte ödeme, aşılan departman bütçeleri, AI/OCR okuma hatalarının deftere sızması ve zayıf denetim izi.
SpendGate, belgeyi ödemeden önce durduran bir **finansal güvenlik kapısı** ve satır kilitli bir **departman bütçe defteri**dir. Tek şirket kurulumudur.

## 2. Aktörler

| Aktör | Kimlik | Yetki | Ref |
|---|---|---|---|
| OPERATOR | Yerel oturum (HTTP-only cookie) | Belge yükler, karantinayı düzeltir, DISCARD eder, onaya sunar | [AC0.1] [AC1.11] |
| FINANCE | Yerel oturum | Zarf limiti, dönem kapatma, REVERSE, defter/CSV, kullanıcı ve departman yönetimi (yeniden açma ve geri alma dahil), yönetim olay kaydı | [AC4.8] [AC8.1] [AC10.3] [AC19.4] [AC19.5] [AC19.6] |
| APPROVER | Hesap yok; e-postayla gelen tek kullanımlık, süreli link | Departmanın onaycısı ya da isteğe bağlı yedek onaycısı; ikisinden ilk karar veren geçerlidir; yalnız APPROVE / REJECT | [AC4.4] [AC11.4] [ADR-0008 §7] [AC18.5] |
| SYSTEM | Ayrıştırma: OPERATOR'ün yükleme isteği içinde senkron çalışır; arka plan işçisi API süreci içindedir | Yükleme isteğinde LLM ayrıştırmasını doğrulayıp sonucu kaydeder; e-Fatura XML'ini aynı istek içinde LLM çağırmadan ayrıştırır; işçide süre aşımı, outbox teslimatı, oturum temizliği | [AC9.1] [ADR-0005 §7] [ADR-0007 §2] [ADR-0008 §3] [AC15.1] |
| LLM | `LLMExtractorPort` arkasında | Güvenilmeyen veri üretir; hiçbir karar vermez | [ADR-0002 §7] [ADR-0002 §8] |

- Kullanıcı rolü yalnız `OPERATOR` ya da `FINANCE`'tir; APPROVER bir kullanıcı rolü değil, token taşıyıcısıdır. [AC0.4] [AC4.4]
- Kayıt/davet akışı yoktur; hesapları FINANCE açar. Production'daki ilk FINANCE hesabı yalnız boş `users` tablosuna seed ile açılır. [AC8.1] [ADR-0007 §8]
- Rol yalnız sunucu tarafı oturum kaydından okunur; istemciden gelen rol/kimlik header'ı (ör. `x-role`) yok sayılır. [AC0.3]

## 3. Varlıklar

| Varlık | Özü | Ref |
|---|---|---|
| `users` | email (tekil), `password_hash` (scrypt), `role`, `disabled_at` (silinmez) | [ADR-0004 §4] [AC8.2] |
| `sessions` | sunucu tarafı oturum kaydı, `user_id`, `expires_at` | [AC0.5] [AC6.1] |
| `departments` | ad, `approver_email` (asıl onaycı), `backup_approver_email` (isteğe bağlı, asıldan farklı), `archived_at` | [AC8.1] [AC8.4] [AC18.8] |
| `budget_envelopes` | (`department_id`, `period` = `YYYY-MM`) tekil, `limit_minor`, `currency = 'TRY'`, `closed_at` / `closed_by` | [ADR-0003 §3] [AC10.4] |
| `documents` | `status`, `quarantine_reason`, `supplier_tax_id`, `invoice_no_normalized`, `invoice_date`, `department_id`, `currency`, başlık `net/vat/gross_minor`, `document_discount_minor`, `withheld_vat_minor`, `payable_minor`, `manually_corrected`, `uploaded_by`, `file_sha256` / `file_mime` / `file_size_bytes` / `file_storage_key`, `source` (`LLM` \| `EINVOICE_XML`), `supplier_name`, `einvoice_profile`, `einvoice_type` | [ADR-0004 §4] [ADR-0004 §5] [AC9.1] [ADR-0010 §12] |
| `document_lines` | `quantity_milli`, `unit_price_minor`, `discount_minor`, `vat_rate`, `withholding_tenths`, hesaplanan ve AI'ın okuduğu `net` / `vat` | [AC10.1] [AC10.2] |
| `reservations` | `document_id`, `envelope_id`, `amount_minor`, `currency`, `released_at`, `release_reason` (APPROVED \| REJECTED \| EXPIRED) | [AC4.1] [ADR-0003 §3] |
| `approval_tokens` | `token_hash`, `reservation_id`, `approver_role` (`PRIMARY` \| `BACKUP`), `approver_email`, `expires_at`, `consumed_at` ("kullanılamaz": karar, yenilenme ya da süre dolumu); rezervasyon ve rol başına en çok bir kullanılabilir token | [AC4.4] [AC5.4] [AC18.4] [ADR-0011 §7] |
| `outbox_messages` | `kind = APPROVAL_LINK`, alıcı, gövde, `approval_token_id`, `sent_at`, `attempt_count`, `next_attempt_at`, `last_error` | [ADR-0005 §1] [ADR-0005 §4] |
| `ledger_entries` | `envelope_id`, `document_id`, `amount_minor` (±), `currency`, `kind` (POSTING \| REVERSAL), `reverses_entry_id` (tekil), `actor_id`, `reason` | [ADR-0002 §5] [ADR-0003 §3] |
| `audit_events` | yalnız ekleme: belge, aktör (SYSTEM için boş), olay, `before` / `after` | [ADR-0002 §5] [AC1.8] |
| `admin_events` | yalnız ekleme: aktör (SYSTEM için boş, yalnız `USER_CREATED`'da), hedef türü (`USER` \| `DEPARTMENT`) ve kimliği, olay, `before` / `after` anlık görüntüsü (şifre ve hash yok) | [ADR-0012 §1] [ADR-0012 §5] [AC19.1] [AC19.2] |

## 4. Durum Makinesi

- Durumlar: `UPLOADED`, `EXTRACTED`, `QUARANTINED`, `RESERVED`, `POSTED`, `REJECTED`, `EXPIRED`, `REVERSED`, `DISCARDED`. Terminal: `REJECTED`, `REVERSED`, `DISCARDED`. [AC7.1]
- Karantina sebepleri ve öncelik: `PARSE_FAILED` > `UNSUPPORTED_CONTENT` > `ARITHMETIC_MISMATCH` > `DUPLICATE_CONFLICT`. [ADR-0002 §7]

| # | Kaynak | Olay | Koşul | Hedef | Yan etki | Aktör | Ref |
|---|---|---|---|---|---|---|---|
| 1 | UPLOADED | EXTRACTION_FAILED | Zaman aşımı, şema hatası, refusal, `max_tokens`; XML eşleme hatası (zorunlu alan yok, sayı okunamıyor) | QUARANTINED (PARSE_FAILED) | audit | SYSTEM | [AC1.6] [AC3.1] [AC3.2] [ADR-0010 §5] [AC15.8] |
| 2 | UPLOADED | EXTRACTION_SUCCEEDED | TRY dışı para birimi ya da desteklenmeyen KDV/tevkifat oranı; XML'de izin listesi dışı fatura tipi, senaryo, vergi türü ya da uyuşmayan alıcı | QUARANTINED (UNSUPPORTED_CONTENT) | audit | SYSTEM | [ADR-0002 §7] [ADR-0004 §5] [ADR-0010 §8] [AC15.3] [AC15.4] [AC15.5] [AC15.10] |
| 3 | UPLOADED | EXTRACTION_SUCCEEDED | Tolerans dışı aritmetik fark (M3, M8) | QUARANTINED (ARITHMETIC_MISMATCH) | audit | SYSTEM | [AC1.3] [AC10.2] |
| 4 | UPLOADED | EXTRACTION_SUCCEEDED | Mükerrer anahtarı (D1; XML'de ETTN de) başka canlı belgede | QUARANTINED (DUPLICATE_CONFLICT) | audit | SYSTEM | [AC2.1] [AC16.1] [AC16.2] |
| 5 | UPLOADED | EXTRACTION_SUCCEEDED | Tüm kontroller geçti | EXTRACTED | anahtar meşgul edilir | SYSTEM | [AC1.1] |
| 6 | QUARANTINED (ARITHMETIC_MISMATCH \| DUPLICATE_CONFLICT) | CORRECT | Yeniden doğrulama geçti | EXTRACTED | alan bazlı audit; `manually_corrected = true` yalnız LLM kaynağında, XML'de her zaman `false` | OPERATOR | [AC1.8] [AC2.2] [AC16.5] |
| 7 | QUARANTINED (ARITHMETIC_MISMATCH \| DUPLICATE_CONFLICT) | CORRECT | Yeniden doğrulama kaldı | QUARANTINED | alan bazlı audit | OPERATOR | [AC1.8] |
| 8 | QUARANTINED | DISCARD | — | DISCARDED | audit | OPERATOR | [AC1.9] [AC2.3] |
| 9 | EXTRACTED | SUBMIT | Zarf var, dönem açık, kullanılabilir ≥ `net_minor` (kilit altında) | RESERVED | reservation + token + outbox | OPERATOR | [AC4.1] [AC10.4] |
| 10 | EXTRACTED | SUBMIT | Zarf yok / dönem kapalı / bütçe yetersiz | EXTRACTED (409) | yok | OPERATOR | [AC4.2] [AC4.7] [AC10.4] |
| 11 | EXTRACTED | DISCARD | — | DISCARDED | anahtar serbest | OPERATOR | [AC2.4] |
| 12 | RESERVED | APPROVE | Token geçerli, tüketilmemiş, `now < expires_at` | POSTED | token tüketilir, reservation APPROVED, ledger `+net` | APPROVER | [AC4.4] [AC5.3] |
| 13 | RESERVED | REJECT | 12 ile aynı | REJECTED | token tüketilir, reservation REJECTED, anahtar serbest | APPROVER | [AC4.5] |
| 14 | RESERVED | EXPIRE | `now ≥ expires_at` (işçi ya da tıklama) | EXPIRED | reservation EXPIRED, token geçersiz | SYSTEM | [AC5.1] [AC5.2] [AC11.1] |
| 15 | EXPIRED | SUBMIT | 9 ile aynı | RESERVED | yeni reservation + yeni token + outbox | OPERATOR | [AC5.4] |
| 16 | EXPIRED | DISCARD | — | DISCARDED | anahtar serbest | OPERATOR | [AC1.9] [AC5.4] |
| 17 | POSTED | REVERSE | FINANCE, gerekçe dolu, ilk ters kayıt; dönem kapalı olsa da | REVERSED | ledger `−net` (`reverses_entry_id`), anahtar serbest | FINANCE | [AC5.5] [AC10.4] |

- Tabloda olmayan her geçiş reddedilir (409 `INVALID_TRANSITION`). [AC1.10] [AC5.6]
- PARSE_FAILED ve UNSUPPORTED_CONTENT belgelerde CORRECT yoktur (409); tek çıkış DISCARD'dır. [AC1.9]
- EXTRACTED belgenin alanları donmuştur; değişiklik için belge DISCARD edilip yeniden yüklenir. [AC1.10]

## 5. Değişmez İş Kuralları

### Para (M)
- **M1** Tüm tutarlar TRY ve tam sayı kuruştur (`*_minor`, DB `bigint`); para tablolarında `currency = 'TRY'` CHECK'i vardır. Float ile para hesabı yasaktır. [ADR-0002 §1] [ADR-0003 §3] [AC6.3]
- **M2** Satır hesabı tam sayı aritmetiğiyle yapılır, yuvarlama tek `roundHalfUp` yardımcısıyla half-up'tır: `gross = roundHalfUp(quantity_milli × unit_price_minor / 1000)`, `net = gross − discount_minor`, `vat = roundHalfUp(net × vat_rate / 100)`. Desteklenen KDV oranları `{0, 1, 10, 20}`; dışındaki oran UNSUPPORTED_CONTENT'tir. [ADR-0002 §1] [AC1.1] [AC15.5]
- **M3** Tolerans: satır KDV'si ±1 kuruş; kalem net/KDV toplamları ile başlık arasında en fazla satır sayısı kadar kuruş; başlık içi `net_minor + vat_minor == gross_minor` 0 kuruş. [ADR-0002 §2] [AC1.2] [AC1.3] [AC1.4] [AC1.5]
- **M4** Doğrulanmış başlık `net_minor` değeri bütçe, rezervasyon ve defter için tek esas tutardır; satır toplamları yalnız tutarlılık kontrolüdür. [ADR-0002 §2] [AC1.1]
- **M5** Bütçeden bloke edilen ve deftere yazılan tutar KDV hariç `net_minor`'dır; tevkifatlı belgede de değişmez. [ADR-0004 §5] [AC10.1]
- **M6** KDV tevkifatı: satır tevkifatı `roundHalfUp(vat × withholding_tenths / 10)`; başlıkta `payable_minor = gross_minor − withheld_vat_minor` 0 kuruş toleranslıdır. [ADR-0004 §5] [AC10.1]
- **M7** Belge altı iskonto satır net'lerine orantılı, deterministik tam sayı kuruş dağıtılır: her satır `floor(D × net / Σnet)` alır, kalan kuruşlar en büyük kalandan başlayarak (eşitlikte küçük sıra no) birer birer verilir. Negatif iskonto, `D > Σnet` ya da sıfır Σnet ARITHMETIC_MISMATCH'tir. [ADR-0004 §5] [AC10.2]
- **M8** İskontolu ve tevkifatlı belgede M3'e ek kontroller: iskontolu satır KDV'leri toplamı ve tevkifat toplamı başlıkla en fazla satır sayısı kadar kuruş, iskonto üst sınırı ve `payable` 0 kuruş. [AC10.1] [AC10.2]

### Mükerrer (D)
- **D1** Anahtar: `supplier_tax_id` (10 haneli VKN veya 11 haneli TCKN) + `invoice_no_normalized` (boşluk ve tire silinir; `ı/İ` dahil locale bağımsız ASCII büyük harf, SQL'de `COLLATE "C"`). [ADR-0002 §6] [AC2.1] [AC6.2]
- **D2** Anahtarı yalnız `EXTRACTED`, `RESERVED`, `EXPIRED` ve `POSTED` belgeler tutar; DB'de partial unique index ile garanti edilir; eşzamanlı iki doğrulamadan biri kazanır. [ADR-0002 §6] [AC2.4] [AC2.5]
- **D3** DUPLICATE_CONFLICT'te operatör ya DISCARD eder ya da yanlış okunan alanı audit kaydıyla düzeltir; başka override yoktur. [ADR-0002 §6] [AC2.2] [AC2.3]

### Dosya (F)
- **F1** Yalnız PDF, PNG, JPEG ve UBL-TR e-Fatura XML'i kabul edilir; tür içerikten belirlenir (uzantı ve istemci Content-Type okunmaz). XML'in sihirli baytı yoktur: kök eleman (`Invoice`) ve ad alanı kesin karardır; zarf, zip ve başka kök 415'tir. Sahte tür 415, sınır aşımı 413 döner (PDF 10 MiB, PNG/JPEG ve XML 5 MiB); ikisinde de LLM çağrılmaz. [AC9.1] [AC9.2] [ADR-0010 §2] [ADR-0010 §4] [AC15.9]
- **F2** Aynı `file_sha256` canlı durumdaki (`EXTRACTED, RESERVED, EXPIRED, POSTED`) bir belgede varsa yükleme LLM'den önce 409 `DUPLICATE_FILE` (mevcut `documentId` ile) alır; yalnız terminal ya da karantinadaki belgelerde varsa engellenmez. XML için de geçerlidir. [ADR-0004 §4] [AC9.3] [AC9.4] [ADR-0008 §3]
- **F3** Dosya içerik adresli depoya kaydedilir ve arayüzde belge ile kalemler yan yana gösterilir. e-Fatura XML'i işlenmez ve gösterilmez; yerine saklanan alanlardan düz metin önizleme çizilir (tedarikçi, VKN/TCKN, fatura no, tarih, ETTN, Net (bütçe esası) · KDV · Brüt, tevkifatta ödenecek). XML'deki biçimlendirme ve `xml-stylesheet`/XSLT hiçbir yerde çalışmaz. [AC9.1] [ADR-0008 §4] [AC16.3]
- **F5** Restore sonrası dosya önizlemeleri kayıpsız döner; saklama işinin işaretlediği satırın önizlemesi restore sonrası da 410 `FILE_PURGED`'dur. [AC12.3] [ADR-0013 §7]
- **F4** Ham dosyaya erişim: oturum (OPERATOR/FINANCE) ya da o belgeye ait geçerli onay token'ı. Oturumsuz 401, başka belgenin token'ı 403, tüketilmiş/süresi geçmiş token 410. XML dosyası için de geçerlidir; XML yalnız `Content-Disposition: attachment` ve `nosniff` ile iner. [AC9.5] [AC16.3]

### Karantina ve AI sınırı (Q)
- **Q1** Elle alan düzeltme yalnız ARITHMETIC_MISMATCH ve DUPLICATE_CONFLICT sebepli QUARANTINED belgelerde açıktır; her alan değişikliği eski/yeni değer, aktör ve zamanla audit'e yazılır, doğrulama baştan çalışır. XML kaynağında (`source = EINVOICE_XML`) yalnız `department_id` değişebilir; başka alan değişikliği 409 `FIELDS_LOCKED`'tır. XML'de departman değişikliği her mükerrer anahtarını (ETTN dahil) yeniden denetler ve `manually_corrected`'ı `false` bırakır. [ADR-0002 §7] [AC1.8] [AC1.9] [ADR-0008 §3] [AC15.11] [AC16.5]
- **Q2** Onaycı belgenin kaynağını (XML'de "e-Fatura XML", senaryo ve fatura tipiyle), `manually_corrected` işaretini ve düzeltme geçmişini görür; XML belgede işaret her zaman `false`'tur, departman değişikliği geçmişte görünür. [AC7.1] [AC16.5]
- **Q3** LLM çıktısı güvenilmez veridir: önce Zod şeması, sonra domain aritmetik ve mükerrer kontrolü; bütçeye yalnız bir insanın SUBMIT'iyle dokunur. [ADR-0002 §7] [AC3.3]

### e-Fatura XML (EF)
- **EF1** Yönlendirme izin listeleriyledir: fatura tipi `SATIS`, `TEVKIFAT`; senaryo `TEMELFATURA`, `TICARIFATURA` (`EARSIVFATURA` değil); vergi türü yalnız KDV `0015` ve şematron listesindeki KDV tevkifatı kodları; para birimi ve her `currencyID` `TRY`. Listede olmayan her değer, tanınmayan kodlar dahil, ham değeriyle audit'e yazılır ve UNSUPPORTED_CONTENT olur; sebepler sabit sırayla birlikte toplanır. [ADR-0010 §8] [ADR-0010 §11] [AC15.3] [AC15.4] [AC15.5]
- **EF2** XML güvenliği: `DOCTYPE`, tanımsız varlık, UTF-8 dışı kodlama, derinlik (32), eleman (50.000) ve nitelik (256) sınırı aşımı satır yazılmadan 415'tir; ayrıştırma ağ ve dosya sistemine erişmez. Ham XML hiçbir zaman işlenmez ya da gösterilmez; yalnız ek olarak indirilir. [ADR-0010 §3] [ADR-0010 §4] [ADR-0010 §5] [ADR-0010 §13] [AC15.8]
- **EF3** Eşleme: başlık net `TaxExclusiveAmount` (bütçe esası, M4), KDV başlık `0015` alt toplamları, tevkifat başlık `WithholdingTaxTotal`; satır iskontosu `discount_minor`'a, belge iskontosu `document_discount_minor`'a yazılır. Satırda `0015` alt toplamı yoksa satır KDV'si belgedeki tek orandan M2 ile hesaplanır ve audit'e satır numarasıyla yazılır; belgede birden çok oran varsa UNSUPPORTED_CONTENT (`LINE_TAX_AMBIGUOUS`). Sonra LLM yoluyla aynı domain ve mükerrer kapısı çalışır. Eksik ya da boş zorunlu alan (`TaxTypeCode` dahil) PARSE_FAILED'dır. [ADR-0010 §5] [ADR-0010 §7] [AC15.1] [AC15.2] [AC15.7]
- **EF4** Fazla hassasiyet kural (ii)'dir: 2'den fazla ondalıklı birim fiyat ya da para tutarı veya 3'ten fazla ondalıklı miktar UNSUPPORTED_CONTENT (`PRECISION_UNSUPPORTED`) olur; değer hiçbir zaman yuvarlanmaz ve alanlar yazılmaz. Sondaki sıfırlar sayılmaz. [ADR-0010 §9] [AC15.6]
- **EF5** Tutarı sıfırdan büyük ek bedel (`ChargeIndicator=true`) UNSUPPORTED_CONTENT'tir; sıfır tutarlı ek bedel yok sayılır ve sayısı audit'e yazılır. [ADR-0010 §10] [AC15.7]
- **EF6** Alıcı VKN/TCKN'si tek aday olmalı ve `COMPANY_TAX_ID`'ye eşit olmalıdır; aksi halde UNSUPPORTED_CONTENT. Tedarikçi kimliği yoksa, birden çoksa ya da 10/11 hane değilse PARSE_FAILED. [ADR-0010 §6] [AC15.10]
- **EF7** ETTN (`cbc:UUID`) ikinci mükerrer anahtarıdır. Değer kırpılır ve küçük harfe çevrilir; yalnız harf büyüklüğü farklı iki ETTN aynı anahtardır. Anahtarı D2'deki canlı durumlar tutar (DB'de partial unique index). Başka canlı belgede aynı ETTN, VKN ve fatura no farklı olsa da DUPLICATE_CONFLICT'tir. Eksik ya da boş ETTN PARSE_FAILED (`XML_MISSING_FIELD`), GUID biçimi dışındaki ETTN PARSE_FAILED (`XML_ETTN_FORMAT`) olur. D1 kaynak gözetmez: PDF ve XML aynı anahtarda birbirini engeller. [ADR-0008 §3] [AC16.1] [AC16.2] [ADR-0010 §5]
- **EF8** `TICARIFATURA` senaryolu belgede Masa'da ve onaycı ekranında sabit bir uyarı (TR/EN) görünür: SpendGate'teki onay/ret GİB'e iletilmez; kabul/red yanıtı 8 gün içinde entegratörden ya da GİB portalından ayrıca verilmelidir; SpendGate bu süreyi izlemez. [ADR-0008 §6] [AC16.4]
- **Q4** Anthropic adaptörü structured output kullanır, araç almaz, belge içeriğini yalnız veri sayar; zaman aşımı, şema dışı çıktı, `refusal` ve `max_tokens` PARSE_FAILED'dır ve istisna route'a sızmaz. [ADR-0002 §8] [AC3.1] [AC3.2] [AC3.3]
- **Q5** Uygulamanın adaptör seçimi yalnız `env.ts`'tedir; production'da gerçek adaptör zorunludur ve `FakeLLMAdapter` hiçbir yoldan açılamaz. Değerlendirme düzeneği (V1) ayrı bir giriş noktasıdır; uygulama onu ve onun Gemini adaptörünü hiçbir yoldan içe aktarmaz (`check-boundaries`). [ADR-0007 §7] [AC17.8]

### Bütçe zarfı (E)
- **E1** Her departman ve takvim ayı (Europe/Istanbul) için bir zarf vardır; belge `invoice_date` ayının zarfından bloke eder; zarf yoksa 409 `ENVELOPE_NOT_FOUND`. `department_id`'yi yüklemede OPERATOR seçer, AI çıkarmaz. [AC4.7] [AC8.4]
- **E2** Kilitli değişmez: `available = limit_minor − active_reserved_minor − net_ledger_minor ≥ 0`; bakiye sayaç kolonunda tutulmaz, kilit altında toplamlardan hesaplanır. [ADR-0002 §3]
- **E3** SUBMIT, APPROVE, REJECT, EXPIRE, REVERSE, limit değişikliği ve dönem kapatma tek transaction'da önce zarf satırını `SELECT ... FOR UPDATE` ile kilitler. [ADR-0002 §4] [AC4.3] [AC10.3]
- **E4** Bütçe yetersizse 409 `INSUFFICIENT_BUDGET`, belge EXTRACTED kalır; aşım yolu yoktur. [AC4.2]
- **E5** Limiti yalnız FINANCE değiştirir (OPERATOR 403) ve `active_reserved_minor + net_ledger_minor` altına indiremez (409). [AC4.8]

### Dönem (P)
- **P1** FINANCE bir zarf dönemini kapatabilir; aktif rezervasyon varsa 409 `OPEN_RESERVATIONS_EXIST`. [ADR-0004 §5] [AC10.3]
- **P2** Kapalı dönemde SUBMIT ve limit değişikliği 409 `PERIOD_CLOSED`'dır; POSTED kayda FINANCE gerekçeli tam REVERSE atabilir. [ADR-0004 §5] [AC10.4]
- **P3** FINANCE defteri filtreli, sayfalı listeler ve CSV indirir; CSV formül enjeksiyonuna (`= + - @`) karşı güvenlidir ve toplamı dönem `net_ledger_minor` ile kuruşu kuruşuna eşittir. [AC10.5]

### Onay ve SLA (A)
- **A1** Token 32 bayt rastgeledir [ADR-0005 §9]; tek kullanımlıktır, ikinci tıklama 410 alır [AC4.4]; geçerlilik `submitted_at + 72 saat`'tir. [AC5.1] [AC5.3]
- **A2** Link onaycıya e-postayla (outbox → SMTP) gider; ham link sunucudan yalnız token'ı üreten yanıtta (SUBMIT ya da yeniden gönderim) operatöre bir kez çıkar. [ADR-0005 §4] [AC11.2] [ADR-0008 §7] [AC18.3]
- **A3** Tıklamada süre kontrol edilir; süresi geçmiş token karar üretemez (410) ve belge aynı transaction'da EXPIRED olur. [AC5.2]
- **A4** Arka plan işçisi süresi dolan RESERVED belgeleri kendiliğinden EXPIRED yapar ve bütçeyi iade eder; idempotenttir. [AC5.7] [AC11.1] [ADR-0005 §6]
- **A5** Domain fonksiyonları zamanı (`now`) ve rastgeleliği parametre olarak alır; saat ve rastgele kaynak okumaz. [ADR-0004 §2] [AC13B.10]
- **A6** Yedek onaycısı olan departmanda SUBMIT tek rezervasyon, rol başına bir token ve bir outbox mesajı üretir; iki ham link alıcılarıyla bir kez gösterilir. Yedeksiz departmanda davranış v2 ile aynıdır. [AC18.4] [AC18.7]
- **A7** İlk karar (APPROVE ya da REJECT) rezervasyonun bütün kullanılabilir token'larını tüketir; diğer link 410 alır; audit kararı veren adresi ve rolü yazar. Eşzamanlı iki kararda E3 kilit zinciri altında tam olarak biri kazanır. Süresi dolmuş linkte A3 aynen çalışır ve iki token da geçersiz olur. [AC18.5] [AC18.6] [AC18.9] [ADR-0011 §4]
- **A8** OPERATOR RESERVED belgenin bir alıcısına linki yeniden gönderebilir: o rolün eski token'ı 410 olur, yeni token ve outbox mesajı departmanın güncel adresine gider, `expires_at` değişmez, diğer rolün token'ı geçerli kalır. Arşivli departmanda da çalışır. Süre dolmuşsa A3 yolu: belge EXPIRED, 409 `RESERVATION_EXPIRED`, token yok. O rolün kullanılabilir token'ı ya da adresi yoksa 409 `RECIPIENT_UNAVAILABLE`. [AC18.2] [ADR-0011 §2] [ADR-0011 §3] [ADR-0011 §4]
- **A9** Yeniden gönderim rezervasyon ve rol başına en çok 5 kezdir (DB'den sayılır; aşımda 409 `RESEND_LIMIT_REACHED`) ve audit'e `APPROVAL_RESENT` olarak aktör, rol, adres ve zamanla yazılır; ham link ya da token yazılmaz. [ADR-0011 §5] [ADR-0011 §6]
- **A10** Kilit sırası: `departments FOR SHARE` → zarf → belge → rezervasyonun bütün token'ları (`ORDER BY id`). Departman adımı yalnız SUBMIT ve yeniden gönderimdedir; karar ve SLA zarftan başlar. [ADR-0011 §2] [AC18.6]

### Defter (L)
- **L1** `ledger_entries`, `audit_events` ve `admin_events` yalnız ekleme alır; UPDATE/DELETE DB trigger'ıyla reddedilir. [ADR-0002 §5] [AC4.6] [ADR-0012 §1] [AC19.2]
- **L2** POSTING `+net_minor`'dır; REVERSAL orijinalin birebir negatifidir ve orijinalle aynı zarfa yazılır. [ADR-0002 §5] [AC5.5]
- **L3** Bir kayda en fazla bir ters kayıt atılır (`reverses_entry_id` tekil); kısmi ters kayıt yoktur. [ADR-0002 §5] [AC5.6]
- **L4** REVERSE yalnız FINANCE ve boş olmayan gerekçeyle yapılır: OPERATOR 403, boş gerekçe 422, ikinci ters kayıt 409. [AC5.6]

### Oturum (S)
- **S1** Oturum cookie'si `HttpOnly`, `SameSite=Strict` ve production'da `Secure`'dur; kayıt sunucudadır, logout onu geçersiz kılar. [AC0.1] [AC0.5]
- **S2** Korunan her route oturumu ve rolü sunucuda doğrular: oturum yoksa 401, rol yetersizse 403. [AC0.3] [AC4.8]
- **S3** Süresi dolmuş oturum kayıtları işçi tarafından silinir; aktif oturumlar korunur. [AC6.1]
- **S16** Onay e-postası (`SMTP_*`) ve işletim uyarısı (`ALERT_SMTP_*`) aynı aktarım kuralından geçer: 465'te örtük TLS; başka portta loopback dışındaki sunucuya STARTTLS zorunludur, sunucu sunmazsa gönderim kimlik bilgisi gitmeden düşer. `SMTP_ALLOW_PLAINTEXT=true` (uyarı için `ALERT_SMTP_ALLOW_PLAINTEXT=true`) düz metne izin verir ve yalnız kullanıcı ve şifre yokken kabul edilir; ikisi birlikte verilirse açılış reddedilir. Compose'daki Mailpit bu izinle çalışır. [ADR-0015 §9]

### Kullanıcı ve departman yönetimi (U)
- **U1** FINANCE arayüzden departman ve kullanıcı açar; yeni kullanıcı seed gerekmeden giriş yapar. OPERATOR yönetim uçlarında 403 alır. [AC8.1]
- **U2** Kullanıcı silinmez, pasife alınır (`disabled_at`): oturumları düşer, açık cookie anında 401, yeni giriş reddedilir. [ADR-0004 §4] [AC8.2]
- **U3** Son aktif FINANCE hesabı pasife alınamaz: 409 `LAST_FINANCE_ADMIN`. [ADR-0004 §4] [AC8.3]
- **U4** Arşivli departmana belge yüklenemez (409 `DEPARTMENT_ARCHIVED`); geçmiş defter ve audit okunabilir kalır. [AC8.4]
- **U5** Şifre yenilenince eski şifre ve eski oturumlar 401 alır. [AC8.5]
- **U6** Departmana isteğe bağlı yedek onaycı tanımlanır; asıl onaycıyla aynı adres (harf duyarsız) 422 `BACKUP_SAME_AS_PRIMARY` alır. [AC18.8]
- **U7** FINANCE pasif kullanıcıyı yalnız yeni şifreyle yeniden açar; eski şifre ve eski oturumlar 401 alır, rol değişmez. Aktif hesap 409 `USER_ACTIVE` alır. [AC19.4] [ADR-0012 §7]
- **U8** FINANCE arşivli departmanı geri alır; departmana yeniden belge yüklenebilir, geçmiş kayıtlar değişmez. Aktif departman 409 `DEPARTMENT_ACTIVE` alır. [AC19.5] [ADR-0012 §8]
- **U9** Her yönetim işlemi (kullanıcı açma, şifre yenileme, pasife alma, yeniden açma; departman açma, güncelleme, arşivleme, geri alma) olayıyla aynı transaction'da `admin_events`'e aktör, hedef ve önce/sonra anlık görüntüsüyle yazılır; olay yazılamazsa işlem geri alınır. Onaycı ve yedek onaycı değişikliği departman güncellemesidir; değişiklik içermeyen güncelleme de yazılır. Yedek onaycı alanını göndermeyen güncelleme yedeği siler ve bu `x → null` olarak kaydedilir (#94 bilinçli kabul). Production seed ilk FINANCE için aktörsüz (SYSTEM) `USER_CREATED` yazar. FINANCE olay kaydını sayfalı (1–100, varsayılan 25, yeniden eskiye) ve olay ya da hedef türüne göre süzülmüş okur; `before`/`after` yalnız anlık görüntü alanlarını taşır; OPERATOR 403 alır. [AC19.1] [AC19.3] [AC19.6] [ADR-0012 §2] [ADR-0012 §3] [ADR-0012 §4] [ADR-0012 §6] [ADR-0012 §9]

### Outbox ve işçi (O)
- **O1** Teslimat lease ile üç adımdır: TX1 `FOR UPDATE SKIP LOCKED` ile satırı alıp lease yazar; SMTP transaction dışında çağrılır; TX2 sonucu `attempt_count` fencing'iyle yazar. [ADR-0005 §1] [AC11.2]
- **O2** Garanti at-least-once'tır; tekrarlar deterministik `Message-ID: <outbox-id@spendgate>` ile tanınır. [ADR-0005 §2]
- **O3** SMTP zaman aşımları toplamı lease süresinden küçüktür. [ADR-0005 §3]
- **O4** Token tüketilmiş/süresi geçmişse satır gönderilmeden kapanır (`TOKEN_INACTIVE`); gönderim, kapanış ya da son denemede gövdedeki link silinir; token'sız v1 satırları `LEGACY_PRE_V2` olarak kapanır. [ADR-0005 §4]
- **O5** Hata sonrası bekleme 1, 2, 4… dakika, en fazla 1 saattir; 5 denemeden sonra satır kalıcı kapanır. Kullanılabilir token'ın kapanmış e-postası (`TOKEN_INACTIVE` ve `LEGACY_PRE_V2` dışında) Masa'da alıcı, rol ve hata sınıfıyla görünür ve süzülebilir; ham SMTP metni gösterilmez, itme bildirimi yoktur. İşletim adresine giden ve yalnız sayıyı taşıyan uyarı bundan ayrıdır (X16). [ADR-0005 §5] [ADR-0011 §1] [AC18.1] [ADR-0015 §5]
- **O6** SLA taraması E3 kilit zincirini `SKIP LOCKED` ile kullanır; kilitli aday sonraki tura kalır. [ADR-0005 §6]
- **O7** Tur yeniden girilmez; expire, deliver ve purge adımları birbirinden bağımsız hata yakalar. [ADR-0005 §7]
- **O8** İşçi API süreci içindedir; `WORKER_ENABLED=false` onu kapatır. [ADR-0007 §2]

### Güvenlik (H)
- **H1** Güvenli olmayan metotlarda `Origin` varsa ve `APP_ORIGIN`'e eşit değilse ya da `Sec-Fetch-Site: cross-site` ise 403 `FORBIDDEN_ORIGIN`; e-postadaki onay linki kesintisiz çalışır. [ADR-0005 §8] [AC11.4]
- **H2** Rate-limit: giriş için e-posta + IP başına 5 başarısız deneme / 5 dk; `/approvals/*` için IP başına 60 / dk; yeniden gönderim ucu için ayrı sayaçla IP başına 20 / dk; aşımda 429 + `Retry-After`. `X-Forwarded-For` yalnız `TRUST_PROXY=true` iken okunur ve en sağdaki değeri (tek güvenilir vekilin eklediği) alınır; istemcinin yazdığı soldaki değerler sayacı seçemez. [ADR-0005 §9] [AC11.3] [ADR-0011 §6] [AC18.2] [ADR-0014 §4] [AC21.4]
- **H3** Sayaçlar süreç belleğindedir; dağıtım başına tek API süreci varsayılır. [ADR-0005 §10]
- **H4** API'nin yapılandırması tek Zod modülündedir (değerlendirme düzeneğininki ayrıdır, V1); production'da `SMTP_HOST`, `APP_ORIGIN`, `DATABASE_URL`, `FILE_STORAGE_DIR`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `COMPANY_TAX_ID` ve ayrıca `ALERT_SMTP_HOST`, `ALERT_SMTP_FROM`, `ALERT_EMAIL_TO` (ya da açık `ALERT_CHANNEL=disabled`) zorunludur ve eksikler tek mesajda adıyla verilir. Geliştirmede hiç `ALERT_*` yoksa uyarı kanalı kapalıdır; yarım uyarı ayarı adıyla reddedilir. [ADR-0005 §11] [ADR-0007 §3] [ADR-0007 §7] [ADR-0008 §3] [AC15.10] [ADR-0015 §5]

### Veri koruma (R)
- **R1** 11 haneli tedarikçi kimliği (TCKN) Masa listesinde, zarf kayıtlarında, defter sayfasında, defter CSV'sinde, onaycı ekranında (e-Fatura önizlemesi dahil) ve onaycının gördüğü düzeltme geçmişinde `123******45` biçiminde maskelenir; 10 haneli VKN maskelenmez. Tam değer yalnız oturumlu `GET /documents/:id`'dedir; onay token'ı bu rotayı açmaz (401). Onaycının indirdiği ham dosyada TCKN tamdır. [ADR-0013 §2] [AC20.1]
- **R2** API ve işçi loglarına kişisel veri ve gizli değer yazılmaz: hata yalnız sınıf adı ve kısa koduyla basılır. Süreç her satırı tek JSON nesnesi olarak yazar (`time`, `level`, `msg` ve düz alanlar). Her istek bir satırdır: `requestId`, `method`, `path`, `status`, `durationMs`, oturum varsa `userId`; `path` rota şablonudur (`/approvals/:token/approve`, SPA ve eşleşmeyen yol `/*`), URL, sorgu dizesi, e-posta ve IP yazılmaz. İstek kimliği sunucuda üretilir, gelen `X-Request-Id` okunmaz; her yanıt `X-Request-Id` taşır ve hata satırı aynı kimliği yazar. [ADR-0013 §8] [ADR-0014 §5] [ADR-0014 §6] [ADR-0014 §7] [AC20.2] [AC21.5]
- **R3** `docs/DATA.md` kişisel veri taşıyan her sütunu, saklama süresini ve sistem dışına çıkan her akışı listeler; yurt dışına aktarım ve yalnız ekleme alan tabloların süresi "hukukçuya sorulacak"tır. `audit_events`, `admin_events`, `outbox_messages` ve `ledger_entries` süresiz tutulur. [ADR-0013 §1] [AC20.3]
- **R4** Saklama işi (`retention:mark`) yalnız işaretler: dosyası saklı `DISCARDED` ya da `QUARANTINED`/`PARSE_FAILED` belge, onu oraya getiren audit olayından `DISCARDED_RETENTION_DAYS` (varsayılan 90) gün sonra `file_purged_at` ve SYSTEM aktörlü `FILE_PURGE_MARKED` alır. Başlangıç olayı olmayan satır hiç işaretlenmez. Başka durum DB CHECK ile işaretlenemez. [ADR-0013 §5] [AC20.4]
- **R5** Temizlik işi (`retention:clean`) yalnız siler: `ab/<sha256>` dosyası, işaretsiz hiçbir satır onu göstermiyorsa ve `FILE_CLEANUP_GRACE_HOURS` (varsayılan 24) saatten eskiyse silinir; `.tmp/` ve biçim dışı dosyalar atlanır. Yükleme dosyayı ve satırı aynı dosya kilidi altında yazar, temizlik aynı kilidi alır; paylaşılan dosya silinmez. [ADR-0013 §6] [AC20.5] [AC20.6]
- **R6** İki iş de `--apply` verilmezse kuru çalışır ve işçiye bağlı değildir; `spendgate_dev` ya da gerçek yolu `var/storage/spendgate_dev` olan depo üzerinde `--apply` 2 koduyla reddedilir. `ops` koşusu (X14), yedek ve yükleme başarılıysa `mark --apply` ve kuru `clean` çalıştırır; kuru `clean` sayıları yalnız `msg:"ops.retention"` log satırına gider, e-posta gitmez. `mark` hatası koşuyu düşürmez, loga yazılır ve uyarı koşulu değildir. `clean --apply` elle çalıştırılır. `clean` (kuru ya da `--apply`) yedekle aynı danışma kilidini ister: kilit doluysa hiçbir şey silmeden 4 koduyla çıkar, her silmeden önce kilidin hâlâ kendisinde olduğunu yoklar. [ADR-0013 §3] [ADR-0013 §4] [ADR-0015 §2] [ADR-0015 §8]
- **R7** İşaretli belgenin önizlemesi, dosya henüz silinmemiş olsa da 410 `FILE_PURGED`'dur; arayüz dosyayı istemez ve gün sayısı vermeyen bir boş durum gösterir. Aynı dosya yeniden yüklenebilir. [ADR-0013 §7] [AC20.8]

### Arayüz (I)
- **I1** Arayüz TR/EN'dir; seçili dil yenileme ve ekran geçişinde korunur, ham çeviri anahtarı görünmez. [ADR-0004 §3] [AC7.2]
- **I2** Tasarım token + primitif kilidi altındadır; ham renk ve inline `style` `npm run check`'i düşürür. [ADR-0004 §3] [AC7.3]
- **I3** Veri içermeyen kurulumda her ana ekranın boş durumu bir sonraki adımı söyler (TR ve EN): FINANCE'in Bütçe'si departman yoksa Yönetim'i, varsa zarf limitini; zarf yokken ve kayıt yokken defter, kayıtların onaylanan belgelerle oluşacağını; Yönetim yeni departmanı; OPERATOR'ün Masa'sı belge yüklemeyi gösterir. Ham çeviri anahtarı ve boş tablo iskeleti görünmez. [AC14.4]

### İşletim (X)
- **X1** API açılışta journal'ı DB migration kayıtlarıyla karşılaştırır; `PENDING`, `GAP`, `MODIFIED` ya da `UNKNOWN` varsa adlarıyla `exit 1` yapar. Migration'ı açılış değil, açık bir adım uygular. [ADR-0006 §1] [ADR-0006 §2] [ADR-0007 §1] [AC12.4]
- **X2** Şema yalnız ileri yönlü, expand → backfill → contract migration'larıyla değişir; uygulanmış migration değiştirilmez. [ADR-0003 §1] [ADR-0006 §4]
- **X3** `GET /healthz` oturumsuzdur; DB ve depo kontrolüyle 200 ya da 503 döner. Yanıt ayrıca yalnız sabit değerli üç alan taşır: `heartbeat` (`configured`/`none`), `alerts` (`configured`/`disabled`) ve `offsite` (`configured`/`disabled`/`invalid`/`unknown`; `ops_state/run.json`'dan okunur: `config_error` `invalid`'dir, dosya yoksa ya da bozuksa `unknown`). Bu alanlar durum kodunu değiştirmez; URL, adres ya da anahtar yazılmaz; sertifikaya bakılmaz. [ADR-0007 §5] [AC12.1] [ADR-0015 §6] [AC22.8]
- **X4** Production'da API arayüzü `UI_DIST_DIR`'den sunar; API önekleri tek kaynaktan (`src/contracts/api-prefixes.ts`) gelir. [ADR-0007 §4]
- **X5** Dağıtım çok aşamalı imaj + compose'dur (postgres → migrate → api → mailpit; `ops` de `migrate` bittikten sonra kalkar ve sürekli çalışır), portlar yalnız loopback'e açılır; tek istisna `tls` profilindeki vekildir (X12). `ops` port yayınlamaz, depoyu salt okunur bağlar. [ADR-0007 §6] [AC12.1] [ADR-0014 §1] [ADR-0015 §3]
- **X6** Yedek tek anlık görüntüden alınır ve uygulama yazarken de tutarlıdır: ops kilidi → `REPEATABLE READ READ ONLY` işlem → `pg_export_snapshot()` → `pg_dump --snapshot` → aynı işlemde manifest → manifestin dosya listesinden arşiv. Arşivdeki dosya kümesi, manifest kümesinden eksik dosyalar çıkarılmış kümedir; anlık görüntüden sonra yüklenen dosya yedeğe girmez. Elle yedek (`npm run backup`) buna `git bundle`, GitHub issue/PR dışa aktarımı ve `SHA256SUMS` ekler; zamanlanmış koşu (X14) git ve gh kullanmaz. Kilit `BACKUP_LOCK_WAIT_SEC` (varsayılan 600) sn içinde alınamazsa hiçbir şey yazılmaz ve çıkış 5'tir. Kaynak depoda eksik ya da bozuk dosya varsa yedek yine yazılır ama `INCOMPLETE` işaretlenir ve betik 3 koduyla çıkar; restore tatbikatı INCOMPLETE yedeği reddeder. Manifestin dosya kümesi yalnız `file_purged_at` boş satırların dosyalarıdır: işaretli satırın dosyası beklenen eksiktir, yedeği `INCOMPLETE` yapmaz ve restore doğrulamasını düşürmez. [ADR-0007 §9] [AC12.2] [ADR-0013 §6] [AC20.7] [ADR-0015 §1] [ADR-0015 §2] [AC22.1]
- **X7** Restore yalnız ayrı bir hedefe yapılır ve manifest'e karşı doğrulanır; `spendgate_dev` hiçbir koşulda hedef değildir. [ADR-0007 §10] [AC12.3]
- **X8** Canlı geliştirme verisi (`spendgate_dev`) testlerden yalıtılmıştır ve sıfırlanmaz. [ADR-0004 §6] [AC6.4]
- **X9** Production seed `SPENDGATE_ADMIN_EMAIL` ya da `SPENDGATE_ADMIN_PASSWORD` eksik ya da geçersizken (şifre 12 karakterden kısa) değişkenin adını ve kuralı söyler, değeri basmaz, sıfırdan farklı kodla çıkar ve kullanıcı oluşturmaz. [ADR-0007 §8] [AC14.6]
- **X10** Her compose birleşiminde (her profil dahil) yayınlanan her port yalnız `127.0.0.1`'e bağlıdır; tek istisna `tls` profilindeki ters vekilin (`proxy`) 80/443 portlarıdır. API, PostgreSQL ve Mailpit hiçbir profilde loopback dışına açılmaz. `npm run check` bunu `docker compose config --no-interpolate` ile denetler. [AC14.5]
- **X11** CI'daki `smoke` işi imajı derler, compose yığınını dış ağa kapalı (`internal`) bir ağda yer tutucu anahtarlarla kaldırır: `migrate` biter, `/healthz` 120 sn içinde 200 döner, production seed'in FINANCE hesabıyla giriş 200'dür ve boş veride her ana liste ucu 200 döner; LLM sağlayıcısına ağ yolu yoktur. Ardından bir e-Fatura XML'iyle onay zinciri koşar: yükleme EXTRACTED → SUBMIT RESERVED → onay e-postası Mailpit'te → APPROVE POSTED → ikinci APPROVE 410; API log'unda LLM çıkarım denemesi yoktur. Uyarı kanalı Mailpit'tir; `/healthz` `alerts:"configured"` ve `heartbeat:"none"` verir. Aynı ağda Object Lock'lu (varsayılan GOVERNANCE, 1 gün) sürümlü bir MinIO kovasıyla dış yedek zinciri koşar: `ops` yedeği şifreleyip yükler; nesne age şifrelidir ve özeti `OFFSITE-SHA256SUMS` satırına uyar; `backups` bağlanmamış temiz bir `ops` konteyneri, her koşuda yeniden üretilen age anahtarı ve yalnız okuma anahtarıyla `restore-check`'in altı adımını geçer; yanlış yazıcı sırrıyla zorlanan başarısız koşu "current" sürümü değiştirmez; ada göre silmeden sonra sürüm `versionId` ile hâlâ indirilir; yazıcı kimliğinin sürüm silme ve saklama kısaltma istekleri (Object Lock) ile yaşam döngüsü, kilit yapılandırması ve sürümleme değişikliği istekleri (yetki) reddedilir. Başarısızlıkta loglar basılır, iş her durumda `down -v` ile biter. Canlı kontrol yığını (`npm run smoke -- --livecheck up`) varsayılan yığınla yalnız makine portlarında çakışabilir; birleşik yapılandırmanın yayınlayacağı bir port doluysa hiçbir şey kalkmadan durur, açık üretim yığını başka portla (`--port`, `--mail-port`) kapatılmadan yanında kalkar. İstisna `--tls` ile vekilin 80/443'üdür: bu portlar değiştirilemez, doluysa mesaj o portu kullananın kapatılmasını ister. `--ops` ile kendi nesnesine (`livecheck/backup.tar.age`) yazar ve kendi nabız adresini (`LIVECHECK_HEARTBEAT_URL`) kullanır; üretimin nesnesine ve nabzına dokunmaz. [AC14.1] [AC14.2] [AC14.7] [AC16.7] [ADR-0015 §4] [AC22.2] [AC22.4] [AC22.5] [AC22.9]

- **X12** İsteğe bağlı `tls` profili, sürüm ve digest ile sabit bir Caddy vekili (`proxy`) açar: yalnız TLS sonlandırır, arayüzü yine API sunar. Sertifika yerel sertifika makamındandır (`tls internal`); ikinci cihaza yalnız `root.crt` verilir, kökün özel anahtarı yalnız `caddy_data` hacmindedir ve git'e ya da düz yedeğe girmez. Düz HTTP aynı yola 308 ile HTTPS'e yönlenir; oturum çerezi `Secure`, `HttpOnly`, `SameSite=Strict`'tir. `APP_ORIGIN` küçük harfli `https://<ana-makine>`'dir ve `TRUST_PROXY=true`'dur. Vekilin erişim logu yoktur, hata logu kapalıdır. Canlı kontrol: `npm run smoke -- --livecheck up --tls` (FINANCE şifresi her kalkışta rastgele, yalnız terminalde). [ADR-0014 §1] [ADR-0014 §2] [ADR-0014 §3] [ADR-0014 §8] [ADR-0014 §10] [AC21.1] [AC21.2] [AC21.3]
- **X13** `npm run cert:check -- --url https://<ana-makine> --ca <root.crt>` vekilin sunduğu zinciri verilen köke karşı doğrular ve kökün kalan gününü raporlar: 30 gün ve altı `WARN` (çıkış 1), zincir doğrulanmıyorsa ya da sertifika bitmişse `FAIL` (çıkış 2), aksi `OK` (çıkış 0); yaprağın kalan saati bilgidir. `/healthz` sertifikaya bakmaz. Aynı denetim production paketindedir (`dist-server/cert-check.mjs`): `ops` onu yedekten bağımsız olarak 60 sn'lik turunda, son denetimden 1 saat geçtiyse koşar; kayıt yoksa ya da ileri tarihliyse (saat geri sıçradıysa) hemen koşar. Denetim `--address proxy` ve `/app/var/tls/root.crt` ile yapılır, sonucu `ops_state/cert.json`'a yazılır. Kök dosyası yoksa sonuç `FAIL`'dir; düzeltilen kök en geç bir saat içinde `OK` yazılır ve koşul kapanır. `CERT_CHECK_URL` boşsa sonuç "yapılandırılmamış"tır ve uyarı üretmez. `WARN` ya da `FAIL` sonucu X16'daki sertifika koşuludur. [ADR-0014 §9] [AC21.6] [ADR-0015 §7] [AC22.6]
- **X14** Zamanlanmış yedeği compose'daki `ops` servisi alır. 60 sn'de bir koşu zamanının gelip gelmediğine bakar: son günlük slottan (`BACKUP_DAILY_AT`, Europe/Istanbul, varsayılan `03:00`) beri hiç deneme yoksa koşar; son başarı 24 saatten eskiyse ve son deneme en az 1 saat önceyse yeniden dener. Uyku ya da saat sıçraması kaç slotu atlarsa atlasın tek koşu yapılır. Saat geri alındıysa 1 dakikadan fazla ileri tarihli son başarı ve son deneme yok sayılır. Koşu: yedek (X6) → `build-info.json` (uygulama sürümü, son migration) ve `SHA256SUMS` → bütün dosyaların yeniden doğrulanması → şifreleme ve yükleme (X15) → koşu kaydı ve yerel budama → saklama (R6, yalnız başarılı koşuda) → `ops_state/run.json`. Sertifika denetimi koşunun parçası değildir, turda saatte bir koşar (X13). Yalnız tamamlanmış ve doğrulanmış yedek yüklenir; `INCOMPLETE` ya da kilit zaman aşımı koşuyu başarısız yapar. Kilit bağlantısının ömür sınırı yoktur; anlık görüntü işleminin ilk sorgusu kilidin hâlâ o bağlantıda olduğunu yoklar, değilse koşu anlık görüntü almadan düşer. İki tür yerel düz yedek vardır: elle alınan yedek (`npm run backup`) `backups/<stamp>/`'e yazılır ve `ops` ona hiç dokunmaz; `ops`'un kendi kopyaları `backups/ops/<stamp>/`'tedir (konteynerde `/app/backups`). Her `ops` koşusu, dizin yazıldıysa yanına `<stamp>.result.json` (`status`: `ok` ya da `failed`, `offsite`: `configured` ya da `disabled`) koyar. Yalnız bu kaydı `ok` olan kopya başarılıdır: tam, doğrulanmış ve dış yedek kapalı değilse yüklenmiş. Kaydı olmayan dizin başarısız sayılır ama sayıya girer. Budama her biten koşuda, yükleme düştüğünde de yapılır: son `BACKUP_LOCAL_KEEP` (varsayılan 7, 0–365) kopya ve en son başarılı yedek her zaman kalır. Budanan kopyanın `<stamp>.result.json` ve `<stamp>.offsite.json` kayıtları da silinir. Yapılandırma eksikse `ops` çıkmaz: eksik adları bir kez loglar, `run.json`'a `config_error` yazar ve yedek almadan bekler. [ADR-0015 §1] [ADR-0015 §2] [ADR-0015 §3] [ADR-0015 §4] [AC22.1] [AC22.9]
- **X15** Dış yedek varsayılan olarak açıktır ve altı ad ister: `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` ve `age1` ile başlayan `BACKUP_AGE_RECIPIENT`. `BACKUP_OFFSITE=disabled` yalnız yerel yedek alır. Beş dosya (`SHA256SUMS`, `build-info.json`, `db.dump`, `files.tar.gz`, `manifest.json`) tek `tar` kabında age (X25519) ile şifrelenir; sunucuda yalnız alıcı (açık anahtar) durur ve şifreli kap (`backups/ops/.<stamp>.tar.age`) yerelde yalnız yükleme süresince bulunur; süreç yarıda kesildiyse yarım kap `ops`'un sonraki açılışında silinir. Kap sürümlü kovada tek anahtara yazılır, son başarılı yedek "current" sürümdür. Üretimin anahtarı her zaman `spendgate/backup.tar.age`'dir: varsayılan compose `BACKUP_S3_OBJECT_KEY`'i geçirmez, ad `.env`'den değiştirilemez. Canlı kontrolün anahtarı `docker-compose.livecheck.yml`'de sabit olan `livecheck/backup.tar.age`'dir. Geçersiz ad (boş parça, `.` ile başlayan parça, izinsiz karakter) yapılandırma hatasıdır. PUT `x-amz-meta-sha256` ve `x-amz-meta-stamp` yazar, `x-amz-checksum-sha256` gönderir (B2 varsayılan saklamalı kovada zorunlu), kilit başlığı göndermez; ardından sürüm listesinde `versionId` ve boyut denetlenir, yerelde `backups/ops/OFFSITE-SHA256SUMS` (`shasum -a 256 -c` uyumlu) ve `backups/ops/<stamp>.offsite.json` yazılır. Yükleme düşerse koşu başarısızdır ve saklama koşmaz; budama X14'teki kuralla yine koşar. Sunucu kimliği yalnız yazıp listeler; eski sürümleri kovanın varsayılan Object Lock saklaması korur. Özel anahtar sunucuda bulunmaz (`npm run secret-scan`). Anahtarsız ya da yanlış anahtarla çözme düşer ve hedefe dosya bırakmaz. Geri yükleme `scripts/restore-offsite.sh` ile yapılır: okuma anahtarı yalnız kabuktan (`RESTORE_S3_*`), nesne `--key` ile (varsayılan üretimin adı), çözme stok `age -d` ile. [ADR-0015 §4] [AC22.2] [AC22.3] [AC22.4] [AC22.5]
- **X16** İzleme API sürecindedir ve yalnız işçi açıkken çalışır (O8). `MONITOR_INTERVAL_MS` (varsayılan 5 dk) arayla dört kapalı koşula bakar. (1) Bayat yedek: son başarılı `ops` koşusu `BACKUP_MAX_AGE_HOURS`'tan (varsayılan 26, 1–720) eskidir; hiç başarılı koşu yoksa ya da son başarı 1 dakikadan fazla ileri tarihliyse süre izlemenin ilk açılışından sayılır ve bu zaman yeniden başlatmada korunur; 1 saatten yeni bir `running` kaydı koşulu erteler. (2) İşçi: üst üste hatalı tur sayısı `MONITOR_WORKER_FAILED_TOURS`'a (varsayılan 3, 1–100) ulaşır. (3) Ölü onay e-postası (O5) sayısı 0'dan büyüktür. (4) Sertifika: `cert.json` `WARN` ya da `FAIL` der ve 48 saatten eski değildir. Her yeni koşul `ALERT_EMAIL_TO`'ya tek e-posta olur; konu `SpendGate alert: <koşul>`, gövde yalnız koşul adı, varsa sayı ve zamandır. Canlı kontrol yığınının (X11) uyarısı aynı alıcıya `SpendGate alert [livecheck]: <koşul>` konusuyla gider; etiket canlı kontrolün compose dosyasında sabittir (`ALERT_SUBJECT_TAG`, kabul edilen tek değer `livecheck`), varsayılan compose bu adı geçirmez ve `.env`'den gelmez. Bastırma kaydı yalnız gönderim başarılı olunca yazılır ve yeniden başlatmada korunur; kapanan koşul unutulur, yeniden çıkarsa yeni e-posta gider. Teslim en az bir kezdir: gönderimden sonra kayıt yazılamazsa aynı uyarı yeniden gidebilir. Turun girdileri (`run.json`, `cert.json`, ölü mektup sayısı, başlangıç kaydı) ayrı ayrı okunur: okunamayan girdi yalnız kendi koşulunu değerlendirilemez kılar; o koşul ne açılır ne kapanır, bastırma kaydı korunur. Öbür koşullar değerlendirilir ve e-postaları gider; tur yine hatalı sayılır ve nabız atılmaz. Örneğin veritabanı düşükken ölü mektup sayısı okunamaz, işçi koşulu yine e-postalanır. Bastırma kayıtları okunamazsa tur bütünüyle hatalıdır ve e-posta gitmez. `ALERT_CHANNEL=disabled` iken koşul yalnız ilk çıktığında bir kez loglanır. Uyarı SMTP'si `ALERT_SMTP_PROBE_MS` (varsayılan 60 dk) arayla e-posta göndermeden yoklanır; başarısızlıkta 30 sn arayla 3 deneme, sonra 5, 10, 20 ve 60 dk beklenir; gönderilen uyarı başarılı yoklama sayılır. Aynı anda tek yoklama koşar. `HEARTBEAT_URL` doluysa her turda gövdesiz bir GET atılır (zaman aşımı 10 sn). Bunun için tur hatasız olmalı, aktif koşul bulunmamalı ve uyarı kanalı ya kapalı olmalı ya da son 2 saatte başarılı yoklama veya gönderim görmüş olmalıdır. Her tur bu kararı, URL'den bağımsız olarak, `monitor_state/health.json`'a (`at`, `beat`) atomik yazar; hatalı tur `beat:false` yazar. Nabzın ikinci kaynağı `ops`'tur: başarılı bir koşudan sonra, bu kayıt `beat:true` diyorsa ve en çok 15 dakika eskiyse (1 dakikadan fazla ileri tarihli kayıt bayat sayılır) tek bir GET atar. `ops` kaydı salt okunur bağlar. Kayıt yok, bozuk, bayat ya da sağlıksızsa veya koşu başarısızsa `ops` nabız atmaz; kararını yalnız `ops.heartbeat` satırında (`record`, `sent`) loglar. Açılışta yoklama ilk turdan önce koşar, bu yüzden yeniden başlatma nabzı kesmez. Açılış yoklaması geçici olarak düşerse yukarıdaki geri çekilme uygulanır ve ilk sağlıklı turda nabız döner. Üç deneme de düşerse kesinti yaklaşık 10 dakikadır, Healthchecks'in 35 dakikasının altındadır. `WORKER_ENABLED=false` iken izleme kapalıdır: uyarı yoktur, turdan nabız atılmaz, sağlık kaydı yazılmaz; kayıt bayatladığı için `ops`'un nabzı da durur. URL gizlidir, loglanmaz; açılış logu yalnız `external heartbeat: configured` ya da `none` der. **Sınır:** nabız yoksa içeriden uyarı SMTP'ye ve makinenin ayakta olmasına bağlıdır; makine tamamen kapanırsa ya da SMTP arızalanırsa hiçbir uyarı gitmez. Bastırma kayıtları (`monitor_state`) okunamazsa da uyarı gitmez; tur hatalı olduğu için yalnız nabız kesilir. Nabız varken de, koşul açıkken makine çökerse ayrı haber gelmez. [ADR-0015 §5] [ADR-0015 §6] [AC22.6] [AC22.7] [AC22.8]

### Değerlendirme (V)
- **V1** `npm run eval -- --adapter=<fake|anthropic|gemini> --set=<manifest>` uygulama veritabanından bağımsız, ayrı bir geliştirici aracıdır (`src/eval/`). Kendi yapılandırmasını okur (`env.ts`'i değil), `NODE_ENV=production` altında çalışmayı reddeder; gerçek adaptör anahtarı ya da modeli yoksa eksik değişkenleri adıyla söyleyip sıfırdan farklı kodla durur. [AC17.1] [AC17.6] [AC17.8]
- **V2** Her vaka üretimdeki port, Zod şeması ve domain doğrulamasından, yükleme yoluyla paylaşılan aynı kapıdan geçer. Mükerrer kapısı veritabanı ister; düzenekte anahtar her zaman boş sayılır ve rapor `DUPLICATE_CONFLICT` için "ölçülmedi" yazar. [AC17.1]
- **V3** XML eşli vakada doğru cevap Dilim 15 ayrıştırıcısının çıktısıdır ve yalnız temiz bir eşleme (XML'e özgü sebep yok, `PARSE_FAILED` yok) doğru cevap olabilir; olmayan vaka manifest hatasıdır, sessizce çıkarılmaz. Karşılaştırma tam sayı birebirdir: VKN/TCKN, fatura no (D1 anahtarı biçiminde), tarih, para birimi, belge iskontosu, net, KDV, brüt, tevkifat, ödenecek, satır sayısı ve her satırın miktar, birim fiyat, iskonto, KDV oranı, net, KDV ve tevkifat oranı. Alan doğruluğu alan başına doğru/beklenen sayısıdır; şema dışı cevapta bütün alanlar, eksik satırda o satırın alanları yanlıştır. [AC17.2]
- **V4** Rapor (JSON + Markdown) sonuçları köken ve tür ("dijital PDF" / "tarama-fotoğraf") bazında ayrı tablolarda verir: düzeltmesiz `EXTRACTED` oranı, alan doğruluğu, karantina dağılımı, gecikme ve belge başı maliyet; harmanlanmış tek skor yoktur. Sette `real` vaka yoksa rapor "Bu rapor sağlayıcı seçimine dayanak olamaz" uyarısıyla başlar; sentetik belgeler ASCII basıldığı için Türkçe karakter okumayı ölçmediği yazılır. [AC17.3]
- **V5** Birim fiyatlar kaynak URL'si ve alındığı tarihle `src/eval/pricing.json`'dadır; isteğe bağlı geçerlilik aralığıyla koşu tarihine göre seçilir, aynı güne iki fiyat düşerse dosya reddedilir. Rapor modelin her fiyat girdisini geçerlilik aralığıyla listeler ve koşuda uygulananı işaretler. Maliyet tam sayı (1e-8 USD) hesaplanır. Geçerli fiyat yoksa, istek kademe eşiğini aşıyorsa ya da düşünme token'larının çıktıya dahil olup olmadığı belgede yazılı değilse (Gemini) maliyet "hesaplanmadı" ve sebebiyle basılır. [AC17.4]
- **V6** İkinci sağlayıcı (Gemini Interactions API) aynı porttan, aynı sistem istemi ve veri sarmalamasıyla çağrılır; araç verilmez, istek sunucuda saklanmaz (`store: false`). Yalnız yapılandırılmış alanlar okunur: önce durum, sonra tek bir model çıktısındaki tek metin; yanıt metninde arama yapılmaz. Zaman aşımı, şema dışı çıktı, sağlayıcı hatası, kesilmiş çıktı ve bilinmeyen biçim `PARSE_FAILED`'dır. [AC17.5]
- **V7** CI'da `npm run check` düzeneği fake adaptör ve sentetik setle koşar; dış ağa çıkılmaz ve rapor yazılmadan önce kendi şemasıyla doğrulanır. [AC17.6]
- **V8** `real` kökenli vaka bir sağlayıcıya yalnız `EVAL_REAL_DATA_CONFIRMED=kvkk` ile, Gemini'ye ayrıca `EVAL_GEMINI_PAID_TIER=confirmed` ile gönderilir; eksikse koşu hiçbir çağrı yapmadan durur. Girdi ya da kâhin yolu, sembolik bağlar çözüldükten sonra `eval/private/` altına düşen ve kökeni `real` olmayan vaka manifest hatasıdır; koşu vaka kimliğiyle, hiçbir çağrı yapmadan durur. Rapor bunların beyan olduğunu, doğrulanmadığını yazar. Yurt dışına veri aktarımı sorusu açıktır. [AC17.8]
- **V9** `eval/` altında git'te yalnız `eval/synthetic/` bulunur; `eval/private/` `.gitignore`'da, `eval/` `.dockerignore`'dadır; iki dosyada da `eval/` ya da `eval/private/`'ı geri açan bir `!` satırı bulunamaz; `npm run check` bunu denetler. [AC17.7]

## 6. Kapsam Dışı (v2.0.0)

- Canlı GİB/entegratör bağlantısı, e-Arşiv XML, ZIP/zarf; ERP/muhasebe aktarımı, banka ödeme talimatı. [ADR-0004 §1] [ADR-0008 §10]
- Çok seviyeli onay, bütçe aşım onayı, onay delegasyonu/vekalet, bütçe devri (rollover). [ADR-0004 §1]
- Multi-tenant ve SSO. [ADR-0004 §1]
- Döviz, stopaj, ÖTV/ÖİV (bu içerik UNSUPPORTED_CONTENT olur). [ADR-0004 §1] [AC1.7]
- Kısmi ters kayıt. [ADR-0002 §5]
- SMS ve operatöre itme bildirimi (e-posta, SMS); teslim edilemeyen onay e-postası yalnız Masa'da görünür (O5). İşletim adresine yalnız sayıyı taşıyan uyarı gider (X16). [ADR-0005 §5] [ADR-0011 §1] [ADR-0015 §5]

## 7. v1'den Farklar

| v1 ifadesi | v2.0.0 | Değiştiren |
|---|---|---|
| Başlık: "Çelişkide üstteki kazanır … bu dosya" (v1.0 metni donuk) | Şartname güncel, referanslı özettir; v1 arşivdedir | [ADR-0008 §2] |
| §2: "kayıt/davet akışı yoktur", kullanıcılar seed edilir | FINANCE kullanıcı/departman açar (U1); production'da tek seed hesap | [ADR-0004 §1] [ADR-0007 §8] |
| §2: APPROVER linki yalnız outbox'ta | Link e-postayla gider (A2, O1) | [ADR-0005 §1] |
| §3: `outbox_messages` "gönderim yok" | Teslimat kolonları ve token bağı (O1–O5) | [ADR-0005 §1] [ADR-0005 §4] |
| §3: `users` ve `departments` pasif/arşiv alanı taşımaz | `disabled_at`, `archived_at` (U2, U4) | [ADR-0004 §4] |
| §4 satır 2: tevkifat ve belge altı iskonto → UNSUPPORTED_CONTENT | Hesaplanır (M6–M8); yalnız TRY dışı ve oran dışı karantina | [ADR-0004 §5] |
| §4 satır 9–10: dönem koşulu yok | Kapalı dönem SUBMIT'i 409 `PERIOD_CLOSED` | [ADR-0004 §5] |
| A2: "v1.0'da e-posta gönderilmez" | SMTP ile gönderilir; ham link yalnız SUBMIT yanıtında | [ADR-0005 §1] [ADR-0005 §4] |
| A4: periyodik tarama (otomatik işçi yok) | Otomatik işçi, `SKIP LOCKED` | [ADR-0005 §6] |
| §6: tevkifat ve belge altı iskonto kapsam dışı | Kapsamda | [ADR-0004 §1] [ADR-0004 §5] |
| §6: dönem kapatma kapsam dışı | Kapsamda (P1–P3) | [ADR-0004 §1] [ADR-0004 §5] |
| §6: dosya hash'iyle erken mükerrer kapsam dışı | Kapsamda (F2) | [ADR-0004 §1] [ADR-0004 §4] |
| §6: gerçek e-posta gönderimi kapsam dışı | E-posta kapsamda; SMS dışarıda | [ADR-0004 §1] [ADR-0005 §1] |
| §6: kullanıcı yönetim ekranı kapsam dışı | Kapsamda (U1–U5) | [ADR-0004 §1] |
| AC1.7: tevkifat satırı → UNSUPPORTED_CONTENT | Tevkifat geçerli; USD hâlâ karantina | [ADR-0004 §5] [AC10.1] |
| Gerçek dosya yok (yalnız fake çıkarım) | PDF/PNG/JPEG yükleme ve önizleme (F1–F4) | [ADR-0004 §1] |
| Origin ve rate-limit yok | H1–H3 | [ADR-0005 §8] [ADR-0005 §9] |
| Paketleme ve açılış kapısı yok | Konteyner, migration kapısı, yedek/restore (X1–X7) | [ADR-0006 §1] [ADR-0007 §1] [ADR-0007 §6] |
| Para tablolarında `currency` yok | `currency = 'TRY'` CHECK'i | [ADR-0003 §3] |

## 8. Ek — Kaynağı Henüz Bağlanmamış Davranışlar

> Bu ek kural **değildir** ve ADR/AC referans denetimine girmez; her satır `[#N]` taşır. v2.0.0'da kodda olup hiçbir ADR bölümüne ya da AC'ye bağlı olmayan davranışları eksiksiz göstermek için vardır. Her satır, davranışı bir ADR'ye/AC'ye bağlayacak issue'yu taşır; bağlandığında satır §5'e taşınır.

| Davranış | Issue |
|---|---|
| Dönem, Europe/Istanbul ayı bitmeden kapatılamaz: 409 `PERIOD_NOT_ENDED`. | [#40] |
| Arşivli departmanda SUBMIT 409 `DEPARTMENT_ARCHIVED`; karantinadaki belge CORRECT ile başka departmana taşınabilir. | [#40] |
| `PUT /envelopes` eksik zarfı oluşturur (upsert); arşivli departman reddedilir. | [#40] |
| Negatif satır net'inde KDV 0'dır ve satır ARITHMETIC_MISMATCH'e düşer. | [#41] |
| Desteklenen tevkifat oranları (onda bir) `{0, 2, 3, 4, 5, 7, 9, 10}`; dışındaki oran UNSUPPORTED_CONTENT. | [#41] |
| Çıkarım şeması sınırları (1–500 satır, birim fiyat ≤ 1e9 kuruş, miktar ≤ 1e9 milli, tarih 1900–2100, fatura no 1–64) aşılırsa PARSE_FAILED. | [#41] |
| CORRECT, `file_sha256`'yı da yeniden denetler; canlı sahibi varsa DUPLICATE_CONFLICT. | [#41] |
| DUPLICATE_CONFLICT audit'i çakışan anahtarı `after.duplicateKey` ile yazar: `D1` \| `ETTN` \| `FILE` (birden çoğu tutuluyorsa bu sırayla ilki; `FILE` yalnız CORRECT'te). | [#79] |
| Oturum ömrü 12 saattir. | [#42] |
| Onay token'ının DB'de yalnız SHA-256 hash'i saklanır. | [#42] |
| FINANCE'in belirlediği yeni şifre 12–256 karakterdir. | [#42] |
| Pasif kullanıcıya pasifleştirme/şifre yenileme 409 `USER_DISABLED`. | [#42] |
| Departman adı büyük/küçük harfe duyarsız tekildir (409 `DEPARTMENT_ALREADY_EXISTS`); e-posta tekildir (409 `EMAIL_ALREADY_EXISTS`). | [#42] |
| İşçi turu varsayılan 60 sn'dir (`WORKER_INTERVAL_MS`, 100 ms – 1 saat); outbox partisi 20 satırdır. | [#43] |
| Zaman damgaları UTC `timestamptz` saklanır, Europe/Istanbul gösterilir. | [#43] |
| Onaycının gördüğü düzeltme geçmişi aktörün yalnız rolünü gösterir, e-postasını göstermez. | [#43] |
| Belge listesi ve masa en fazla 200 satır; defter sayfası 1–100, varsayılan 25. | [#43] |
