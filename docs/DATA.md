# SpendGate — Veri Envanteri

Bu belge SpendGate'in tuttuğu kişisel veriyi, ne kadar tuttuğunu ve sistem dışına çıkan her akışı listeler (AC20.3, ADR-0013). **Hukuki uygunluk iddia etmez.** Açık sorular "hukukçuya sorulacak" diye işaretlidir. `tests/data-inventory.test.ts` şemadaki her metin ve jsonb sütununun burada ya da testin "kişisel olmayan" listesinde yer aldığını denetler.

## 1. Kişisel veri taşıyan tablolar ve alanlar

| Tablo.alan | Ne | Saklama |
|---|---|---|
| `users.email` | Personelin iş e-postası | Süresiz; hesap silinmez, pasife alınır (ADR-0004 §4). |
| `users.password_hash` | scrypt hash (gizli değer) | Süresiz; şifre yenilenince değişir. |
| `sessions.id` | Oturum token'ının SHA-256'sı (gizli değer) | 12 saat; süresi geçen satırı işçi siler. |
| `departments.approver_email`, `departments.backup_approver_email` | Onaycı ve yedek onaycının e-postası | Süresiz; departman silinmez, arşivlenir. |
| `approval_tokens.approver_email` | Linkin gönderildiği adres | Süresiz. |
| `approval_tokens.token_hash` | Onay token'ının SHA-256'sı (gizli değer) | Süresiz; token tüketilince ya da süresi dolunca geçersizdir. |
| `documents.supplier_tax_id` | Tedarikçi VKN'si ya da gerçek kişiyse TCKN'si | Süresiz (satır silinmez). Listelerde, defterde, CSV'de ve onaycı ekranında TCKN maskelidir (ADR-0013 §2). |
| `documents.supplier_name` | Tedarikçi adı; gerçek kişide ad soyad | Süresiz. |
| `documents.file_name` | Yükleyenin verdiği dosya adı (kişisel bilgi içerebilir) | Süresiz. |
| `documents` dosyası (depo `ab/<sha256>`) | Faturanın kendisi: TCKN, ad, adres, imza | `DISCARDED` ve `QUARANTINED`/`PARSE_FAILED` belgede, saklama işi çalıştırıldığında `DISCARDED_RETENTION_DAYS` (varsayılan 90 gün) dolunca işaretlenir; temizlik işi çalıştırıldığında, başka işaretsiz satır göstermiyorsa silinir. İşler elle çalıştırılır (ADR-0013 §3). Öbür durumlarda süresiz. |
| `document_lines.description` | Kalem açıklaması (kişisel bilgi içerebilir) | Süresiz. |
| `audit_events.before`, `audit_events.after` | Düzeltmenin eski/yeni değerleri (`supplier_tax_id` dahil), durum geçişleri | **Süresiz**, yalnız ekleme alır; silinmez, anonimleştirilmez (ADR-0013 §1). |
| `admin_events.before`, `admin_events.after` | Kullanıcı ve departman anlık görüntüleri (e-postalar) | **Süresiz**, yalnız ekleme alır (ADR-0012 §1). |
| `outbox_messages.recipient`, `outbox_messages.body`, `outbox_messages.last_error` | Alıcı adresi, e-posta gövdesi (fatura no + link), SMTP hata metni (adres içerebilir) | **Süresiz**. |
| `ledger_entries.reason` | Ters kayıt gerekçesi (serbest metin) | **Süresiz**, yalnız ekleme alır (ADR-0002 §5). |

Yalnız ekleme alan dört tablonun (`audit_events`, `admin_events`, `outbox_messages`, `ledger_entries`) saklama süresi ve anonimleştirme yükümlülüğü: **hukukçuya sorulacak** (#99).

## 2. Sistem dışına çıkan akışlar

| Akış | Ne çıkar | Nereye | Not |
|---|---|---|---|
| LLM sağlayıcısı (Anthropic) | PDF/PNG/JPEG faturanın baytları (dosya adı gönderilmez) | Sağlayıcının API'si, yurt dışı | e-Fatura XML'i hiçbir zaman gönderilmez (ADR-0010). Değerlendirme düzeneği (`npm run eval`) ayrı bir araçtır; gerçek fatura yalnız `EVAL_REAL_DATA_CONFIRMED=kvkk` ile gider. |
| SMTP | Onaycı adresi, fatura no, onay linki (ham token linkin içindedir) | Yapılandırılan SMTP sunucusu | Gövdede TCKN ve tutar yoktur. |
| Defter CSV'si | Maskeli TCKN, VKN, varsa tedarikçi adı, fatura no, tutarlar, ters kayıt gerekçesi | FINANCE'in indirdiği dosya | Sistem dışına çıktıktan sonra SpendGate'in denetiminde değildir. |
| Ham dosya indirme | Faturanın kendisi (TCKN tam) | Oturumlu personel ya da o belgenin geçerli onay token'ı (F4) | Onaycı dosyada TCKN'yi tam görür (ADR-0013 §2). |
| Yedek | Veritabanı dökümü, dosya arşivi, manifest | Yedeği alanın seçtiği yer | Dilim 22'den sonra: şifreli dış yedek deposu. İşaretli satırların dosyası yedekte bulunmayabilir (ADR-0013 §6). |
| Nabız ucu | — | — | Dilim 22'den sonra: dış nabız ucuna yalnız sağlık sinyali gider; ayrıntısı o dilimde eklenecek. |

Yurt dışına veri aktarımı (LLM sağlayıcısı, olası yedek deposu): **hukukçuya sorulacak**.

## 3. Loglar

API ve işçi loglarına kişisel veri ve gizli değer yazılmaz: hata yalnız sınıf adı ve kısa kodla basılır (ADR-0013 §8). Süreç satır başına tek JSON nesnesi yazar; istek satırı rota şablonunu, durum kodunu, süreyi, sunucunun ürettiği istek kimliğini ve oturum varsa yalnız kullanıcı id'sini taşır. URL, sorgu dizesi, e-posta ve IP yazılmaz (ADR-0014 §5–§7). TLS vekilinin erişim logu yoktur, hata logu kapalıdır (ADR-0014 §8). Bunu `tests/log-privacy.test.ts` API'yi ayrı süreç olarak çalıştırıp akışın tamamında denetler; her satırın JSON olduğunu da doğrular.
