# SpendGate — İşletim Kılavuzu

Bu belge, kurulumdan sonra elle yapılan işletim adımlarını toplar. Dilim 20 saklama ve temizlik bölümüyle başlar; kurulum, yükseltme, yedek ve restore bölümleri Dilim 22–24'te eklenir (AC24.6).

## Dosya saklama ve temizlik (ADR-0013 §3–§6)

İki iş vardır. **Saklama işi yalnız işaretler, temizlik işi yalnız siler.** İkisi de `--apply` verilmezse kuru çalışır: hiçbir şey yazmaz ya da silmez, yalnız sayıları ve kimlikleri basar. İşler zamanlanmamıştır; elle çalıştırılır.

Compose kurulumunda (API ile aynı imaj, ortam ve depo hacmi):

```sh
docker compose run --rm --no-deps api node dist-server/file-retention.mjs mark            # kuru
docker compose run --rm --no-deps api node dist-server/file-retention.mjs mark --apply
docker compose run --rm --no-deps api node dist-server/file-retention.mjs clean           # kuru
docker compose run --rm --no-deps api node dist-server/file-retention.mjs clean --apply
```

Geliştirme makinesinde: `npm run retention:mark` ve `npm run retention:clean`. `spendgate_dev` ya da `var/storage/spendgate_dev` üzerinde `--apply` reddedilir (çıkış 2).

Ayarlar (ikisi de 0 ya da daha büyük tam sayı):

- `DISCARDED_RETENTION_DAYS` (varsayılan 90): `DISCARDED` ya da `PARSE_FAILED` olduktan kaç gün sonra dosya işaretlenir.
- `FILE_CLEANUP_GRACE_HOURS` (varsayılan 24): sahipsiz dosya kaç saatten eskiyse silinir.

Sıra ve kurallar:

1. Önce `mark` kuru, sonra `mark --apply`. Rapordaki "no start event" satırları hiçbir zaman işaretlenmez; bu satırlar incelenmelidir.
2. Sonra `clean` kuru; "orphan" listesine bakılır, sonra `clean --apply`. Atlanan (`skipped`) dosyalara dokunulmaz.
3. **`clean`, yedek alınırken çalıştırılmaz.** Yedek, manifest ile arşiv arasında dosya sayısını karşılaştırır; arada silinen dosya yedeği düşürür.
4. İşaretli belgenin önizlemesi 410 döner. Aynı dosya yeniden yüklenebilir.

Çıkış kodları: 0 başarılı, 1 kullanım ya da ayar hatası, 2 geliştirici verisinde `--apply` reddi.
