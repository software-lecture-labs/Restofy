# Kitchen entegrasyon rehberi

Kitchen'ı çağıracak veya Kitchen'dan veri bekleyecek ekipler için. **Güncelleme:** 30 Kasım 2026 (KITCHEN-INT-01 personel doğrulaması; KITCHEN-INT-04 Menu, [§11](#11-menu-entegrasyonu-kitchen-int-04)). Etiketler: **UYGULANDI**, **UYGULANMADI**, **DOĞRULANMADI**.

Kimlik doğrulama konusunda [kitchen-01](../../backend/services/kitchen-service/docs/kitchen-01-contract.md) ve [kitchen-02](../../backend/services/kitchen-service/docs/kitchen-02-contract.md) sözleşme notlarındaki eski "kimlik doğrulayan bileşen yok" ifadelerinin yerine bu belge geçer. İş kuralları o notlardadır.

## 1. Kitchen bugün ne sağlıyor?

| Yüzey | Kim çağırır | Durum |
|---|---|---|
| Personel HTTP API'si `/api/v1/kitchen/**` | Personel tarayıcısı (Gateway üzerinden) | **UYGULANDI**; ortak ortamda HTTPS Auth adresi yok ([#63](https://github.com/software-lecture-labs/Restofy/issues/63)), **DOĞRULANMADI** |
| Servisten servise HTTP ucu | Order, Menu veya başka servis | **UYGULANMADI**. `/api/v1/internal/**` dahil başka her yol reddedilir |
| Giden olaylar (Order, Notification) | Kitchen → diğerleri | Outbox'a yazılır, **teslim edilmez** |
| Menu komutları ve kapalı ürün sorgusu | Kitchen → Menu | İmzalı servis kimliğiyle gerçek HTTP adaptörü **UYGULANDI**; anahtar tanımlanmadıkça kapalı. Menu uçları birleşmemiş #50'de; ortak ortamda **DOĞRULANMADI** (§11) |

**Bir servis Kitchen personel API'sini kendi kimliğiyle çağıramaz.** Servis kimliği hiçbir personel yetkisi vermez; personel cookie'sini başka bir servisin saklayıp kullanması da desteklenen bir sözleşme değildir.

## 2. Personel kimlik doğrulaması

Kaynaklar: Auth sorumlusunun 26 Kasım 2026 yanıtları ([PR #61](https://github.com/software-lecture-labs/Restofy/pull/61) yorumları) ve `dev`'deki [personel oturumu sözleşmesi](https://github.com/software-lecture-labs/Restofy/blob/c5981b89619eb6b6967e0cb06578f938b17d8c1e/docs/auth-service/staff-contract.md) ([PR #67](https://github.com/software-lecture-labs/Restofy/pull/67) birleşti; bu branch'e `dev` birleştirilmediği için dosya burada yoktur). Eski `feature/auth-service` dalındaki sözleşme geçerli değildir. `ADR-AUTH-Q5` ve `ADR-QR-003` yalnız QR kapsamındadır, Kitchen'ı bağlamaz.

**Her personel isteğinde (yerel doğrulama):**

1. Yalnız `restofy_access` HttpOnly cookie'si okunur. `Authorization` (Bearer, Staff, Service), `X-Restaurant-Id`, `X-Role`, `X-User-Id`, query ve gövde alanları kimlik değildir.
2. JWT yerelde doğrulanır: yalnız RS256, yapılandırılmış issuer, **tek** `restofy-staff-api` audience, `token_type=access`, `auth_state=AUTHENTICATED`, `auth_policy=q5-idle-v1`, `iat = nbf` (en çok 3 sn ileride), süresi dolmamış `exp` (tolerans yok), **`exp − iat` en çok 300 sn**, UUID `sub/sid/jti/restaurant_id` (sıfır olmayan restoran), `ADMIN|WAITER|KITCHEN` rolü, en çok 4096 karakter. Auth, oturum daha erken bitecekse daha kısa ömür verir; kısa ömür geçerlidir.

**Durum değiştiren isteklerde ek olarak (Auth teyidi):**

3. Rol yetkisi geçtikten sonra aynı cookie ile Auth'a `GET /api/v1/auth/session` sorulur. Yalnız access cookie'si gönderilir; `Origin` gönderilmez; yönlendirme izlenmez; yanıt önbelleğe alınmaz, yeniden deneme yoktur. Bu çağrı Auth'ta personel etkinliği sayılmaz. `200` yanıtında `status=AUTHENTICATED`, token ile aynı rol ve geçmemiş süreler gerekir. `401` ret; diğer her sonuç "doğrulanamadı" sayılır ve istek işlenmez.

`/session` yanıtında **kullanıcı ve restoran kimliği yoktur.** Kitchen bu ikisini karşılaştıramaz; gönderilen token'ın oturumuyla uyuşmazlığı Auth `401` ile reddeder (izole ortamda gerçek Auth ile denendi). Kullanıcı, restoran ve rol Kitchen'da yalnız imzalı token'dan alınır. Kitchen token'ı saklamaz, loglamaz, Auth `/session` dışında bir yere iletmez ve cookie yazmaz.

Yerelde reddedilen istek (CSRF/Origin eksik, token geçersiz veya süresi dolmuş, rol yetersiz) **Auth'a hiç gönderilmez.**

### Hangi istek Auth teyidi ister?

| İstek (`/api/v1/kitchen`) | Veri değiştirir mi | `/session` |
|---|---|---|
| `GET /orders`, `GET /orders/{orderId}` | Hayır | Hayır |
| `GET /orders/{orderId}/cancellation-requests` | Hayır | Hayır |
| `GET /products/closed` (Menu'den okur; Menu anahtarı tanımlı değilse `503 MENU_NOT_INTEGRATED`) | Hayır | Hayır |
| `GET /reports/daily`, `GET /waste` | Hayır | Hayır |
| `PATCH /orders/{orderId}/start-preparation`, `.../mark-ready` | Evet: durum, geçmiş, outbox | **Evet** |
| `POST /orders/{orderId}/cancellation-requests` | Evet: talep, outbox | **Evet** |
| `PATCH /products/{productId}/availability` | Evet: komut kaydı, Menu komutu | **Evet** |
| `POST /waste` | Evet: fire kaydı | **Evet** |

`HEAD` okumayı izler. Teyitsiz uçlar **açık bir listedir** (`StaffReadEndpoints`), "bütün GET'ler" değildir: listede olmayan her istek, yeni eklenen bir GET dahil, teyit ister. Bir test uygulamanın bütün Kitchen eşlemelerinin sınıflandırılmasını (yöntem belirtmeyen eşleme dahil) ve teyitsiz listenin tam olarak sınıflandırılmış okumalar olmasını şart koşar. Listedeki yol değişkenleri **yalnız UUID** ile eşleşir; böylece sipariş kimliğinin yerine sabit bir sözcükle sonradan eklenen bir uç (ör. `/orders/export`) listedeki okuma sayılmaz ve teyit ister. UUID olmayan bir kimlikle gelen okuma da önce teyide gider, sonra `400` alır. Aynı `Idempotency-Key` ile tekrar edilen komut da teyit ister.

### Bu düzenin sonuçları

- **Okumalarda iptal gecikir.** Logout, hesap pasifleştirme, rol değişikliği veya idle süresi dolsa da eski token, süresi dolana kadar (en çok 300 sn) mutfak verisini **okuyabilir**. Bu süre yönetici işlemi Auth'ta tamamlanmış görünse de geçerlidir. İptalden sonra başlayan bir yazma isteği reddedilir; teyidi iptalden **önce** alınmış, o sırada işlenen istek tamamlanır.
- **Auth kesintisi yazmayı anında durdurur.** Auth erişilemezken, geçerli token'la okumalar sürer; durum değiştiren her istek hemen `503 AUTH_UNAVAILABLE` alır. Access token yenilenemediği için okumalar da en geç token süresi dolunca `401` alır.

### Yazma isteklerinde ek şartlar (CSRF)

`GET`, `HEAD`, `OPTIONS` ve `TRACE` dışındaki her istekte aşağıdakilerin hepsi birden gerekir:

- Tam olarak bir `Origin` ve `CORS_ALLOWED_ORIGINS` listesinde birebir eşleşme;
- tek `restofy_csrf` cookie'si (Auth biçimi, süresi dolmamış);
- aynı değerde tek `X-CSRF-TOKEN` header'ı (query/form parametresi kabul edilmez);
- `Content-Type` gönderiliyorsa `application/json`.

Auth'un HMAC imzasını Kitchen doğrulamaz (sır Auth'tadır); koruma Origin izin listesi ve çift gönderim eşitliğidir. Arayüz `/api/v1` dışında çalıştığı için değeri `document.cookie`'den okuyamaz; `GET /api/v1/auth/csrf` yanıtındaki `token` alanını kullanır ve login/refresh sonrası yeniden alır.

Kitchen CORS açmaz. Beklenen düzen aynı origin'dir (frontend `/api` isteklerini Gateway'e iletir). Tarayıcının başka bir origin'den doğrudan Gateway'i çağırdığı düzen (`NEXT_PUBLIC_API_BASE_URL` dolu) Kitchen için **çalışmaz**; CORS eklemek güvenlik sözleşmesi değişikliği olduğu için ayrı onay ister.

## 3. Yetki matrisi ve restoran kapsamı

| Method / yol (`/api/v1/kitchen`) | KITCHEN | ADMIN | WAITER |
|---|---|---|---|
| `GET /orders`, `GET /orders/{orderId}` | ✔ | ✔ | 403 |
| `PATCH /orders/{orderId}/start-preparation`, `.../mark-ready` | ✔ | 403 | 403 |
| `GET /orders/{orderId}/cancellation-requests` | ✔ | ✔ | 403 |
| `POST /orders/{orderId}/cancellation-requests` | ✔ | 403 | 403 |
| `PATCH /products/{productId}/availability` | ✔ | 403 | 403 |
| `GET /products/closed`, `GET /reports/daily`, `GET /waste` | ✔ | ✔ | 403 |
| `POST /waste` | ✔ | 403 | 403 |

`HEAD` okuma kuralını izler. Eşlenmemiş yazma yöntemleri de yalnız KITCHEN kuralına tabidir. Anonim erişim yalnız health uçlarındadır.

Her sorgu ve komut personelin imzalı `restaurant_id`'siyle sınırlıdır. Başka restoranın siparişi **404** döner (varlığı sızdırılmaz). Aynı `orderId` iki restoranda iki bağımsız kayıttır.

## 4. Örnekler

Değerler yer tutucudur; gerçek token veya cookie belgeye yazılmaz.

```http
GET /api/v1/kitchen/orders?status=ACTIVE&size=1
Cookie: restofy_access=<access-jwt>
```

```json
{
  "content": [
    {
      "orderId": "11111111-1111-4111-8111-111111111111",
      "orderNumber": "A-1",
      "tableNumber": "1",
      "tableSessionId": "22222222-2222-4222-8222-222222222222",
      "status": "WAITING",
      "receivedAt": "2026-11-26T09:00:00Z",
      "newArrival": true,
      "itemCount": 1,
      "cancelledAt": null,
      "cancellationReason": null
    }
  ],
  "page": 0,
  "size": 1,
  "totalElements": 1,
  "totalPages": 1
}
```

```http
POST /api/v1/kitchen/waste
Cookie: restofy_access=<access-jwt>; restofy_csrf=<csrf-proof>
Origin: https://staff.example.test
X-CSRF-TOKEN: <csrf-proof>
Idempotency-Key: 33333333-3333-4333-8333-333333333333
Content-Type: application/json

{"productId":"44444444-4444-4444-8444-444444444444","quantity":2,"reasonCode":"SPOILAGE"}
```

Yanıt `201`: `id, productId, productName, quantity, reasonCode, description, orderId, recordedAt, recordedByUserId`. Restoran, kullanıcı ve zaman sunucudan gelir.

## 5. Hata davranışı

| Durum | Yanıt |
|---|---|
| Cookie yok, tekrarlanmış, geçersiz veya süresi dolmuş; Kitchen'da açık anahtar tanımlı değil; teyit isteyen istekte Auth oturumu reddetti | `401`, gövdesiz |
| CSRF/Origin şartı eksik veya hatalı (Auth'a hiç sorulmaz; anonim istek de 403 alır) | `403`, gövdesiz |
| Doğrulanmış kimliğin rolü yetmiyor | `403`, gövdesiz |
| Teyit isteyen istekte Auth'tan güvenilir cevap yok (zaman aşımı, bağlantı, TLS, 401 ve 200 dışı her durum, yönlendirme, okunamayan veya token ile çelişen yanıt) | `503`, `code=AUTH_UNAVAILABLE`, `retryable=true`, `Retry-After: 2`. İstek **işlenmedi** |
| Menu bağlı değil / sonucu bilinmiyor | `503`, `MENU_NOT_INTEGRATED` / `MENU_UNAVAILABLE`; asla başarı. Diğer Menu sonuçları §11.4'te |
| Beklenmeyen sunucu hatası (ör. veritabanı erişilemiyor) | `500`; iç ayrıntı dönmez. Oturumun bittiği anlamına **gelmez**. Yazma isteğinin sonucu varsayılmaz; aynı `Idempotency-Key` ile tekrar sorulur |

```json
{
  "title": "Service Unavailable",
  "status": 503,
  "detail": "Staff authentication is currently unavailable; the request was not processed",
  "instance": "/api/v1/kitchen/waste",
  "code": "AUTH_UNAVAILABLE",
  "retryable": true
}
```

Kitchen Auth çağrısını kendisi tekrarlamaz. İstemci yazma isteğini aynı `Idempotency-Key` ile yeniden gönderebilir.

## 6. Personel delegasyonu

- Menu portu `restaurantId` ve `requestedByUserId` değerlerini **yalnız** doğrulanmış kimlikten alır. İstemcinin bildirdiği aktör veya restoran portun içine giremez.
- İptal talebi ve fire kaydı aktörü Kitchen veritabanında aynı şekilde tutulur. Giden `KitchenCancellationRequested` olayı bugün personel kimliği taşımaz.
- Bu alanlar bir **beyandır**: alıcı servis Kitchen'ın servis kimliğini ayrıca doğrulamadan bunlara güvenemez. Servis kimliği mekanizması **UYGULANMADI** ([AUTH-05](integration/kitchen-auth-requests-01.md)).
- Aynı `Idempotency-Key` başka bir personel tarafından kullanılırsa `409`.

## 7. Giden olaylar (teslim edilmiyor)

Ortak zarf: `eventId, eventType, schemaVersion (1), occurredAt, restaurantId, orderId, aggregateVersion, correlationId, causationId, payload`.

| Olay | Hedef | `payload` |
|---|---|---|
| `KitchenPreparationStarted` | Order | `preparationStatus=PREPARING, startedAt` |
| `KitchenOrderReady` | Order, Notification | `preparationStatus, startedAt, readyAt` |
| `KitchenCancellationRequested` (ek alan `requestId`) | Order | `orderId, reasonCode, productId, orderItemId` |

Bunlar **önerilen** sözleşmelerdir. Taşıma, hedef adres ve servis kimliği yoktur. Tüketici en az bir kez teslimata göre `eventId` ile tekilleştirmelidir.

## 8. Açık talepler

**KITCHEN-INT-01 (Auth taskı):**
- Auth: [kitchen-auth-requests-01](integration/kitchen-auth-requests-01.md). Açık anahtarın kaynağı ve `/session` kullanımı yanıtlandı ve Kitchen'da uygulandı. **Açık:** iç ağda HTTPS ([#63](https://github.com/software-lecture-labs/Restofy/issues/63)). HTTP istisnası ([ADR-ORTAK-001](../decisions/ADR-ORTAK-001-ic-agda-http.md), [PR #69](https://github.com/software-lecture-labs/Restofy/pull/69)) Kitchen'da yalnız Menu adresine uygulandı (§11.2); Auth `/session` için HTTPS şartı geçerlidir ([AUTH-02](integration/kitchen-auth-requests-01.md)).
- Menu bağlantısında servis kimliği Menu'nun #50'deki sözleşmesiyle **uygulandı** (§11.2). Order bağlantısında güvenilir servis kimliği ve personel delegasyonu: **ortak sözleşme bekliyor, uygulanmadı**. Sözleşmenin cevaplaması gerekenler ve Kitchen'da kalan güvenlik işi [AUTH-05](integration/kitchen-auth-requests-01.md) içindedir.

**Sonraki işler (bu taskın tamamlanma şartı değil):**
- Order: iç alıcı, mesaj uyumu, gönderici adaptör ve Order kaynaklı iptal. Ayrı entegrasyon işidir.
- Menu: Kitchen tarafı tamam (§11). Kalanlar: #50'nin birleşmesi, ortamda anahtar ve restoran izni, K-1 ve K-2 kararları ([kitchen-menu-requests-01](integration/kitchen-menu-requests-01.md)).
- Frontend: mutfak ekranı. Ortak etkinlik hook'u `dev`'de hazır ([PR #70](https://github.com/software-lecture-labs/Restofy/pull/70)); ekran henüz yok. Yazılınca hook'u kullanacak ve kendi veri isteklerinde yenilemeyi ele alacak (AUTH-04).

## 9. Yapılandırma

| Kitchen özelliği | Bağlı ENV | Not |
|---|---|---|
| `restofy.auth.staff-public-key` | `KITCHEN_AUTH_STAFF_PUBLIC_KEY` | Auth'un **açık** anahtarı (kaynağı aşağıda). Boşken personel doğrulaması kapalı (401) |
| `restofy.auth.service-url` | `AUTH_SERVICE_URL` | Anahtar tanımlıyken yalnız HTTPS origin, aksi halde uygulama başlamaz (okumalar Auth'u çağırmasa da). Ortak Compose'da bugün HTTP'dir ([AUTH-02](integration/kitchen-auth-requests-01.md)) |
| `restofy.auth.issuer` | `JWT_ISSUER` | |
| `restofy.auth.access-ttl-seconds` | `JWT_ACCESS_TTL_SECONDS` | Kitchen'ın `exp − iat` için uyguladığı **üst sınır**. Anahtar tanımlıyken 1–300 olmalı. Auth'un ortak ayarıdır ve Auth yalnız 300 kabul eder; Auth'unkinden küçük bir değer geçerli token'ları reddeder |
| `restofy.auth.allowed-origins` | `CORS_ALLOWED_ORIGINS` | Joker ve yol içeren değer uygulamayı başlatmaz |
| `restofy.auth.connect-timeout-ms` / `read-timeout-ms` | `REST_CLIENT_CONNECT_TIMEOUT_MS` / `REST_CLIENT_READ_TIMEOUT_MS` | Varsayılan 3000 / 5000 |

### Açık anahtarın kaynağı

Auth personel token'larını tek bir RSA anahtarıyla imzalar; token'da `kid` yoktur. `KITCHEN_AUTH_STAFF_PUBLIC_KEY` değeri, `ops/auth/generate-keys.mjs` çıktısındaki `MAIL_AUTH_PUBLIC_KEY` alanıdır: **Auth'un o ortamda kullandığı `AUTH_JWT_PRIVATE_KEY` ile aynı çiftin** açık yarısı (Base64 X.509). Değeri o ortamın anahtarlarını yöneten kişiden alın.

- Değeri elde etmek için betiği **yeniden çalıştırmayın.** Her çalıştırma yeni bir çift üretir; yeni çiftin açık anahtarıyla Kitchen bütün token'ları `401` ile reddeder.
- Betiğin çıktı dosyası özel anahtar ve başka sırlar da içerir; Kitchen'a yalnız `MAIL_AUTH_PUBLIC_KEY` değeri verilir.
- Anahtar değişirse `kid` olmadığı için tüketen bütün servisler birlikte güncellenmelidir. Auth planlı bir değişim öngörmüyor ve değişiklikte önceden haber vereceğini yazdı.

## 10. Bilinen sınırlar

- Auth erişilemezken durum değiştiren istekler çalışmaz; okumalar yalnız mevcut token süresince sürer (§2). Devre kesici yoktur; yavaş Auth teyit isteyen her isteği zaman aşımı kadar bekletir.
- Auth'un Q5 kaynağı `ACTIVE` değilken `/session` 503 döner; bu yüzden Kitchen'ın yazma işlemleri dolaylı olarak QR bootstrap'ına da bağlıdır (koddan, denenmedi).
- Kitchen restoranı yapılandırmadaki tek bir kimliğe ayrıca sabitlemez; imzalı `restaurant_id`'ye göre veri sınırlar.
- Rate limit bu görevde eklenmedi veya değiştirilmedi.
- Access cookie token ömrü kadar, **en çok** 300 sn yaşar. `dev` frontend'inde süreli yenileme yoktur: personel ana sayfası açılırken oturum sorgusu reddedilirse bir kez `refresh` denenir; aynı sayfadaki ortak `StaffActivity` bileşeni (PR #70) yalnız etkileşimde veya sekmeye dönüşte istek gönderir ve kendi isteği reddedilirse `refresh` dener. Mutfak ekranı yoktur ve bileşen ona uygulanmamıştır ([AUTH-04](integration/kitchen-auth-requests-01.md)).
- İzole ortamda (`dev` `00c0ff4` Auth, QR ve API Gateway kodu; geçici PostgreSQL; yalnız o çalıştırmada üretilen anahtarlar; Auth'un önünde **yalnız test için** HTTPS proxy) 40 kontrol geçti: giriş, MFA, okuma/yazma ayrımı, Auth'un idle bitişine yakın verdiği 20 sn'lik token, logout, Auth kesintisi, güvenilmeyen sertifika, HTTP adresle açılmama ve Gateway üzerinden okuma/yazma. Idle, rol değişikliği ve pasifleştirme geçici veritabanında SQL ile canlandırıldı. Ortak ortam, tarayıcı arayüzü, Auth'un yönetici iptal akışı ve gerçek TLS dağıtımı **DOĞRULANMADI**; test proxy'si ortak ortamın hazır olduğu anlamına gelmez.

## 11. Menu entegrasyonu (KITCHEN-INT-04)

> Kitchen'ın Menu adaptörü **UYGULANDI**, ama Kitchen'ın Menu imza anahtarı tanımlanmadıkça **kapalıdır**: o durumda her komut ve kapalı ürün sorgusu `503 MENU_NOT_INTEGRATED` alır ve Menu'ya hiçbir şey gönderilmez. Menu'nun karşılık gelen uçları ve servis kimliği doğrulayıcısı [PR #50](https://github.com/software-lecture-labs/Restofy/pull/50)'dedir; bu belge yazılırken #50 **`dev`'e birleşmemişti**. #50 birleşmeden Kitchen'ın adaptörü açılırsa Menu uçları bulunmaz ve her çağrı sonucu bilinmeyen (`503`) olur. Menu sözleşmesi: `docs/menu-service/kitchen-http-contract.md` (#50).

Menu, ürün availability bilgisinin **tek yazarıdır** ([ADR-MENU-002](../decisions/ADR-MENU-002-kitchen-availability-komutlari.md)). Kitchen kopya tutmaz; yalnız kimin neyi istediğini ve Menu'nun ne yanıtladığını kaydeder.

### 11.1 Port ve uç eşlemesi

| Kitchen personel ucu | Port | Menu HTTP ucu (#50) | Menu'daki işleyici |
|---|---|---|---|
| `PATCH /api/v1/kitchen/products/{productId}/availability` (KITCHEN) | `MenuAvailabilityPort.change` | `POST /api/v1/internal/menu/kitchen/availability-commands` | `KitchenAvailabilityCommandService.handle` |
| `GET /api/v1/kitchen/products/closed` (KITCHEN, ADMIN) | `MenuClosedProductsPort.list` | `GET /api/v1/internal/menu/kitchen/closed-products` | `KitchenClosedProductsService.list` |

Gerçek adaptör `HttpMenuClient` (Spring `RestClient`, JDK HTTP istemcisi) ve imzalayıcı `MenuRequestSigner`'dır.

- **Komut gövdesi** canonical v1: `commandId` (personelin `Idempotency-Key`'i), `productId`, `targetStatus`, `reasonCode`, `reasonText`. Neden personelin verdiği gibi, boşsa `null` olarak gider; hiçbir şey uydurulmaz. Restoran ve personel gövdede **yoktur**. Menu'nun isteğe bağlı `expectedVersion` alanı **gönderilmez** (§11.6).
- **Kapalı liste sorgusu:** `?status=…&page=…&size=…`. Durumlar alfabetik sırayla tekrarlanan `status` parametresi olarak gider; sorgu dizesi imzalanır.

### 11.2 Güvenlik ve restoran kapsamı

- **Personel uçları** §2 ve §3'teki düzendedir: komut yalnız KITCHEN, CSRF ve Auth teyidi ister. Kapalı liste KITCHEN ve ADMIN'e açıktır ve teyitsiz okumalardandır.
- **Restoran ve personel** yalnız doğrulanmış personel kimliğinden alınır; gövde ve header'daki değerler yok sayılır. Menu da restoranı yalnız Kitchen'ın imzalı isteğinden alır. Başka restoranın ürünü ile olmayan ürün aynı `404 PRODUCT_NOT_FOUND`'dur.
- **Servis kimliği (UYGULANDI):** her istekte `Authorization: Service <JWT>` gider.
  - JWT RS256 ve `kid` taşır; Kitchen'ın **kendi** özel anahtarıyla imzalanır.
  - Sabit alanlar: `iss=restofy-kitchen`, `sub=kitchen-service`, tek `aud=restofy-menu`, `token_type=service`. `jti` küçük harfli UUID'dir; `iat = nbf`, ömür 30 sn.
  - İsteğe bağlananlar: `restaurant_id`, `method`, `target` (yol ve gönderildiği hâliyle sorgu dizesi), `body_sha256` (gövdesiz istekte boş gövdenin özeti) ve rota başına `scope` (`menu:availability-command` / `menu:closed-products-read`).
  - `on_behalf_of` yalnız komutta gider ve yalnız denetim bilgisidir; hiçbir yetki vermez. Okuma personel adına yapılmaz, bu yüzden teyitsiz okuma listesi (`StaffReadEndpoints`) değişmedi.
  - Her denemede yeni token üretilir. Token, gövde ve anahtar loglanmaz.
- **Menu tarafı:** açık anahtarı ve bu anahtarın hangi restoranlar için geçerli olduğunu Menu tutar (`MENU_KITCHEN_CALLER_PUBLIC_KEYS`, `MENU_KITCHEN_CALLER_RESTAURANTS`). Listede olmayan restoran için Menu `403 CALLER_REFUSED` döner.
- **Taşıma:** yönlendirme izlenmez. HTTPS'te sertifika ve host adı doğrulaması açıktır. Düz HTTP yalnız [ADR-ORTAK-001](../decisions/ADR-ORTAK-001-ic-agda-http.md) koşullarında kabul edilir: `INTERNAL_HTTP_ALLOWED=true`, `APP_ENV` `dev`/`local`/`test`, `prod` profili yok ve host Compose servis adı ya da loopback. Bu durumda başlangıçta bir kez `WARN` yazılır. `INTERNAL_HTTP_ALLOWED` için `true`/`false` dışındaki değer ya da üretimde `true` Kitchen'ı başlatmaz.
- Kitchen kendiliğinden yeniden denemez ve Menu çağrısı sırasında hiçbir veritabanı transaction'ı veya kilit açık değildir.

### 11.3 İdempotency, sürüm ve yanıt anlamları

- **Bir `Idempotency-Key` = bir iş komutu** ve Menu'nun `commandId` değeridir. Aynı işlemin tekrarı aynı anahtar, aynı gövde ve aynı personelle yapılır; yeni karar yeni anahtar ister. Kitchen anahtar üretmez ve kendiliğinden tekrar denemez.
- Aynı anahtar farklı ürün, durum, neden veya personelle gelirse Kitchen `409 COMMAND_ID_CONFLICT` döner ve Menu'ya sormaz. Menu de aynı anahtarı başka içerikle `409 COMMAND_CONFLICT` ile reddeder. Aynı anahtar başka restoranda bağımsızdır.
- Sonucu bilinmeyen ve onaylanmış komutun tekrarı Menu'ya yeniden gönderilir; Menu kalıcı kaydından ilk makbuzu döndürür (`replayed=true`) ve yeniden uygulamaz.
- **Reddedilmiş komutun tekrarı Menu'ya gönderilmez**; Kitchen kaydındaki ret döner. Menu reddi kaydetmediği için yeniden gönderilen komut sonradan uygulanabilirdi (gerçek Menu ile gösterildi, §11.7).
- Aynı komutun paralel denemelerinden biri onay alırsa kayıt onaylanmış olur (daha önce ret yazılmış olsa da). Onaylanmış kayıt hiçbir sonraki yanıtla redde dönmez.
- Paralel denemelerden biri ret, diğeri sonucu bilinmeyen yanıt alırsa kayıt yeniden `UNCONFIRMED` olur: Menu reddi saklamadığı için ikinci deneme uygulanmış olabilir. Sonraki tekrar Menu'ya gönderilir. Kimlik reddi (`MENU_CALLER_REFUSED`) bunu yapmaz; o deneme hiçbir şey yapmamıştır.
- `confirmed_at`, Kitchen'ın onayı **ilk kaydettiği** zamandır. Menu makbuzunda zaman yoktur (`V84`'teki sütun yorumu bundan öncedir).

Başarı yanıtı yalnız Menu'nun eksiksiz makbuzudur (`200`):

```json
{ "productId": "22222222-2222-4222-8222-222222222222", "status": "OUT_OF_STOCK", "outcome": "APPLIED", "replayed": false, "version": 8 }
```

| Alan | Anlam |
|---|---|
| `outcome` | `APPLIED`: ürün değişti. `NO_CHANGE`: aynı durum ve aynı neden zaten vardı; komut yine kaydedildi |
| `replayed` | `true`: bu komut daha önce kabul edilmişti, şimdi hiçbir şey uygulanmadı. `status` ve `version` **o ilk uygulamanın** sonucudur, **güncel durum olmayabilir**. Arayüz bunu canlı durum gibi göstermemeli, kapalı listeyi yeniden okumalı |
| `version` | Availability sürümü (ürün sürümü değil) |

Menu'nun `200` gövdesinde dört alandan biri eksik, yanlış türde ya da tanınmayan bir değerse, sürüm negatifse veya `status` istenen durumdan farklıysa yanıt başarı sayılmaz (`503`; kayıtta `INVALID_RECEIPT` ya da `INCONSISTENT_RESPONSE`). Yanıtta zaman, personel ve yayın bilgisi yoktur; availability bir ürünü yayınlamaz veya arşivden çıkarmaz.

### 11.4 Hata ve erişilemezlik davranışı

`retryable`, **aynı anahtarla aynı isteğin** tekrarını anlatır. Kitchen yalnız aşağıdaki **durum kodu ve `code` ikililerini** Menu'nun kendi cevabı sayar. Kod ile durum uyuşmuyorsa cevap tanınmayan sayılır.

| Menu cevabı | Kitchen yanıtı | `retryable` | Komut kaydı |
|---|---|---|---|
| `404 PRODUCT_NOT_FOUND`: ürün yok veya başka restoranın | `404 PRODUCT_NOT_FOUND` | `false` | `REJECTED` |
| `409 AVAILABILITY_MISSING` | `409 AVAILABILITY_MISSING` | `false` | `REJECTED` |
| `400 INVALID_COMMAND` (ör. nedensiz kapatma) | `400 INVALID_COMMAND` | `false` | `REJECTED` |
| `409 COMMAND_CONFLICT` | `409 COMMAND_ID_CONFLICT` | `false` | `REJECTED` |
| `409 VERSION_CONFLICT` | `409 AVAILABILITY_CONFLICT` | `false`: ürünü kontrol edip yeni anahtarla yeni karar verin | `REJECTED` |
| `401`/`403 CALLER_REFUSED` | `503 MENU_CALLER_REFUSED` | `true` | `UNCONFIRMED` |
| Zaman aşımı, bağlantı hatası, yönlendirme, 5xx, `400 MALFORMED_REQUEST`, `413`, `415`, kodsuz veya tanınmayan cevap, büyük ya da okunamayan gövde | `503 MENU_UNAVAILABLE` + `Retry-After: 2`. Komut uygulanmış **olabilir** | `true` | `UNCONFIRMED` |
| Daha önce onaylanan komuta sonradan ret | `409 COMMAND_ALREADY_CONFIRMED` | `false` | `CONFIRMED` kalır |
| Adaptör kapalı (anahtar yok) | `503 MENU_NOT_INTEGRATED` (hiçbir şey gönderilmedi) | `false` | `UNCONFIRMED` |

**Kapalı liste** hiçbir hatada boş liste dönmez: `503 MENU_UNAVAILABLE` veya `MENU_NOT_INTEGRATED`. Boş liste yalnız Menu "kapalı ürün yok" dediğinde görünür. Kitchen şu sayfaları iletmez:
- Sorulan sayfa ve boyutu geri yansıtmayan.
- İstenmeyen durum, tekrar eden ürün, yanlış sıra ya da negatif sürüm içeren.
- Toplamla çelişen (toplam doluyken boş sayfa dahil).

Liste öğesi: `productId, productName, status, reasonCode, reasonText, changedAt, changedByUserId, version, published, active`. `published` ve `active` Menu'nun ham bayraklarıdır (`null`: Menu bildirmedi); arşivli veya yayınsız bir ürün de kapalı olabilir. Süzgeç ve sayfalama: `status` (verilmezse iki kapalı durum), `page` (0 tabanlı), `size` (1–100, varsayılan 20); sıra en yeni kapatma önce.

### 11.5 Yapılandırma ve çalıştırma

| Kitchen özelliği | ENV | Not |
|---|---|---|
| `restofy.menu.caller-key-id` | `KITCHEN_MENU_CALLER_KEY_ID` | **Yeni.** 1–64 karakter (`A-Z a-z 0-9 . _ -`); Menu'daki anahtar kimliğiyle aynı |
| `restofy.menu.caller-private-key` | `KITCHEN_MENU_CALLER_PRIVATE_KEY` | **Yeni.** Kitchen'ın Menu için özel anahtarı, Base64 PKCS#8 RSA, en az 2048 bit. Yalnız Kitchen'a verilir |
| `restofy.menu.service-url` | `MENU_SERVICE_URL` | Mevcut ortak ayar. Yalnız origin; HTTPS ya da ADR-ORTAK-001 koşullarında HTTP |
| `restofy.menu.connect-timeout-ms` / `read-timeout-ms` | `REST_CLIENT_CONNECT_TIMEOUT_MS` / `REST_CLIENT_READ_TIMEOUT_MS` | Mevcut ortak ayarlar; varsayılan 3000 / 5000 |
| `restofy.internal-http-allowed`, `restofy.app-env` | `INTERNAL_HTTP_ALLOWED`, `APP_ENV` | Mevcut ortak ayarlar (ADR-ORTAK-001) |

- **Açma koşulu:** iki yeni ayar da boşsa adaptör kapalıdır. Biri doluysa hepsi geçerli olmalıdır, yoksa Kitchen başlamaz. Hata iletisi ayarın adını söyler, değerini söylemez.
- **Ortak dosyalar:** `.env.example`'da iki yeni ayar boş duruyor; `docker-compose.yml` bunları yalnız `kitchen-service`'e veriyor. Migration yoktur.
- **Ortamda açma adımları:**
  1. Kitchen için bir RSA anahtar çifti üretin (2048 bit veya üstü). Özel yarısını PKCS#8 DER olarak Base64'e çevirip `KITCHEN_MENU_CALLER_PRIVATE_KEY`'e, seçtiğiniz kimliği `KITCHEN_MENU_CALLER_KEY_ID`'ye yazın.
  2. Açık yarısını (X.509 SubjectPublicKeyInfo, Base64) aynı kimlikle Menu'nun `MENU_KITCHEN_CALLER_PUBLIC_KEYS` ayarına; izin verilen restoranları `MENU_KITCHEN_CALLER_RESTAURANTS` ayarına verin. Özel anahtar paylaşılmaz.
  3. Compose'da Menu'ya düz HTTP ile gidilecekse `.env`'de `INTERNAL_HTTP_ALLOWED=true` ve `APP_ENV=dev` olmalıdır. Aksi hâlde `MENU_SERVICE_URL` HTTPS olmalıdır.

### 11.6 Bilinen sınırlar ve açık kararlar

- **Kapatma nedeni (K-1, ürün kararı):** Kitchen nedeni isteğe bağlı tutar (KITCHEN-03 kararı); Menu kapatmada kod ister (#50'de de değişmedi). Nedensiz kapatma Menu'da `400 INVALID_COMMAND` ile reddedilir ve Kitchen'da ret olarak görünür; ürün kapatılmış gösterilmez.
- **Sıra (K-2, ekip kararı):** `expectedVersion` gönderilmediği için Menu'ya **geç ulaşan** eski bir komut yeni durumu ezebilir. Menu alanı isteğe bağlı tuttu. Alanın Kitchen'da saklanması migration ister; Kitchen aralığında boş numara yoktur (V90, birleşmemiş #80'de).
- **Ortam:** Menu'nun uçları #50'de. Ortak ortamda anahtar çifti, restoran izni ve TLS ya da iç ağ HTTP kararı uygulanmadı.
- Sonucu bilinmeyen bir komut varken personelin **yeni** anahtarla yeni karar vermesi engellenmez; bu ayrı bir iş kuralı olurdu. Arayüz aynı işlemi tekrarlarken anahtarı korumalıdır.
- Kitchen onaylanmış komutun makbuzunu saklamaz; aynı anahtarla tekrar sorulduğunda Menu'dan alınır.
- Bu adaptör yalnız Menu adresine ADR-ORTAK-001'i uygular. Auth `/session` adresi #61'deki HTTPS kuralını korur; o uyarlama ayrı bir değişikliktir.

### 11.7 Doğrulama

**Yerel testler (30 Kasım 2026, Kitchen `clean verify`: 719 test geçti):**
- Taşıma testleri (`HttpMenuClientTests`) yerel bir HTTP sunucusuna karşı gerçek adaptörü çalıştırır. Gönderilen gövde, header ve JWT alanları, makbuz ayrıştırma, ret tablosu, yönlendirmenin izlenmemesi, zaman aşımı, kapalı port, büyük yanıt ve bozuk sayfalar sınanır.
- ADR-ORTAK-001 testleri (`InternalHttpPolicyTests`) ve yapılandırma testleri (`KitchenMenuPropertiesTests`) bu kurala uyumu sınar.
- `KitchenMenuHttpWiringTests` tam Kitchen uygulamasını gerçek adaptörle, imzayı açık anahtarla doğrulayan bir test sunucusuna bağlar.
- Yaşam döngüsü testleri gerçek PostgreSQL ve Menu portunun test karşılığıyla (`FakeMenuCatalogue`) çalışır.

**Gerçek Menu ile geçici deneme (30 Kasım 2026, 18/18 senaryo geçti):**
- **Kurulum:**
  - Kitchen bu branch'in kodunu (`9b5c459`), Menu `dev` + #50 kodunu (`eca301c`) çalıştırdı.
  - İki uygulama ayrı süreçlerde, ayrı PostgreSQL veritabanlarıyla çalıştı.
  - Kitchen'ın gerçek adaptörü Menu'nun gerçek uçlarına ve servis kimliği doğrulayıcısına bağlandı.
  - Yalnız o denemede üretilen anahtarlar kullanıldı.
  - Bağlantı loopback üzerinden düz HTTP'ydi (ADR-ORTAK-001). Bir senaryo HTTPS ile çalıştı; sertifika ve host adı doğrulaması açıktı.
- **Sınananlar:**
  - Komut ve sonuç: üç durum, `NO_CHANGE`, replay, aynı anahtarla farklı içerik, aynı komutun 8 eşzamanlı teslimi, kaybolan yanıt ve aradaki başka personel kararı.
  - Ret ve hata: reddedilmiş komutun yeniden gönderilmemesi; Menu'nun hata kodları (nedensiz kapatma, başka restoranın ürünü, olmayan ürün, availability kaydı yokluğu, `VERSION_CONFLICT`); izinli olmayan restoranda `CALLER_REFUSED`.
  - İmza: Menu, imzalanan gövde veya sayfa değiştirilince isteği reddetti.
  - Kapalı liste Menu tablosuyla karşılaştırıldı.
  - Kesinti ve yeniden başlatma: Menu kapalıyken hiçbir sonuç gösterilmedi; iki uygulamanın yeniden başlatılmasında kalıcılık korundu.
  - Kitchen'ın gerçek cookie/JWT/rol/CSRF zinciri.
  - Loglarda parola, anahtar, token veya CSRF değeri bulunmadı.
- **Yalnız teste ait karşılıklar (depoda yok):**
  - Auth'un `/session` teyidi: yerel bir HTTPS sunucusu.
  - Personel token'ları: test anahtarıyla imzalandı.
  - Ürün verisi: SQL ile eklendi.
  - Yanıt kaybı: Kitchen ile Menu arasına konan ve bir yanıtı bilerek düşüren aracı.
  - `VERSION_CONFLICT`: Kitchen `expectedVersion` göndermediği için Menu'ya doğrudan imzalı çağrıyla üretildi; Kitchen'daki eşlemesi taşıma testlerindedir.
- **DOĞRULANMADI:** ortak ortam (anahtar dağıtımı, restoran izni, Compose ağında HTTP ya da gerçek TLS), gerçek Auth ile bu akış, mutfak ekranı. #50 birleşmeden `dev`'de çalışan bir Menu ucu yoktur.
