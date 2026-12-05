# ADR 0001 — Teknoloji Yığını ve Katman Sınırları

- Durum: Accepted
- Tarih: 2026-12-06

## Bağlam

SpendGate parayı bloke eden ve geri alınamaz defter kaydı yazan bir kapıdır. Tipler DB'den UI'a kadar tek kaynaktan akmalı, eşzamanlı bütçe işlemleri satır kilidiyle serileşmeli ve AI çıktısı iş kuralından fiziksel olarak ayrılmalıdır.

## Karar

- **API:** Node.js + TypeScript (`strict: true`) + Hono. İstemci, codegen olmadan `hc` typed RPC ile uçtan uca tip alır.
- **DB:** PostgreSQL + Drizzle ORM. SQL'e yakın sorgular, açık `SELECT ... FOR UPDATE` ve versiyonlanan migration'lar (`drizzle/`) sağlar. Commit edilmiş migration değiştirilmez.
- **Doğrulama:** Zod şemaları `src/contracts/` altında tek kaynaktır. API girdisi, LLM çıkarım çıktısı ve UI formu aynı şemayı kullanır.
- **UI:** Vite + React + TanStack Query. Ham `fetch` yasaktır; tüm çağrılar `hc` istemcisi üzerinden query/mutation olarak yapılır.
- **Kapılar:** Biome (lint + format), Knip (ölü kod), Vitest (gerçek PostgreSQL entegrasyon testleri). Tek komut: `npm run check`.

## Katman sınırları

- `src/domain/`: saf fonksiyonlar ve durum makinesi (`fn(input, state)`). HTTP, Hono, React, DB, `process.env` ve saat okuma yoktur; `now` parametre olarak gelir.
- `src/server/`: ince route'lar; oturum, Zod doğrulama, transaction sınırı, kilit ve HTTP status eşlemesini yapar.
- `src/server/llm/`: `LLMExtractorPort`, `FakeLLMAdapter` (testler) ve `AnthropicExtractorAdapter` (çalışma zamanı). Domain LLM'i hiç çağırmaz, yalnız çıktısını doğrular.
- **Kimlik:** sunucu tarafında saklanan oturum + `HttpOnly` cookie; şifreler scrypt (`node:crypto`) ile saklanır. Rol yalnız oturumdan okunur; `x-role` gibi istemci header'ları yasaktır.
- Dosya başına en fazla 350 satır.

## Reddedilen alternatifler

- **Express/Fastify + OpenAPI codegen:** ek üretim adımı ve tip kayması riski taşır; `hc` aynı güvenceyi codegen'siz verir.
- **tRPC:** HTTP status semantiği (409/410/422) zayıflar ve onay linki gibi düz URL uçları için ikinci bir yüzey gerekir.
- **NestJS:** dekoratör ve DI ağırlığı, ince shell hedefiyle çelişir.
- **Prisma:** `FOR UPDATE` ve partial unique index için raw SQL'e düşülür; motor katmanı ağırdır.
- **MySQL/SQLite:** partial unique index, transactional DDL ve trigger tabanlı yalnız-ekleme garantileri zayıf ya da yoktur.
- **Redux/SWR/ham fetch:** sunucu durumu önbelleği ve mutation invalidation'ı için TanStack Query daha az kodla yeterlidir.
- **ESLint + Prettier:** iki araç ve yavaş zincir; Biome tek ve hızlı araçtır.
- **JWT + localStorage / auth SaaS:** XSS ile token çalınması ve iptal zorluğu; v1.0 tek şirket için yerel oturum yeterlidir.
