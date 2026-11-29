# ADR-MENU-010 — Kitchen HTTP uçları ve Kitchen servis kimliği

- **Durum:** Menu tarafı uygulandı (MENU-INT-03). Kitchen adaptörü ve gerçek uçtan uca doğrulama **bekliyor**
- **Tarih:** 2026-11-29
- **Sahip:** Menu (Merve); Kitchen (Nisa) ile ortak sözleşme
- **İlgili:** [ADR-MENU-002](ADR-MENU-002-kitchen-availability-komutlari.md) (komutlar), [ADR-MENU-007](ADR-MENU-007-kitchen-kapali-urun-sorgusu.md)
  (kapalı ürün sorgusu), [ADR-ORTAK-001](ADR-ORTAK-001-ic-agda-http.md) (iç ağda HTTP), [`kitchen-http-contract.md`](../menu-service/kitchen-http-contract.md)
- **Not:** Numara 010 bilerek seçildi; 008 ve 009 başka PR'larda (Order/QR) kullanılıyor.

## Bağlam

ADR-MENU-002 ve 007 Menu'nün iç katmanlarını hazırladı ama HTTP ucu ve servis kimliği yoktu; üretimde her Kitchen çağrısı
`DenyAllKitchenCallerProvider` ile reddediliyordu. Auth PR #46 ile personel kimliği (çerez) geldi; bu, **servisler arası** kimlik değildir.

## Karar

1. **İki iç uç**: `POST /api/v1/internal/menu/kitchen/availability-commands` (HTTP 200, makbuz `outcome, replayed, status, version`) ve
   `GET /api/v1/internal/menu/kitchen/closed-products`. Controller'lar ince; iş kuralı `KitchenAvailabilityCommandService` ve
   `KitchenClosedProductsService`'te değişmedi (APPLIED/NO_CHANGE, replay, idempotency, tek transaction).
2. **Servis kimliği, istek-bağlı imzalı JWT.** Kitchen kendi RSA anahtarıyla her isteği imzalar (`Authorization: Service <JWT>`):
   RS256+`kid`, `iss=restofy-kitchen`, `sub=kitchen-service`, `aud=restofy-menu`, ≤30 sn, `restaurant_id`, `method`, `target`
   (GET'te sorgu dizesi dahil), `body_sha256`, rota başına `scope`, komutta zorunlu/okumada isteğe bağlı `on_behalf_of` (yalnız denetim).
   Menu hiçbir gizli bilgi tutmaz, yalnız açık anahtar.
3. **Restoran yalnız doğrulanmış JWT'den**, ayrıca anahtar başına izin listesinden (`MENU_KITCHEN_CALLER_RESTAURANTS`). Listesi olmayan
   anahtar hiçbir restoranda yetkili değildir; joker yoktur. Eksik ayar fail-closed (401/403). JWT'deki restoran gövdeye/başlığa
   hiçbir şekilde karşılaştırılmaz, çünkü orada restoran alanı kabul edilmez.
4. **Ayrı güvenlik zinciri** (`@Order(-1)`, yalnız `/api/v1/internal/menu/kitchen/**`): durumsuz, CSRF/form/basic yok, çerez ve Origin
   reddedilir. Personel ve herkese açık zincirler ile Auth/Order/QR hata işleme **değişmedi**. Order PR'ı (#49) birleştiğinde geniş
   iç önekini (`/api/v1/internal/menu/**`) eşlese bile Kitchen zinciri önce gelir.
5. **Komuta özgü hata kodu** (`KitchenCommandExceptionHandler`, yalnız komut controller'ı): kesin retler `INVALID_COMMAND,
   CALLER_REFUSED, PRODUCT_NOT_FOUND, COMMAND_CONFLICT, VERSION_CONFLICT, AVAILABILITY_MISSING`. JSON sözdizimi hatası
   (`MALFORMED_REQUEST`), 413 (`REQUEST_TOO_LARGE`), 415 ve 5xx **kesin ret görünmez** (kodları farklı/yok; sonuç belirsiz sayılır).
6. **Gövde sınırı 8 KiB**, `Content-Length` olmayan (chunked) gövdede de okuma sınırlıdır.
7. **Kanonik V1 korunur:** `commandId` gövdede, zorunlu `Idempotency-Key` yok, `expectedVersion` isteğe bağlı, kapatmada neden zorunlu.

## Bilerek yapılmayanlar

- **Migration yok.** Kapatma nedeninin isteğe bağlılığı (K-1) ve `expectedVersion` zorunluluğu/aralık (K-2) kararı bekliyor.
- `jti` saklanmaz (tekrar-oynatma koruması): komut kendi `commandId`'si ile idempotent, liste salt okunur; 30 sn içinde yeniden oynatma bir şey kazandırmaz.
- Hız sınırı, mTLS, servis keşfi, olay/outbox eklenmedi.
- Kitchen'ın imzalayıcısı/adaptörü bu PR'ın konusu değil; gerçek uçtan uca test adaptör hazır olunca yapılacak.

## Sonuçlar

- `MENU_KITCHEN_CALLER_PUBLIC_KEYS` ve `MENU_KITCHEN_CALLER_RESTAURANTS` yeni ENV'dir (yalnız `menu-service`); varsayılan boş = kapalı.
- Order PR'ı (#49) ve diğerleriyle `application.properties`, `.env.example`, `docker-compose.yml` aynı bölgelerde metinsel çakışabilir;
  birleştirme sırasında elle uzlaştırılır.
