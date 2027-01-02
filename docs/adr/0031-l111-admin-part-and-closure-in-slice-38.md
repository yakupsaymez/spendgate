# ADR 0031 — L111: Dilim 37 Yönetim Parçasını Kanıtlar, Satır Dilim 38'de Kapanır

- Durum: Proposed
- Tarih: 2027-01-02

Bu karar geçici, eleştirmenin önerisi; ürün sahibi henüz onaylamadı.

## Bağlam

`docs/ROADMAP.md` Dilim 37, K37.3 ve AC37.8 ile L111'i ("Çıkış yap" ve üst menü dört sayfada sorar, kural 26) o dilimde
kapatır ve Masa (30), Belge (33) ve Bütçe (36) kanıtlarını ister. Üç kanıt da yoktur: o sayfaların Savak hâlleri henüz
yapılmadı. K37.3 bu durumda ■ DUR ve SOR ister. Keşif: `docs/discovery/slice-37.md`.

## Karar

1. **AC37.8 yalnız Yönetim'i ister.** Yönetim'de kaydedilmemiş değer varken "Çıkış yap", üst menü ve sayfadan
   ayrılan öteki yollar ortadaki pencerede sorar. Masa, Belge ve Bütçe için kapandı yazılmaz.
2. **L111 Dilim 38'de kapanır,** dört sayfanın e2e'siyle (yeni AC38.13). Dört kanıttan biri eksikse Dilim 38 ■ DUR ve
   SOR ister (yeni K38.4). Kapanan satır toplamı 211 olarak kalır: Dilim 37'de 9, Dilim 38'de 24.
3. **Ayrılma sorusu ortak parçadır** (`src/client/ui/leave-guard.tsx`); sayfa kaydedilmemiş değer sayısını bildirir.
   Masa, Belge ve Bütçe kendi dilimlerinde buna bağlanır; Masa ve Belge'nin yerinde sorusu kural 26'daki gibidir.

## Sonuçlar

- Hiçbir şart silinmez, yalnız kapanacağı yer değişir.
- ROADMAP değişikliği kilitli dosya yamasıdır (`var/otomasyon/yama/roadmap-l111.patch`).
