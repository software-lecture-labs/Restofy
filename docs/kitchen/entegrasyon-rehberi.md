# Kitchen entegrasyon rehberi

Kitchen'ı çağıracak veya Kitchen'dan veri bekleyecek ekipler için. **Güncelleme:** 29 Kasım 2026 (KITCHEN-INT-01 personel doğrulaması; KITCHEN-INT-04 Menu, [§11](#11-menu-entegrasyonu-kitchen-int-04)). Etiketler: **UYGULANDI**, **UYGULANMADI**, **DOĞRULANMADI**.

Kimlik doğrulama konusunda [kitchen-01](../../backend/services/kitchen-service/docs/kitchen-01-contract.md) ve [kitchen-02](../../backend/services/kitchen-service/docs/kitchen-02-contract.md) sözleşme notlarındaki eski "kimlik doğrulayan bileşen yok" ifadelerinin yerine bu belge geçer. İş kuralları o notlardadır.

## 1. Kitchen bugün ne sağlıyor?

| Yüzey | Kim çağırır | Durum |
|---|---|---|
| Personel HTTP API'si `/api/v1/kitchen/**` | Personel tarayıcısı (Gateway üzerinden) | **UYGULANDI**; ortak ortamda HTTPS Auth adresi yok ([#63](https://github.com/software-lecture-labs/Restofy/issues/63)), **DOĞRULANMADI** |
| Servisten servise HTTP ucu | Order, Menu veya başka servis | **UYGULANMADI**. `/api/v1/internal/**` dahil başka her yol reddedilir |
| Giden olaylar (Order, Notification) | Kitchen → diğerleri | Outbox'a yazılır, **teslim edilmez** |
| Menu komutları ve kapalı ürün sorgusu | Kitchen → Menu | Kitchen modeli Menu'nun canonical v1 sözleşmesine uygun (**UYGULANDI**); Menu'da HTTP ucu olmadığı için gerçek adaptör **UYGULANMADI** (§11) |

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
| `GET /products/closed` (Menu'den okur; Menu bağlı değil) | Hayır | Hayır |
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
- Auth: [kitchen-auth-requests-01](integration/kitchen-auth-requests-01.md). Açık anahtarın kaynağı ve `/session` kullanımı yanıtlandı ve Kitchen'da uygulandı. **Açık:** iç ağda HTTPS ([#63](https://github.com/software-lecture-labs/Restofy/issues/63)). HTTP istisnası önerisi ([PR #69](https://github.com/software-lecture-labs/Restofy/pull/69)) birleşmedi ve Kitchen'da uygulanmadı; HTTPS şartı geçerlidir ([AUTH-02](integration/kitchen-auth-requests-01.md)).
- Order ve Menu bağlantılarında güvenilir servis kimliği ve personel delegasyonu: **ortak sözleşme bekliyor, uygulanmadı**. Sözleşmenin cevaplaması gerekenler ve Kitchen'da kalan güvenlik işi [AUTH-05](integration/kitchen-auth-requests-01.md) içindedir.

**Sonraki işler (bu taskın tamamlanma şartı değil):**
- Order: iç alıcı, mesaj uyumu, gönderici adaptör ve Order kaynaklı iptal. Ayrı entegrasyon işidir.
- Menu: model uyarlaması yapıldı (§11). HTTP sözleşmesi, servis kimliği ve gerçek adaptör Menu'yu bekliyor: [kitchen-menu-requests-01](integration/kitchen-menu-requests-01.md).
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

> **Gerçek Kitchen → Menu bağlantısı yoktur.** Menu'da Kitchen'ın çağırabileceği bir HTTP ucu, Kitchen'ı tanıyan bir servis kimliği ve makine okunur hata kodu henüz yoktur. Kitchen bu yüzden her komutu ve kapalı ürün sorgusunu `503 MENU_NOT_INTEGRATED` ile cevaplar. Eksikler: [kitchen-menu-requests-01](integration/kitchen-menu-requests-01.md).

Menu, ürün availability bilgisinin **tek yazarıdır** ([ADR-MENU-002](../decisions/ADR-MENU-002-kitchen-availability-komutlari.md)). Kitchen kopya tutmaz; yalnız kimin neyi istediğini ve Menu'nun ne yanıtladığını kaydeder.

### 11.1 Port ve uç eşlemesi

| Kitchen personel ucu | Port | Menu'daki karşılığı | Menu HTTP ucu |
|---|---|---|---|
| `PATCH /api/v1/kitchen/products/{productId}/availability` (KITCHEN) | `MenuAvailabilityPort.change` | `KitchenAvailabilityCommandService.handle` (`dev`) | **Yok** |
| `GET /api/v1/kitchen/products/closed` (KITCHEN, ADMIN) | `MenuClosedProductsPort.list` | `KitchenClosedProductsService.list` (PR #50, birleşmemiş) | **Yok** |

Komut alanları: `commandId`, `productId`, `targetStatus`, `reasonCode`, `reasonText` (canonical v1). Restoran ve personel istek alanı değildir; Menu bunları yalnız doğrulanmış servis kimliğinden alır. Menu'nun isteğe bağlı `expectedVersion` alanı **gönderilmez** (§11.6).

### 11.2 Güvenlik ve restoran kapsamı

- Personel uçları §2 ve §3'teki düzendedir: komut yalnız KITCHEN, CSRF ve Auth teyidi ister; kapalı liste KITCHEN ve ADMIN'e açıktır ve teyitsiz okumalardandır.
- Restoran ve personel **yalnız** doğrulanmış kimlikten porta girer; gövde ve header'daki değerler yok sayılır. Başka restoranın ürünü ve olmayan ürün aynı `404 PRODUCT_NOT_FOUND`'dur.
- Kapalı liste portu bugün yalnız restoranı geçirir. Adaptör bu okumada personel kimliği gönderecek olursa ucun teyitsiz kalıp kalamayacağı **önce** yeniden değerlendirilmelidir (`StaffReadEndpoints`).
- Kitchen → Menu servis kimliği **uygulanmadı** (D-09). Kitchen'da Menu için anahtar, token veya yeni ENV yoktur.
- Gelecekteki adaptörün şartları: Menu'nun onaylı imza biçimi; HTTPS ya da yalnız [ADR-ORTAK-001](../decisions/ADR-ORTAK-001-ic-agda-http.md) koşullarında iç ağ HTTP'si; yönlendirme izlememe; kendiliğinden yeniden deneme yapmama; token ve gövdeyi loglamama.

### 11.3 İdempotency, sürüm ve yanıt anlamları

- **Bir `Idempotency-Key` = bir iş komutu** ve Menu'nun `commandId` değeridir. Aynı işlemin tekrarı aynı anahtar, aynı gövde ve aynı personelle yapılır; yeni karar yeni anahtar ister. Kitchen anahtar üretmez ve kendiliğinden tekrar denemez.
- Aynı anahtar farklı ürün, durum, neden veya personelle gelirse Kitchen `409 COMMAND_ID_CONFLICT` döner ve Menu'ya sormaz. Aynı anahtar başka restoranda bağımsızdır.
- Sonucu bilinmeyen ve onaylanmış komutun tekrarı Menu'ya yeniden gönderilir; Menu kalıcı kaydından ilk makbuzu döndürür ve yeniden uygulamaz.
- **Reddedilmiş komutun tekrarı Menu'ya gönderilmez**; Kitchen kaydındaki ret döner. Menu reddi kaydetmediği için yeniden gönderilen komut sonradan uygulanabilirdi.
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

Alanlardan biri eksikse, sürüm negatifse veya `status` istenen durumdan farklıysa yanıt başarı sayılmaz (`503`, `INCONSISTENT_RESPONSE`). Yanıtta zaman, personel ve yayın bilgisi yoktur; availability bir ürünü yayınlamaz veya arşivden çıkarmaz.

### 11.4 Hata ve erişilemezlik davranışı

`retryable`, **aynı anahtarla aynı isteğin** tekrarını anlatır.

| Menu sonucu | Kitchen yanıtı | `retryable` | Komut kaydı |
|---|---|---|---|
| Ürün yok veya başka restoranın | `404 PRODUCT_NOT_FOUND` | `false` | `REJECTED` |
| Availability kaydı yok | `409 AVAILABILITY_MISSING` | `false` | `REJECTED` |
| Geçersiz komut (ör. nedensiz kapatma) | `400 INVALID_COMMAND` | `false` | `REJECTED` |
| Komut kimliği başka içerikte | `409 COMMAND_ID_CONFLICT` | `false` | `REJECTED` |
| Sürüm çakışması | `409 AVAILABILITY_CONFLICT` | `false`: ürünü kontrol edip yeni anahtarla yeni karar verin | `REJECTED` |
| Menu Kitchen'ı çağıran olarak kabul etmedi | `503 MENU_CALLER_REFUSED` | `true` | `UNCONFIRMED` |
| Zaman aşımı, bağlantı, 5xx, okunamayan veya çelişen yanıt | `503 MENU_UNAVAILABLE` + `Retry-After: 2`. Komut uygulanmış **olabilir** | `true` | `UNCONFIRMED` |
| Daha önce onaylanan komuta sonradan ret | `409 COMMAND_ALREADY_CONFIRMED` | `false` | `CONFIRMED` kalır |
| Adaptör yok | `503 MENU_NOT_INTEGRATED` (hiçbir şey gönderilmedi) | `false` | `UNCONFIRMED` |

**Kapalı liste** hiçbir hatada boş liste dönmez: `503 MENU_UNAVAILABLE` veya `MENU_NOT_INTEGRATED`. Boş liste yalnız Menu "kapalı ürün yok" dediğinde görünür. İstenmeyen durum, tekrar eden ürün, yanlış sıra, negatif sürüm, toplamla çelişen sayfa (toplam doluyken boş sayfa dahil) iletilmez.

Liste öğesi: `productId, productName, status, reasonCode, reasonText, changedAt, changedByUserId, version, published, active`. `published` ve `active` Menu'nun ham bayraklarıdır (`null`: Menu bildirmedi); arşivli veya yayınsız bir ürün de kapalı olabilir. Süzgeç ve sayfalama: `status` (verilmezse iki kapalı durum), `page` (0 tabanlı), `size` (1–100, varsayılan 20); sıra en yeni kapatma önce.

### 11.5 Yapılandırma ve çalıştırma

Yeni ayar, ENV, Compose değişikliği veya migration **yoktur**. Gerçek adaptör bean'i eklenmedikçe `MenuIntegrationConfiguration`'ın reddeden varsayılanı kullanılır. `MENU_SERVICE_URL` ve `REST_CLIENT_*` ortak ayarları Compose'da zaten vardır; Kitchen bugün Menu için bunları okumaz.

### 11.6 Bilinen sınırlar ve açık kararlar

- **Kapatma nedeni:** Kitchen nedeni isteğe bağlı tutar (KITCHEN-03 ürün kararı); Menu kapatmada kod ister. Nedensiz kapatma Menu kuralıyla reddedilir. Ürün kararı gerekir (talep belgesinde K-1).
- **Sıra:** `expectedVersion` gönderilmediği için Menu'ya **geç ulaşan** eski bir komut yeni durumu ezebilir. Alanın saklanması Kitchen migration'ı ister; Kitchen aralığında boş numara yoktur (V90, birleşmemiş #80'de). K-2.
- Sonucu bilinmeyen bir komut varken personelin **yeni** anahtarla yeni karar vermesi engellenmez; bu ayrı bir iş kuralı olurdu. Arayüz aynı işlemi tekrarlarken anahtarı korumalıdır.
- Kitchen onaylanmış komutun makbuzunu saklamaz; aynı anahtarla tekrar sorulduğunda Menu'dan alınır.

### 11.7 Doğrulama (29 Kasım 2026)

- **Yerel testler:** gerçek PostgreSQL ve Menu portunun test karşılığı (`FakeMenuCatalogue`, Menu işleyicisinin bugünkü kurallarını izler). HTTP adaptörü olmadığı için **taşıma katmanı testi yoktur**.
- **Gerçek Menu ile geçici deneme:** `dev` `9a7f560` Menu uygulaması ve #50 (`9191871`) ile Kitchen, ayrı süreçler ve ayrı PostgreSQL veritabanları olarak çalıştırıldı; 16 senaryo geçti. Üç durum, `NO_CHANGE`, replay, 8 eşzamanlı teslim, yanıt kaybı, arada başka personelin değişikliği, Menu'nun ürettiği sürüm çakışması, tenant, availability kaydı yokluğu, kapalı liste (Menu tablosuyla karşılaştırmalı), Menu kapalıyken davranış, iki uygulamanın yeniden başlatılması ve Kitchen'ın gerçek cookie/JWT/rol/CSRF zinciri sınandı.
- **Yalnız test karşılığı olanlar (depoda yok):** iki servis arasındaki HTTP ucu ve istemci, Menu'daki çağıran kimliği, hata kodları (exception adı), Auth'un oturum teyidi, ürün seed verisi; sürüm çakışması denemede Menu'ya yanlış `expectedVersion` verilerek üretildi.
- **DOĞRULANMADI:** gerçek HTTP sözleşmesi, servis kimliği, TLS veya iç ağ HTTP'si, gerçek Auth, ortak ortam ve mutfak ekranı.
