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
8. **Tek kullanımlık komut kimliği (PR #50 incelemesi, 2026-12-01).** Komut rotasında her imzalı isteğin `jti`'si, diğer bütün
   denetimler geçtikten sonra ve komut çalışmadan **önce** `kitchen_used_credentials` tablosuna (V69) kendi autocommit ifadesiyle
   yazılır; `(key_id, jti)` birincil anahtardır. İkinci kullanım `401 CALLER_REFUSED`'tır ("bu deneme hiçbir şey yapmadı").
   Kayıt yazılamazsa istek `503 CALLER_CHECK_UNAVAILABLE` ile reddedilir, asla kayıtsız geçirilmez. Satırlar `exp + 5 sn + 5 dk`
   sonrasına kadar tutulur ve sonraki istekler eskileri küçük partilerle siler.
   - **Neden gerekli:** reddedilen komut (ör. `VERSION_CONFLICT`) kayıt bırakmadığından, aynı imzalı istek 30 sn içinde durum
     değiştikten sonra yeniden gönderilince uygulanabiliyordu (Kerem'in denemesi); Kitchen ise her reddi kesin sayar.
   - **Neden `jti` ve veritabanı:** imzalı isteğin tamamı tek kullanımlık olur; sonucu ne olursa olsun (başarılı, reddedilmiş,
     5xx). Veritabanı bütün Menu örneklerinde ortaktır ve yeniden başlatmada kaybolmaz; yalnız bellekte tutulan bir liste çoklu
     örnekte ve yeniden başlatmada işe yaramazdı. "Reddedilen `commandId`'yi kaydetmek" alternatifi seçilmedi: reddedilen komutun
     kayıt bırakmaması kuralını (ADR-MENU-002) değiştirir, bilinmeyen ürün için ürün FK'siyle çakışır, ayrı bir transaction ister ve
     başarılı bir isteğin yeniden oynatılmasını kendiliğinden kapsamaz.
   - **Kitchen'ın yeniden denemesi bozulmaz:** Kitchen her isteği yeni `jti` ile imzalar (`MenuRequestSigner`); belirsiz sonuçta
     aynı `commandId` ile gönderdiği yeni istek ilk makbuzu (`replayed:true`) alır.
   - Kimlik bilgisi yalnız imza, bağlama ve restoran yetkisi geçtikten sonra tüketilir: üçüncü bir taraf, gövdeyi veya imzayı
     bozarak Kitchen'ın kimliğini "harcayamaz". Salt okunur liste kimliğini tüketmez.

## Bilerek yapılmayanlar

- **İş kuralı migration'ı yok.** Kapatma nedeninin isteğe bağlılığı (K-1) ve `expectedVersion` zorunluluğu/aralık (K-2) kararı
  bekliyor. Tek eklenen migration güvenlik kaydıdır: `V69__create_kitchen_used_credentials.sql` (karar 8). `V68` hız sınırı PR'ının
  (#56) migration'ıdır; #56 bu daldan önce `dev`'e girdiği için sıra `V68 → V69` doğrudur (yeniden numaralandırma gerekmedi).
- **Not (2 Aralık 2026):** K-1 (kapatmada `reasonCode` zorunlu) ve K-2 (Kitchen komutlarında `expectedVersion` zorunlu) Alper
  tarafından onaylandı ve Kitchen tarafında uygulandı (PR #85; sürüm Kitchen'ın komut kaydında, Kitchen `V134`). Bu ADR'nin Menu
  kararı değişmedi: Menu'de kapatma nedeni zaten zorunludur, `expectedVersion` isteğe bağlı kalır ve Menu'ye iş kuralı migration'ı
  eklenmedi.

- Hız sınırı, mTLS, servis keşfi, olay/outbox eklenmedi.
- Kitchen'ın imzalayıcısı/adaptörü bu PR'ın konusu değil; gerçek uçtan uca test adaptör hazır olunca yapılacak.

## Sonuçlar

- `MENU_KITCHEN_CALLER_PUBLIC_KEYS` ve `MENU_KITCHEN_CALLER_RESTAURANTS` yeni ENV'dir (yalnız `menu-service`); varsayılan boş = kapalı.
- Order PR'ı (#49) ve diğerleriyle `application.properties`, `.env.example`, `docker-compose.yml` aynı bölgelerde metinsel çakışabilir;
  birleştirme sırasında elle uzlaştırılır.
