# Dilim 19 — Keşif ve Ön Koşul Kanıtı

Dal: `slice/19-admin-audit`. Bu dosya dalın ilk commit'idir (AC13B.5).
Satır biçimi: `KARŞILANDI: <kanıt>` / `ENGEL: <eksik>` / `İSTEĞE BAĞLI YOK: <sonuç>`; sonradan tamamlanacak kanıt `| KALAN: <adım>` ile yazılır.
Keşif 2026-12-15'te `main` (`9f525f2`) üzerinde, `0 diff` iken yapıldı.

## Ön koşullar

`docs/ROADMAP.md` Dilim 19 bölümünde `G…` ya da `K…` kimliği yoktur; cevaplanacak ön koşul satırı yoktur.

## Keşif olguları (`dosya:satır`)

- Yönetim uçları `src/server/admin.ts:33-83`, `/admin` altında; FINANCE middleware `:34`. Yeni önek gerekmez (`src/contracts/api-prefixes.ts:14` `/admin`).
- `src/server/admin-store.ts` 186 satır: `createUser:48` ve `createDepartment:131` transaction dışında; `updateDepartment:151-169` unique ihlalini `db.transaction` dışında yakalar; `lockUser:36-43` ve `lockDepartmentRow:141-148` `FOR UPDATE`. `disableUser:91-118` ve `archiveDepartment:172-186` tek yönlü.
- Oturum: `src/server/session.ts:19-33` pasif hesabı reddeder; `startSession:66-79` hash ve `disabled_at`'i `FOR SHARE` ile yeniden okur.
- Seed: `src/db/seed-production.ts:48-57` ilk FINANCE'i tek transaction'da açar; `src/db` → `src/server` importu emsali `seed-production.ts:5`. `audit_events.actor_id` NULL = SYSTEM emsali `src/db/schema-documents.ts:220-221`.
- Append-only: `reject_append_only_mutation` `drizzle/0001_documents_and_audit.sql:59-64` (drizzle-kit çıktısının sonuna elle eklenmiş; `drizzle/0003_budget_ledger.sql:75` aynı). Test kalıbı `tests/approval.test.ts:108-123` (`23001`, `/is append-only/`). Son migration `0025_approvers_contract` (journal idx 25).
- Sayfalama: `src/contracts/budget.ts:41-52`, `src/server/ledger-query.ts:44-63` (offset, `{page, pageSize, total, rows}`), istemci `src/client/screens/budget/ledger-entries.tsx:13-94`.
- Arşiv denetimi `src/server/department-guard.ts:17-26` (`archived_at` `FOR SHARE` ile okunur); geri alınan departmanda yükleme kendiliğinden açılır.
- #94: `departmentInputSchema.backupApproverEmail` `.default(null)` `src/contracts/admin.ts:34`; alanı göndermeyen PUT yedek onaycıyı siler.
- Yedek ve restore: `scripts/backup.sh:56-62` dump TOC'unda append-only trigger'ları arar; `scripts/restore-drill.sh:218` kaynakta boş olmaması gereken tablolar, `:252-255` append-only red denemeleri; kaynak fixture `tests/restore-drill-fixture.test.ts`. `backup-manifest` tabloları `information_schema`'dan okur.
- Arayüz: `src/client/screens/admin/sections.tsx:97-109,160-169` eylem düğmeleri yalnız aktif satırda. "Tek yönlü" ifadeleri `docs/DESIGN.md:406` ve `docs/PRODUCT.md:252`.
- Testler `fileParallelism: false` (`vitest.config.ts`); `truncateTestTables` `TRUNCATE … CASCADE` (`tests/db-guard.ts:24`).

## Ürün sahibi kararları (plan onayı, 2026-12-15)

Ürün sahibi bu kararları plan onayıyla verdi (eleştirmen bulguları 1–9 dahil); ADR-0012 bu yüzden **Accepted** yazılır ve yalnız bu kararları içerir.

1. `admin_events`: `actor_id` boş geçilebilir (NULL = SYSTEM) + `CHECK (actor_id IS NOT NULL OR event = 'USER_CREATED')`; `subject_kind` `USER | DEPARTMENT`; `subject_id` FK'siz; sekiz olay `USER_CREATED`, `USER_PASSWORD_RESET`, `USER_DISABLED`, `USER_ENABLED`, `DEPARTMENT_CREATED`, `DEPARTMENT_UPDATED`, `DEPARTMENT_ARCHIVED`, `DEPARTMENT_UNARCHIVED`; `before`/`after` jsonb; UPDATE/DELETE mevcut trigger fonksiyonuyla reddedilir. Tek adımlı migration `0026`.
2. Production seed ilk FINANCE için aynı transaction'da `USER_CREATED` yazar, aktör NULL. Dev seed'leri olay yazmaz. Listede aktör "Sistem"/"System".
3. Onaycı ve yedek onaycı değişikliği `DEPARTMENT_UPDATED`'dır (tam önce/sonra `{name, approverEmail, backupApproverEmail}`); değişiklik içermeyen PUT da yazılır.
4. #94 bilinçli kabul (park): alanı göndermeyen PUT yedeği siler; bu `backupApproverEmail x → null` olarak kaydedilir; davranışı belgeleyen test vardır.
5. Şifre ve hash yazılmaz: yazıcı yalnız tipli anlık görüntü alır; şifre olaylarında `before`/`after` NULL.
6. İşlem ve olay aynı transaction'dadır; unique ihlali transaction dışında yakalanır (409, olay yok).
7. `POST /admin/users/:id/enable {password}`: yeni şifre zorunlu; `disabled_at = NULL`, yeni hash, oturumlar silinir, rol değişmez; aktif 409 `USER_ACTIVE`, yok 404.
8. `POST /admin/departments/:id/unarchive`: aktif 409 `DEPARTMENT_ACTIVE`, yok 404; geçmiş satırlara dokunulmaz.
9. `GET /admin/events?page&pageSize&event&subjectKind` (1–100, varsayılan 25; yeniden eskiye); yanıt Zod kontratından geçer, `before`/`after` yalnız anlık görüntü alanlarını taşır.
10. `src/domain/` değişmez. #93 düzeltilmez; PR gövdesine `vite build` ana chunk boyutu önce/sonra yazılır. 15 dosya sınırı aşılır (Dilim 17–18 emsali).

