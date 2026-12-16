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

## Yerel ağdan HTTPS: `tls` profili (ADR-0014)

Vekil (Caddy) yalnız TLS sonlandırır; arayüzü yine API sunar. Yalnız vekilin 80 ve 443 portları ağa açılır; API, PostgreSQL ve Mailpit loopback'te kalır.

Kurulumun `.env`'ine (ana makine adı **küçük harf**; `APP_ORIGIN` birebir karşılaştırılır):

```sh
SPENDGATE_TLS_HOST=sunucu.local
SPENDGATE_APP_ORIGIN=https://sunucu.local
SPENDGATE_TRUST_PROXY=true
```

Sonra `docker compose --profile tls up -d`. Önce 80 ve 443'ün boş olduğu denetlenir (`nc -z 127.0.0.1 80`, `nc -z 127.0.0.1 443`; ikisi de 1 dönmeli).

Sertifika yerel sertifika makamındandır:

- Kök sertifika ikinci cihaza elle kurulur: `docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt ./root.crt`. iPhone'da profil kurulur, sonra Ayarlar → Genel → Hakkında → Sertifika Güven Ayarları'nda tam güven açılır.
- Kökün ve aranın **özel anahtarı** yalnız `caddy_data` hacmindedir. Kopyalanmaz, git'e ve düz yedeğe girmez. Hacim silinirse Caddy yeni kök üretir; bütün cihazlar yeni kökü yeniden kurar.
- Ömürler: kök 3600 gün, ara 7 gün, yaprak 12 saat. Ara ve yaprak kendiliğinden yenilenir.

Denetim: `npm run cert:check -- --url https://sunucu.local --ca ./root.crt` (aynı makinede `--address 127.0.0.1` eklenebilir). Kökün kalan günü 30 ve altındaysa `WARN` (çıkış 1); zincir doğrulanmıyorsa `FAIL` (çıkış 2). Uyarının gönderilmesi Dilim 22'dedir.

Sınırlar:

- `TRUST_PROXY=true` iken API `127.0.0.1`'den de yayınlıdır. Aynı makinedeki, vekile uğramayan bir istek `X-Forwarded-For`'u kendisi yazabilir. Ağdan gelen istek için bu yol yoktur.
- Docker çalışma zamanının port yönlendirmesi istemci adresini ağ geçidine çeviriyorsa, ağdaki bütün istemciler tek rate-limit sayacını paylaşır.

Canlı kontrol yığını: `npm run smoke -- --livecheck up --tls [--host <ad>] [--port N] [--mail-port N]`. FINANCE şifresi her kalkışta rastgele üretilir ve yalnız terminale basılır. `root.crt` `var/livecheck/`'e çıkarılır. `--livecheck logs --tls` API ve vekil loglarını basar. `--livecheck down` CA'yı da siler; ikinci cihazdaki profil kaldırılır.
