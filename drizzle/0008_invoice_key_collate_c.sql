-- #9 / AC6.2: recompute the D1 key with the locale-independent twin of normalizeInvoiceNo.
-- The class lists exactly the code points of JS \s (the pre-#9 rule); both COLLATE "C" clauses make regexp/translate/upper ASCII-only whatever the database locale (tr_TR included).
-- PARSE_FAILED rows keep their NULL key. A live-key collision aborts atomically on documents_duplicate_key_idx (23505).
UPDATE "documents"
SET "invoice_no_normalized" = upper(translate(regexp_replace("invoice_no" COLLATE "C", '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff-]+', '', 'g'), 'ıİ', 'iI') COLLATE "C")
WHERE "invoice_no" IS NOT NULL
	AND "invoice_no_normalized" IS NOT NULL
	AND "invoice_no_normalized" IS DISTINCT FROM upper(translate(regexp_replace("invoice_no" COLLATE "C", '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff-]+', '', 'g'), 'ıİ', 'iI') COLLATE "C");