## Kapanış kanıtı (`/slice-finish` adım 1a, 2026-12-15)

`node scripts/check-skips.mjs --changed main` çıktısı:

```
check-skips: 1 problem(s)
  tests/restore-drill-fixture.test.ts: geçen=0 atlanan=1 başarısız=0
```

Test `ci: skip` ile allowlist'te (#47) ve yalnız `SPENDGATE_DRILL_FIXTURE=1` ile, yani `npm run drill:restore` içinde koşar. Ürün sahibi kararı: adım 1a aşağıdaki drill raporuyla geçer; `check-skips` ve allowlist değişmez, `--changed`'ın drill kanıtını tanımaması #47'ye yorum olarak yazıldı.

Kanıt `backups/20261215T201655Z/drill-report.txt`:

- `:3` `commit: f3b624d2f5818ba36f1efd257177d10ab943cadc` (bu kapanıştaki düzeltmeden önceki HEAD)
- `:4` `mode: fixture (spendgate_drill_src_test -> spendgate_restore_drill_test)`
- `:10` `rows public.admin_events = 1`
- `:51` `rejected: UPDATE admin_events`, `:52` `rejected: DELETE FROM admin_events`
- `:56` `npm run check: PASS`, `:57` `npm run test:e2e: PASS` (raporun son satırı)

Fixture testi drill'in ilk adımında koşar (`scripts/restore-drill.sh:213`); başarısız olsaydı drill `source fixture failed` ile dururdu ve rapor Phase A/B'ye ulaşmazdı.

## ADR-0006 provası (`/slice-finish` adım 4a, 2026-12-15)

`spendgate_dev_copy` (`pg_dump --format=custom spendgate_dev | pg_restore`): `__drizzle_migrations` 26 → `db:migrate` → 27; `admin_events_append_only` trigger'ı var; `db:check` "migration gate: database matches the journal". `spendgate_dev`: 26 → `db:migrate` → `db:check` aynı çıktı; son kayıt `27 | f82044dac4377280408992bf48fcd84499ad63c4114e8f0d7aee0e4ead463c9c | 1797364738085`. `dropdb spendgate_dev_copy`.

## Canlı kontrol (onay 2026-12-16 00:02)

Yığın `LLM_ADAPTER=fake COMPANY_TAX_ID=1234567890 npm run dev:server` + `npm run dev:client`, `spendgate.localhost:5175`, `spendgate_dev`. UI adımlarını eleştirmen yerleşik tarayıcıda, terminal ve `psql`'i ürün sahibi yürüttü.

- `admin_events` 0'dan başladı; 9 satır, sırayla: `DEPARTMENT_CREATED`, `DEPARTMENT_UPDATED` (yedek `null` → `canli19-yedek@…`), `DEPARTMENT_UPDATED` (`before` = `after`), `DEPARTMENT_ARCHIVED`, `DEPARTMENT_UNARCHIVED`, `USER_CREATED`, `USER_PASSWORD_RESET` (`before`/`after` NULL), `USER_DISABLED`, `USER_ENABLED` (`role` iki tarafta `OPERATOR`). Hepsinde `actor_id` dolu.
- Sır sorgusu (`scrypt|hash|password|sifre`) = 0.
- Yeniden açmada boş şifreyle gönderim engellendi; eski şifre "eşleşmedi", yeni şifreyle giriş 200.
- AC19.5: geri alınan departman yükleme seçicisinde göründü; `POST /documents` 201, `tevkifat.xml` `EINVOICE_XML` `EXTRACTED`; sonra elden çıkarıldı (`psql`: `DISCARDED | tevkifat.xml | Canli Kontrol 19`).
- Listeden sapma: `temel-kdv-sifir.xml` Dilim 18'de POSTED olduğu için (`docs/discovery/slice-18.md:106`) F2 gereği 409 `DUPLICATE_FILE` alırdı; yerine `tests/fixtures/einvoice/tevkifat.xml` kullanıldı. Ön sorguda (ettn / invoice_no / file_sha256) yalnız `REJECTED | 1` vardı.
- OPERATOR: Yönetim bağlantısı yok; `GET /admin/events` 403 `FORBIDDEN`.
- Süzgeçler: Yeniden açıldı 1, Departman 5, Tümü 9; yeniden eskiye; Önceki/Sonraki pasif. Teyit pencerelerinde ilk odak Vazgeç, yeniden açmada şifre alanı.
- EN: başlık, süzgeçler, olay adları, "No change", "Password only", "Re-enable…", "Restore…"; ham anahtar yok. "Sistem"/"System" bu veride görünmez (dev seed olay yazmaz); `tests/seed-production.test.ts` kapsar.
- Gözlenen tuhaflıklar: #101 (süzgeç seçicilerinin erişilebilir adı "Tümü"), #102 (TR → EN'de DoneNotice önceki dilde kalır). Elden çıkarma sonrası seçimin sıradakine atlaması #95'te kayıtlı.

## #93: `vite build` ana chunk

`main` (`9f525f2`) `index-*.js` 503,95 kB (gzip 152,05 kB) → HEAD 512,53 kB (gzip 153,87 kB), +8,58 kB; karar 10 gereği bu dilimde düzeltilmez.
