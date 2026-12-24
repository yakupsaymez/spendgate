# ADR 0012 — Yönetim Denetim İzi ve Geri Alma

- Durum: Accepted
- Durum: Kısmen değiştirildi (ADR-0024 §3)
- Tarih: 2026-12-15
- Kabul: 2026-12-15, ürün sahibi (`docs/discovery/slice-19.md`, "Ürün sahibi kararları"; eleştirmen bulguları 1–9 dahil plan onayı)

## Bağlam

Kullanıcı ve departman yönetimi (Dilim 8) iz bırakmıyordu: yalnız `disabled_at` ve `archived_at` damgaları kalıyordu, kimin ne zaman ne yaptığı yoktu (#23). `audit_events` belge merkezlidir (`document_id NOT NULL`) ve bilerek temiz tutulur. Pasife alma ve arşivleme tek yönlüydü (#22). Bu yüzden yanlışlıkla pasife alınan hesabın e-postası `users_email_unique` nedeniyle bir daha kullanılamıyordu; yanlışlıkla arşivlenen departman da yeni belge alamıyordu. ADR-0004 §4 kullanıcıların silinmediğini ve pasif hesabın 401 aldığını söyler; geri açmayı yasaklamaz. "Tek yönlü" ifadesi yalnız `docs/PRODUCT.md` §8 ekinde ve `docs/DESIGN.md` §8.8'deydi. Dilim 19 (AC19.1–AC19.6) ikisini birlikte açar.

ADR-0001..0011 bu belgede açıkça değiştirilenler dışında aynen geçerlidir.

## Karar

1. **`admin_events` tablosu yalnız ekleme alır.**
   - Sütunlar: `actor_id` (boş geçilebilir, NULL = SYSTEM), `subject_kind` (`USER | DEPARTMENT`), `subject_id` (FK'siz), `event`, `before`/`after` (jsonb), `created_at`.
   - `CHECK (actor_id IS NOT NULL OR event = 'USER_CREATED')`.
   - Sekiz olay vardır: `USER_CREATED`, `USER_PASSWORD_RESET`, `USER_DISABLED`, `USER_ENABLED`, `DEPARTMENT_CREATED`, `DEPARTMENT_UPDATED`, `DEPARTMENT_ARCHIVED`, `DEPARTMENT_UNARCHIVED`.
   - UPDATE ve DELETE, `audit_events` ile `ledger_entries`'teki trigger fonksiyonuyla (`reject_append_only_mutation`) reddedilir.
   - Tek adımlı migration `0026`'dır: yeni tablo olduğu için genişletme/daraltma gerekmez.
2. **Production seed ilk FINANCE için olay yazar.** Aynı transaction'da `USER_CREATED` yazılır, aktör NULL'dır (SYSTEM; `audit_events.actor_id` emsali). Geliştirme seed'leri olay yazmaz. Listede aktör "Sistem" / "System" görünür.
3. **Onaycı ve yedek onaycı değişikliği `DEPARTMENT_UPDATED`'dır.** Olay departmanın tam önce/sonra anlık görüntüsünü (§5) taşır; onaycı alanları `approverEmail` ve `backupApproverEmail`'dir. Değişiklik içermeyen PUT da yazılır: FINANCE'in işlemi kaydedilir.
4. **#94 bilinçli kabul edilir, bu dilimde düzeltilmez.** `departmentInputSchema.backupApproverEmail` `.default(null)` olduğu için alanı göndermeyen PUT yedek onaycıyı siler. Bu silme `DEPARTMENT_UPDATED` olarak `backupApproverEmail x → null` biçiminde kaydedilir; davranışı belgeleyen bir test vardır.
5. **Şifre ve hash hiçbir biçimde yazılmaz.** Yazıcı yalnız tipli anlık görüntü alır: kullanıcı için `{email, role, disabledAt}`, departman için `{name, approverEmail, backupApproverEmail, archivedAt}`. Şifre olaylarında (`USER_PASSWORD_RESET`) `before` ve `after` NULL'dır.
6. **İşlem ve olayı aynı transaction'dadır.** Olay yazılamazsa işlem geri alınır. Kullanıcı ve departman açma da transaction'a alınır. Unique ihlali PostgreSQL transaction'ını bozduğu için transaction dışında yakalanır: yanıt 409'dur ve olay satırı kalmaz.
7. **Pasif kullanıcı yalnız yeni şifreyle yeniden açılır.** Uç: `POST /admin/users/:id/enable {password}`; şifre zorunludur.
   - Hash transaction'dan önce üretilir; hedef satır `FOR UPDATE` ile kilitlenir.
   - `disabled_at = NULL` olur, yeni hash yazılır ve hesabın bütün oturumları silinir; rol değişmez.
   - Aktif hesap `409 USER_ACTIVE`, bilinmeyen hesap 404 alır.
8. **Arşivli departman geri alınır.** Uç: `POST /admin/departments/:id/unarchive`; satır `FOR UPDATE` ile kilitlenir.
   - Aktif departman `409 DEPARTMENT_ACTIVE`, bilinmeyen departman 404 alır.
   - Geçmiş satırlara (belge, defter, audit) dokunulmaz.
9. **FINANCE olay listesini sayfalı ve süzülebilir okur.** Uç: `GET /admin/events?page&pageSize&event&subjectKind`.
   - Sayfa boyutu 1–100'dür, varsayılan 25'tir; sıralama yeniden eskiyedir.
   - Yanıt Zod kontratından geçer: `before`/`after` yalnız anlık görüntü alanlarını taşır, jsonb olduğu gibi dışarı verilmez.
   - Satır aktör e-postasını (SYSTEM için NULL) ve hedef etiketini (kullanıcı e-postası ya da departman adı) taşır.
   - OPERATOR 403, oturumsuz istek 401 alır.
10. **Kapsam sınırları.** `src/domain/` değişmez. #93 (ana JS paketinin büyüklüğü) düzeltilmez; PR gövdesine `vite build` ana chunk boyutu önce/sonra yazılır.

## Sonuçlar

- Her yönetim işleminin kimin tarafından, ne zaman ve neyi değiştirerek yapıldığı veritabanında silinemez biçimde kalır (AC19.1, AC19.2).
- Olayı yazılamayan işlem gerçekleşmez (AC19.3).
- Pasife alma ve arşivleme artık geri alınabilir; pasif hesabın eski şifresi ve eski oturumları yeniden açıldıktan sonra da çalışmaz (AC19.4, AC19.5).
- Bilinen sınır (#94): yedek onaycı alanını göndermeyen bir istemci yedeği siler; iz bunu kaydeder ama engellemez.
