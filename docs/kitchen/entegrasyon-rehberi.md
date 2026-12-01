# Kitchen entegrasyon rehberi

Kitchen'ı çağıracak veya Kitchen'dan veri bekleyecek ekipler için. **Güncelleme:** 1 Aralık 2026 (KITCHEN-INT-01 personel doğrulaması; KITCHEN-INT-02 Order olay alımı, [§11](#11-order--kitchen-olay-alımı-ve-order-talepleri); KITCHEN-INT-03 Order'a olay teslimatı, [§12](#12-kitchen--order-olay-teslimatı-kitchen-int-03)). Etiketler: **UYGULANDI**, **UYGULANMADI**, **DOĞRULANMADI**.

Kimlik doğrulama konusunda [kitchen-01](../../backend/services/kitchen-service/docs/kitchen-01-contract.md) ve [kitchen-02](../../backend/services/kitchen-service/docs/kitchen-02-contract.md) sözleşme notlarındaki eski "kimlik doğrulayan bileşen yok" ifadelerinin yerine bu belge geçer. İş kuralları o notlardadır.

## 1. Kitchen bugün ne sağlıyor?

| Yüzey | Kim çağırır | Durum |
|---|---|---|
| Personel HTTP API'si `/api/v1/kitchen/**` | Personel tarayıcısı (Gateway üzerinden) | **UYGULANDI**; ortak ortamda HTTPS Auth adresi yok ([#63](https://github.com/software-lecture-labs/Restofy/issues/63)), **DOĞRULANMADI** |
| Order olay alımı `POST /api/v1/internal/kitchen/order-events` | Order Service (imzalı servis kimliği, yalnız HTTPS) | **UYGULANDI**: sipariş kabulü ve üç iptal olayı; kısmi iptal uygulanmaz (D-02); varsayılan kapalı (§11) |
| Diğer servisten servise HTTP uçları | Menu veya başka servis | **UYGULANMADI**. Bu tek yol dışında `/api/v1/internal/**` dahil her yol reddedilir |
| Giden olaylar (Order, Notification) | Kitchen → diğerleri | Outbox'a yazılır. Order'a teslim yalnız `kitchen-order` profiliyle (varsayılan kapalı, §12). Notification'a **teslim edilmez** |
| Menu komutları | Kitchen → Menu | Port var, gerçek adaptör **UYGULANMADI** |

**Bir servis Kitchen personel API'sini kendi kimliğiyle çağıramaz.** Servis kimliği hiçbir personel yetkisi vermez; personel cookie'sini başka bir servisin saklayıp kullanması da desteklenen bir sözleşme değildir.

## 2. Personel kimlik doğrulaması

Kaynaklar: Auth sorumlusunun 26 Kasım 2026 yanıtları ([PR #61](https://github.com/software-lecture-labs/Restofy/pull/61) yorumları) ve `dev`'deki [personel oturumu sözleşmesi](https://github.com/software-lecture-labs/Restofy/blob/c5981b89619eb6b6967e0cb06578f938b17d8c1e/docs/auth-service/staff-contract.md) ([PR #67](https://github.com/software-lecture-labs/Restofy/pull/67); [yerel kopya](../auth-service/staff-contract.md)). Eski `feature/auth-service` dalındaki sözleşme geçerli değildir. `ADR-AUTH-Q5` ve `ADR-QR-003` yalnız QR kapsamındadır, Kitchen'ı bağlamaz.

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
| `GET /orders/{orderId}/order-cancellations` (Order'ın iptal soruları, §12.5) | Hayır | Hayır |
| `GET /products/closed` (Menu'den okur; Menu bağlı değil) | Hayır | Hayır |
| `GET /reports/daily`, `GET /waste` | Hayır | Hayır |
| `PATCH /orders/{orderId}/start-preparation`, `.../mark-ready` | Evet: durum, geçmiş, outbox | **Evet** |
| `POST /orders/{orderId}/cancellation-requests` | Evet: talep, outbox | **Evet** |
| `POST /orders/{orderId}/order-cancellations/{cancellationId}/answer` | Evet: mutfak cevabı, outbox | **Evet** |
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
| `GET /orders/{orderId}/order-cancellations` | ✔ | ✔ | 403 |
| `POST /orders/{orderId}/order-cancellations/{cancellationId}/answer` | ✔ | 403 | 403 |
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
| Menu bağlı değil / sonucu bilinmiyor | `503`, `MENU_NOT_INTEGRATED` / `MENU_UNAVAILABLE`; asla başarı |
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
- Bu alanlar bir **beyandır**: alıcı servis Kitchen'ın servis kimliğini ayrıca doğrulamadan bunlara güvenemez. Kitchen'ın **giden** çağrılarında servis kimliği yalnız Order'a giden teslimatta vardır (§12.2); diğerleri için **UYGULANMADI** ([AUTH-05](integration/kitchen-auth-requests-01.md)). Order'dan gelen olayların kimlik doğrulaması §11.2'dedir ve personel yetkisi vermez.
- Aynı `Idempotency-Key` başka bir personel tarafından kullanılırsa `409`.

## 7. Giden olaylar

Ortak zarf: `eventId, eventType, schemaVersion (1), occurredAt, restaurantId, orderId, aggregateVersion, correlationId, causationId, payload`.

| Olay | Hedef | `payload` |
|---|---|---|
| `KitchenPreparationStarted` | Order | `preparationStatus=PREPARING, startedAt` |
| `KitchenOrderReady` | Order, Notification | `preparationStatus, startedAt, readyAt` |
| `KitchenCancellationRequested` (ek alan `requestId`) | Order | `orderId, reasonCode, productId, orderItemId`; yalnız `OTHER`'da `reasonText` (§11.6) |

Bunlar Kitchen'ın outbox zarfıdır. Order'a gönderilen gövde bundan farklıdır ve §12.1'dedir. Notification için taşıma, hedef adres ve servis kimliği yoktur. Tüketici en az bir kez teslimata göre `eventId` ile tekilleştirmelidir.

## 8. Açık talepler

**KITCHEN-INT-01 (Auth taskı):**
- Auth: [kitchen-auth-requests-01](integration/kitchen-auth-requests-01.md). Açık anahtarın kaynağı ve `/session` kullanımı yanıtlandı ve Kitchen'da uygulandı. **Açık:** iç ağda HTTPS ([#63](https://github.com/software-lecture-labs/Restofy/issues/63)). HTTP istisnası önerisi ([PR #69](https://github.com/software-lecture-labs/Restofy/pull/69)) birleşmedi ve Kitchen'da uygulanmadı; HTTPS şartı geçerlidir ([AUTH-02](integration/kitchen-auth-requests-01.md)).
- Order'a giden teslimatta servis imzası var (§12.2). Menu bağlantısında güvenilir servis kimliği ve personel delegasyonu: **ortak sözleşme bekliyor, uygulanmadı**. Sözleşmenin cevaplaması gerekenler ve Kitchen'da kalan güvenlik işi [AUTH-05](integration/kitchen-auth-requests-01.md) içindedir.

**Sonraki işler (bu taskın tamamlanma şartı değil):**
- Order: Kitchen–Order iptal yaşam döngüsü bu PR'da tamam (§11, §12); kalanlar ortam hazırlığı ve D-02 (§12.10).
- Menu: HTTP sözleşmesi, ürün açma/kapama adaptörü ve model kararları. Ayrı entegrasyon işidir.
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

Order olay alıcısının ayarları §11.2.1'dedir.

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

## 11. Order → Kitchen olay alımı ve Order talepleri

Order ekibi için. Yalnız PR #47'deki Order taleplerine (`6d4fdb3`, `docs/order-service/kitchen-entegrasyon-rehberi.md`) Kitchen tarafında yapılan hazırlığı anlatır. Order sorumlusunun sonradan verdiği yanıtlar işlenmiştir; yanıttaki bir davranış PR #47 kodunda henüz yoksa ayrıca belirtilir. PR #47 ve QR'ın masa numarası değişikliği (PR #78) artık `dev`'dedir; aşağıda "PR #47 göndericisi" `dev`'deki Order göndericisidir.

> **Order–Kitchen entegrasyonu ortak bir ortamda etkinleştirilmedi.** `dev`'deki Order kabul mesajında `tableNumber` gönderir; bu alanı taşımayan, daha önce kaydedilmiş olaylar **reddedilir**. Kısmi iptal (`OrderItemsCancelled`) `422` alır ve `READY` siparişe kesin iptal uygulanmaz (D-02, §11.5). Ortak ortamda Kitchen için HTTPS yoktur. Bu konular çözülmeden Order'da `order-kitchen` profili Kitchen'a karşı açılmamalıdır: reddedilen olay Order outbox'ında kalıcı hataya düşer ve aynı siparişin sonraki olaylarını durdurur.

### 11.1 Taleplerin durumu

Beklenen yanıtların ayrıntısı Order sorumlusuyla ayrıca paylaşılır; `KO2-xx` numaraları o listedeki maddelerdir. "Ekip kararı", yalnız Order'ın veya yalnız Kitchen'ın veremeyeceği kararları gösterir.

| Order talebi | Kitchen tarafında hazır | Açık kalan | Sonraki gerçek entegrasyona kaldı |
|---|---|---|---|
| Olay alım ucu | Uç var; yalnız sipariş kabulünü işler; varsayılan kapalı | Ortak ortamda HTTPS (ekip kararı, KO2-07) | Gerçek bağlantı ve etkinleştirme |
| Servis imzası, restoran kapsamı, HTTPS | Doğrulama hazır; anahtar rotasyonu yerelde denendi | `kid` ve açık anahtar paylaşımı (KO2-07); HTTPS | Ortak ortam denemesi |
| `eventType: "OrderAccepted"` | Hazır | – | – |
| Zorunlu `tableId`, isteğe bağlı `tableNumber` | `tableId` kabul ediliyor. `tableNumber` **zorunlu kaldı** | – (`dev`'deki Order numarayı sipariş anında alıp gönderir) | – |
| Fiyat ve misafir bilgisi kabul etmeme | Zaten vardı | – | – |
| Seçenek, alan ve boyut sınırları | Hazır; saklanamayan metin açıkça reddediliyor | Order'ın kalem adedi ayarı, ortak sınır belirlenmeden 999 üstüne açılmamalı (KO2-09) | – |
| Tekrar teslim ve yeniden gönderim | Reddedilen veya geçici hata alan olay iz bırakmıyor; aynı gövde yeniden değerlendiriliyor. Yalnız `tableId`'si farklı tekrar ayırt edilemiyor | Otomatik yeniden sıraya alma yok; `dev`'de tek teslim için operatör betiği var (KO2-04) | – |
| Giden olayların taşınması (`OrderEventSink`, çalıştırıcı) | İstemci ve zamanlayıcı `kitchen-order` profiliyle var (§12) | – | Ortamda açılması (§12.10) |
| `kitchenStatus` eşlemesi, `PREPARING` → `READY` sırası | Hazır; gerçek Order ile denendi (§12.1, §12.6, §12.9) | – | – |
| Kitchen iptal talebinin Order'a eşlenmesi | Hazır; gönderilir, yanıttaki karar uygulanır (§12.1, §12.4) | – | – |
| `OTHER` açıklaması | Hazır: personel API'si 1–300 karakter zorunlu tutuyor; yerel olay yükü `reasonText`'i yalnız `OTHER`'da taşıyor | – | Gönderim |
| `APPLIED` / `REJECTED` yanıtını karara çevirme | Hazır; eksik yanıt uygulanmıyor (`DECISION_INCOMPLETE`, KO2-08) (§12.4) | Eksik yanıtın uzlaştırılması | – |
| Order kaynaklı iptal onayı | Hazır: kayıt, personel cevabı ve Order'ın sonucu (§11.5, §12.5) | – | – |
| Yerel talebi olmayan kesin tam iptal | Hazır: `WAITING`/`PREPARING` iptal edilir, açık kayıtlar kapanır (§11.5) | `READY` davranışı (D-02) | – |
| Kısmi iptal tüm siparişi iptal etmesin, yanlış başarı dönmesin | Hazır: `422`, hiçbir veri değişmez | Mutfak ekranındaki davranış ekip kararı (D-02) | Kısmi iptalin uygulanması |
| Dört iptal olayı, commit sonrası `204` | Üç olay uygulanır ve commit sonrası `204` döner; `OrderItemsCancelled` `422` | D-02 | Kısmi iptal |
| Kitchen'ın giden isteklerini imzalaması | Hazır (§12.2) | – | Anahtar dağıtımı, güven ilişkisi |
| İki yönlü uçtan uca deneme | Gerçek Order ile geçici ortamda yapıldı (§12.9) | – | Ortak ortam |

### 11.2 Uç ve güvenlik koşulları

`POST /api/v1/internal/kitchen/order-events`, `Content-Type: application/json`. Doğrudan `kitchen-service`'e gider; API gateway bu yolu yönlendirmez.

#### 11.2.1 Yapılandırma

| Ayar | Anlamı |
|---|---|
| `KITCHEN_ORDER_CALLER_PUBLIC_KEYS` | JSON nesnesi: `kid` → Base64 X.509 RSA açık anahtar (en az 2048 bit). Order'ın `ORDER_KITCHEN_CALLER_PRIVATE_KEY` anahtarının açık yarısı; `kid`, `ORDER_KITCHEN_CALLER_KEY_ID` ile aynı olmalı |
| `ORDER_KITCHEN_SERVICE_RESTAURANTS` | Order'ın olay gönderebileceği restoran UUID'leri, virgülle ayrılmış, küçük harfli standart biçim. PR #47 aynı adı Order'da da kullanır |

- İkisi birlikte dolu değilse uç **kapalıdır**; her istek `401` alır.
- İkisi dolu ve biri kullanılamaz haldeyse Kitchen başlamaz; hata iletisi değeri yazmaz.
- Compose bu iki ayarı yalnız `kitchen-service`'e verir. `.env.example` içinde boşturlar. Özel anahtar Kitchen'a verilmez.
- Her ortamda ayrı anahtar çifti kullanılmalıdır.

**Anahtar değiştirme sırası:** (1) yeni açık anahtar, yeni `kid` ile Kitchen haritasında eskisinin yanına eklenir ve Kitchen yeniden başlatılır; (2) Order yeni `kid` ile imzalamaya geçer; (3) eski anahtar haritadan çıkarılır ve Kitchen yeniden başlatılır. İmzalayan önce değiştirilirse istekler `401` alır.

`ORDER_KITCHEN_SERVICE_RESTAURANTS` ortak `.env.example` dosyasında **bir kez** bulunur; Order ve Kitchen alıcısı aynı satırı kullanır. İkinci kez eklenmemelidir: sonradan gelen boş bir tekrar doldurulan değeri ezer.

#### 11.2.2 HTTPS

Kitchen yalnız **sunucunun kendisinin güvenli gördüğü** bağlantıyı kabul eder; `X-Forwarded-Proto` ve `Forwarded` başlıklarına güvenmez. Bu depodaki compose düzeninde Kitchen için TLS dinleyicisi yoktur. Bu nedenle ortak ortamda imzalı istek de `403 HTTPS_REQUIRED` alır. TLS'i bir vekilde sonlandırmak, ayrıca kararlaştırılması gereken bir güven ayarı ister (KO2-07).

#### 11.2.3 İmzalı kimlik

`Authorization: Service <JWT>`; `RS256` ve `kid`; en çok 4096 karakter.

| Claim | Kural |
|---|---|
| `iss` / `sub` | `restofy-order` / `order-service` |
| `aud` | `restofy-kitchen` |
| `scope` / `token_type` | `kitchen:order-events` / `service` |
| `jti` | Küçük harfli standart biçimde UUID |
| `iat`, `nbf`, `exp` | `iat = nbf`; `iat` gelecekte olamaz; süre dolmamış ve `exp ≤ iat + 30` |
| `restaurant_id` | İzinli listede; gövdedeki `restaurantId` ile aynı |
| `method` / `target` | `POST` / `/api/v1/internal/kitchen/order-events` |
| `body_sha256` | Gönderilen baytların küçük harfli onaltılık SHA-256 özeti |

Saat farkı toleransı yoktur; iki servisin saati eşitlenmiş olmalıdır.

Kontrol sırası: kimlik (`401`) → HTTPS (`403`) → istek imzalananla aynı mı: yöntem, ham yol, sorgu yok, `Cookie`, `Origin` ve `Content-Encoding` yok, tek `Authorization` (`403`) → gövde en çok 262.144 bayt (`413`) → gövde özeti (`403`) → gövdedeki restoran (`403`). Bu yolda CSRF koruması kapalıdır: oturum ve çerez yoktur, `Cookie` veya `Origin` taşıyan istek reddedilir. Diğer yolların güvenlik kuralları değişmedi.

#### 11.2.4 Kimliğin yeniden kullanılması (`jti`)

Kitchen `jti` zorunlu tutar, fakat **saklamaz**. Gerekçe:

- İmza yöntemi, yolu, restoranı ve gövdenin özetini bağlar. Ele geçirilen bir kimlikle yalnız **aynı gövde**, aynı uca, en çok 30 saniye içinde gönderilebilir.
- Uygulanan tek olay sipariş kabulüdür. `eventId` ve restoran–sipariş çifti veritabanında kalıcı olarak tekildir; Kitchen sipariş silmez. Aynı gövde ikinci sipariş oluşturmaz ve hazırlık ya da iptal durumunu geri almaz.
- İlk isteği Kitchen'a ulaşmadan yakalayıp sonradan gönderen biri, yalnız Order'ın imzaladığı gerçek siparişi oluşturabilir.

Kalan risk: süre içinde aynı isteğin çok kez gönderilmesi yinelenen sorgu, log ve sayaç yükü üretir; hız sınırı yoktur. Bu gerekçe her uygulanan olay türü için `eventId` ile kalıcı tekilleştirmeye dayanır; iptal olayları için bkz. §11.5.

### 11.3 Sipariş kabul sözleşmesi (`schemaVersion` 1)

Bilinmeyen alan (fiyat, vergi, ödeme durumu ve misafir oturumu dahil), yinelenen anahtar, tip dönüştürme, fazladan içerik ve UTF-8 olmayan bayt reddedilir.

| Alan | Kural |
|---|---|
| `eventId` | UUID, zorunlu |
| `eventType` | Zorunlu, yalnız `OrderAccepted` |
| `schemaVersion` | `1` |
| `occurredAt` | ISO-8601 an, zorunlu |
| `correlationId` | İsteğe bağlı, en çok 64, `A-Z a-z 0-9 . _ -` |
| `restaurantId`, `orderId`, `tableSessionId` | UUID, zorunlu |
| `tableId` | UUID, zorunlu. Doğrulanır, **saklanmaz** |
| `tableNumber` | **Zorunlu**, boş olamaz, en çok 40. Sipariş anındaki masa numarası; mutfak ekranında gösterilir |
| `aggregateVersion` | 0 veya büyük |
| `orderNumber` | Boş olamaz, en çok 40 |
| `items` | 1–200; `orderItemId` sipariş içinde ve restoranda tekil |
| `items[].productId`, `productName` | UUID; ad boş olamaz, en çok 200 |
| `items[].quantity`, `note` | 1–999; not isteğe bağlı, en çok 1000 |
| `items[].options` | En çok 100 (50 çıkarılan + 50 eklenen); aynı `optionId` bir kalemde bir kez |
| `options[]` | `action` (`ADD`/`REMOVE`), `optionId`, `name` (en çok 150), `quantity` (1–99), `note` (isteğe bağlı, en çok 500) |

Metinlerde NUL karakteri ve eşsiz surrogate bulunamaz. Sınırı aşan mesaj bütünüyle reddedilir; hiçbir şey kesilmez.

Order'da kabul olayı checkout sırasında sipariş başına bir kez oluşur ve tekrarında aynı `eventId` kullanılır.

**`tableId`'nin saklanmaması.** Yalnız `tableId`'si değişen bir tekrar `204` alır. Bunu kabul edilebilir kılan, Kitchen'ın **kendi** davranışıdır: tekrar teslim saklanan hiçbir veriyi değiştirmez; Kitchen `tableId`'yi saklamaz, göstermez ve hiçbir karar veya yetki için kullanmaz. Kitchen, `tableId`'nin masa oturumuna ait olduğunu **denetlemez**; tutarsız bir değeri ilk teslimde de tekrarda da fark etmez.

Doğru değerin gelmesi diğer servislere dayanır (QR ve Order: `dev` `00c0ff4`; Order mesajı: PR #47):

| Halka | Kaynak | Dayanağın gücü |
|---|---|---|
| Bir QR masa oturumu tek bir masaya bağlıdır | QR `V26__create_table_sessions.sql`: `table_id NOT NULL` ve `(restaurant_id, table_id)` → `dining_tables` yabancı anahtarı | Veritabanı kısıtı |
| Oturumun masası sonradan değişmez | `TableSession.java:19` `updatable = false`; QR kodunda oturumun `table_id`'sini güncelleyen sorgu görülmedi | **Esas olarak uygulama kodu.** `table_sessions` üzerinde bunu engelleyen trigger yok. Tarama ve kapanış olayı kayıtlarının üçlü yabancı anahtarı yalnız bağlı kayıt varken değişikliği engeller |
| `tableId` ve `tableSessionId` aynı oturumdan döner | `GuestSessionContextReader.java:66` masa kimliğini oturumdan bulur; `GuestSessionValidationService.java:103` ikisini birlikte döndürür | Uygulama kodu |
| Order ikisini aynı QR yanıtından alır ve siparişte değiştirmez | `OrderCheckoutService.java:260`; Order `V42__create_order_tables.sql:118` güncelleme trigger'ı | Kopyalama uygulama kodu; sipariş satırının değişmezliği veritabanı trigger'ı |
| Yeniden gönderim aynı değerleri taşır | PR #47 `KitchenEventProjection` mesajı saklı outbox gövdesinden üretir; gövdeyi güncelleyen kod görülmedi | Uygulama kodu; outbox için veritabanı koruması görülmedi |

Bu **uçtan uca bir garanti değildir.** Karşılaştırılan `tableSessionId` ve `tableNumber` da `tableId`'nin eşitliğini kanıtlamaz. Farklı bir `tableId`'nin tespit edilmesi istenirse alanın saklanması, yani migration gerekir. Bugün bunu gerektiren bir Kitchen davranışı olmadığı için şema değiştirilmedi.

Örnek gövde (`dev`'deki Order `tableNumber` değerini gönderir):

```json
{
  "eventId": "11111111-1111-4111-8111-111111111111",
  "eventType": "OrderAccepted",
  "schemaVersion": 1,
  "occurredAt": "2026-11-26T09:00:00Z",
  "correlationId": "corr-1",
  "restaurantId": "22222222-2222-4222-8222-222222222222",
  "orderId": "33333333-3333-4333-8333-333333333333",
  "aggregateVersion": 0,
  "orderNumber": "A-100",
  "tableId": "88888888-8888-4888-8888-888888888888",
  "tableSessionId": "44444444-4444-4444-8444-444444444444",
  "tableNumber": "12",
  "items": [
    {
      "orderItemId": "55555555-5555-4555-8555-555555555555",
      "productId": "66666666-6666-4666-8666-666666666666",
      "productName": "Burger",
      "quantity": 2,
      "note": "az pişmiş",
      "options": [
        { "action": "REMOVE", "optionId": "77777777-7777-4777-8777-777777777777", "name": "Soğan", "quantity": 1 }
      ]
    }
  ]
}
```

### 11.4 Yanıtlar

**`204` yalnız** olay kalıcı olarak uygulandığında veya aynı `eventId` aynı içerikle tekrar geldiğinde döner. Diğer yanıtların hiçbirinde saklanan veri değişmez. PR #47'de `400`, `409`, `422` ilk denemede kalıcı hatadır; `401`, `403`, `404`, `408`, `429`, `5xx` sınırlı sayıda yeniden denenir.

| Durum | `code` | Ne zaman |
|---|---|---|
| `204` | – | Uygulandı veya aynı olayın tekrarı |
| `400` | `INVALID_ORDER_EVENT` | Sözleşmeye uymayan gövde, bilinmeyen tür veya alan |
| `401` | `UNAUTHENTICATED` | Uç kapalı veya kimlik geçersiz |
| `403` | `HTTPS_REQUIRED`, `REQUEST_NOT_SIGNED`, `RESTAURANT_MISMATCH` | Güvenli bağlantı yok, istek imzalananla aynı değil veya restoran farklı |
| `409` | `CONTENT_CONFLICT` | `eventId` başka içerikle; iptal isteğinde çakışan kimlik ya da başka siparişin kalemi; reddedildiği kayıtlı bir iptalin uygulanması veya uygulandığı kayıtlı birinin reddi |
| `409` | `OTHER_EVENT_STORED` | Sipariş başka bir olayla saklı ya da başka bir kararla iptal edilmiş; reddedilmiş istek için ikinci bir karar olayı |
| `409` | `STALE_VERSION` | Saklanandan eski sipariş sürümü |
| `409` | `NEWER_VERSION_NOT_APPLIED` | Kabul olayında saklanandan yeni sürüm (D-02) |
| `409` | `UNKNOWN_ORDER` | İptal olayı Kitchen'ın tanımadığı bir sipariş için |
| `409` | `NEEDS_RECONCILIATION` | `READY` siparişe kesin iptal (D-02) ya da iptal edilmiş siparişe onay isteği |
| `413` | `BODY_TOO_LARGE` | Gövde sınırı aşıldı |
| `415` | – | İçerik türü JSON değil |
| `422` | `UNSUPPORTED_EVENT_TYPE` | Yalnız `OrderItemsCancelled` |
| `503` | `TEMPORARILY_UNAVAILABLE`, `AUTHENTICATION_UNAVAILABLE` | Beklenmeyen hata |

PR #47'de bir olay en çok 5 kez denenir ve teslim edilmeyen olay aynı siparişin sonraki olaylarını bekletir. Başarısız tek bir teslim, `dev`'deki `backend/services/order-service/ops/requeue-kitchen-delivery.sql` operatör betiğiyle yeniden sıraya alınır; **otomatik** yeniden sıraya alma yoktur.

**Yeniden gönderim:** `204` dışında yanıt alan olaydan Kitchen'da kayıt kalmaz; aynı gövde her seferinde yeniden değerlendirilir. Geçici hatadan (`503`) sonra aynı gövde siparişi bir kez oluşturur.

Örnek hata gövdesi (`application/problem+json`):

```json
{
  "title": "Bad Request",
  "status": 400,
  "detail": "The event does not match the contract; nothing was changed",
  "instance": "/api/v1/internal/kitchen/order-events",
  "code": "INVALID_ORDER_EVENT",
  "violations": ["tableNumber must not be blank"]
}
```

`violations` alan adını ve kuralı yazar; gönderilen değeri yazmaz. Kimlik, HTTPS, imza ve boyut redlerinde `instance` ve `violations` bulunmaz.

#### Tekrar teslim

İçerik karşılaştırması sipariş sürümünü, masa oturumunu, masa ve sipariş numarasını ve bütün kalemleri kapsar. Sipariş numarası, masa numarası ve ürün adının baş ve son boşlukları yok sayılır. `occurredAt` ve `correlationId` saklanmadığı için karşılaştırılmaz. `tableId` de saklanmaz: **yalnız `tableId` değeri farklı olan bir tekrar `204` alır.** İlk kabul olayı, sipariş hazırlanmaya başladıktan veya iptal edildikten sonra da aynı olay sayılır.

### 11.5 İptal olayları

Gövde Order'ın Kitchen projeksiyonundaki alanlardır ve kabul mesajıyla aynı katılıkta okunur: `eventId`, `eventType`, `schemaVersion` (1), `occurredAt`, `correlationId`, `restaurantId`, `orderId`, `orderVersion`, `cancellationId`, `scope` (`FULL`/`PARTIAL`), `kitchenConfirmationRequired`, `items[{orderItemId, quantity, remainingQuantity}]`, `decidedAt`, `rejectionCode`, `reasons[{code}]` (yalnız `OrderCancelled`). Tutar, serbest metin ve kişi bilgisi gelmez; bilinmeyen alan reddedilir.

| Olay | Kitchen'ın yaptığı | Tekilleştirme |
|---|---|---|
| `OrderCancellationRequested` (`kitchenConfirmationRequired=true`) | İsteği personelin cevabı için kaydeder (`order_cancellation_confirmations`); sipariş değişmez. Siparişte aynı anda tek bekleyen istek olur. | `(restaurant_id, request_event_id)` ve `(restaurant_id, cancellation_id)` benzersiz |
| `OrderCancelled` (`FULL`, tüm kalemlerde `remainingQuantity=0`) | Sürüm Kitchen'ın bildiğinden büyükse `WAITING`/`PREPARING` sipariş `CANCELLED` olur ve aşağıdaki kayıtlar aynı transaction'da kapanır. `READY` sipariş iptal edilmez (`409 NEEDS_RECONCILIATION`). | Durum geçmişindeki `source_event_id` |
| `OrderCancellationRejected` | Sipariş değişmez. İstek kaydı varsa `order_outcome=REJECTED`, Order'ın ret kodu, karar zamanı ve olay kimliği yazılır (mutfak onaylamış olsa da). Kayıt yoksa yalnız onaylanır. | Karar olayının kimliği kayıtta |
| `OrderItemsCancelled` | Uygulanmaz: `422` | – |

**`OrderCancelled` ile kapanan kayıtlar:**
- Aynı `cancellationId`'li Order isteği `APPLIED` olur.
- Cevaplanmamış başka bir istek `SUPERSEDED` olur; artık cevaplanamaz.
- Cevaplanmış ama sonucu bilinmeyen istek, kendi cevap tesliminin yanıtını bekler.
- Mutfağın açık kendi talebi `REJECTED` olur; kod `ORDER_ALREADY_CANCELLED`, zaman, sürüm ve olay kimliği bu olaydandır. Bu olay mutfağın kendi talebinden doğmuş olamaz: Order, Kitchen'ın kendi iptalini Kitchen'a göndermez. Bu yüzden talep artık uygulanamaz.

Mutfağın kendi talebi siparişi iptal ettiğinde, cevaplanmamış bir Order isteği de `SUPERSEDED` olur.

§11.2.4'teki koşul (yeni olay türü `eventId` ile kalıcı tekilleştirilmeden uygulanmaz) bu üç türde sağlanır: aynı gövdenin 30 saniye içinde tekrar gönderilmesi ikinci bir değişiklik yapamaz.

Kitchen yalnız Order'ın kararıyla iptal eder. Kitchen'ın kendi talebinin sonucu için Order olay göndermez (§12.4).

**Açık ürün kararları (D-02, uygulanmadı).** Gerçek iki servisle gözlenen etkileri:
- **Kısmi iptal:** `OrderItemsCancelled` `422` alır ve Order'da `FAILED` olur. Order bir siparişin sonraki olaylarını bu teslimden sonra göndermediği için **aynı siparişin sonraki tam iptali de Kitchen'a ulaşmaz**: Order'da `CANCELLED` olan sipariş mutfakta `WAITING` görünmeye devam eder.
- **Gecikmiş kesin iptal:** Order siparişi `RECEIVED` iken anında iptal eder, ama mutfak hazırlayıp `READY` yapmışsa `OrderCancelled` `409` alır ve Order'da `FAILED` olur. Order `CANCELLED`, mutfak `READY` kalır. Bu durumda `PREPARING`/`READY` teslimleri `IGNORED_ORDER_CLOSED` ile onaylanır; Kitchen uyarı loglar.
- **`READY` siparişe gelen onay isteği:** mutfak yalnız reddedebilir. Cevaplanmayan istek Order'da açık kalır.

### 11.6 Kitchen → Order

Gönderim yalnız `kitchen-order` profiliyle çalışır (§12); profil kapalıyken olaylar Kitchen outbox'ında bekler ve teslim edilmiş işaretlenmez.

| Outbox olayı | Gövdede hazır olan |
|---|---|
| `KitchenPreparationStarted` | `preparationStatus: PREPARING`, `startedAt` |
| `KitchenOrderReady` | `preparationStatus: READY`, `startedAt`, `readyAt` |
| `KitchenCancellationRequested` | `requestId`, `orderId`, `reasonCode` (`OUT_OF_STOCK`, `CUSTOMER_REQUEST`, `KITCHEN_ERROR`, `OTHER`), stok nedeninde `productId`, `orderItemId`; **yalnız `OTHER`'da** `reasonText` (diğer kodlarda alan hiç yoktur) |

Her olayın `eventId` değeri saklanır; tekrar denemede aynı kalır. İptal talebi bütün siparişi kapsar. Order'a eşleme (`cancelAll: true`, `OUT_OF_STOCK` → `ITEM_UNAVAILABLE`, diğer üç kod aynı adla) §12.1'dedir.

**`OTHER` açıklaması.** Personel API'sinde (`POST /api/v1/kitchen/orders/{orderId}/cancellation-requests`) `OTHER` için `reasonText` zorunludur. Baştaki ve sondaki boşluklar atıldıktan sonra 1–300 karakter olmalıdır; uzunluk Order'daki gibi sayılır (bir emoji 2). Metin eksikse, boşsa, yalnız boşluksa (bölünmez boşluk dahil), 300'ü aşıyorsa ya da ASCII dışı kontrol karakteri veya eşsiz surrogate içeriyorsa yanıt `400 INVALID_REASON_TEXT` olur. ASCII kontrol karakteri ve 500'ü aşan metin genel doğrulamada `code` alanı olmayan `400` alır. İki durumda da kayıt oluşmaz. Diğer kodlarda metin isteğe bağlıdır (en çok 500) ve Kitchen'da kalır. (§11.5.1'deki "serbest metin gönderilmez" kuralı yalnız Order → Kitchen tam iptal mesajı içindir.)

> **Metni misafir okuyabilir.** Gönderilen `OTHER` açıklamasını Order'daki iptal ayrıntısında **siparişin sahibi olan misafir** ile aynı restoranın yetkili garsonu ve yöneticisi okuyabilir. Metin için ayrı bir otomatik silme süresi görülmemiştir. Açıklamaya kişisel bilgi veya mutfak içi not yazılmamalıdır. Personel ekranında bu uyarı henüz yoktur; bu çalışmada frontend değiştirilmedi.

Bu kuraldan önce açıklamasız kaydedilmiş bir `OTHER` talebinin olayında metin yoktur; gönderici onu göndermez (`FAILED`, `REASON_TEXT_MISSING`) ve sonradan metin üretilmez. Aynı `Idempotency-Key` ile açıklamasız tekrar artık `400` alır.

Sıra kuralı hazırdır:

- Bir siparişin `KitchenOrderReady` kaydı, aynı siparişin `KitchenPreparationStarted` kaydı Order hedefine **teslim edilmeden** gönderime alınmaz.
- Hazırlık olayı tekrar beklerken veya kalıcı olarak başarısızken `READY` bekler ve deneme hakkı harcamaz. Mutfaktaki `READY` durumu değişmez.
- Başka siparişler, başka restoranlar ve bildirim teslimi etkilenmez.

#### 11.6.1 Order'ın iptal talebi yanıtı

PR #47, Kitchen'ın **kendi** iptal talebinin sonucunu Kitchen'a sonradan olay olarak göndermez; sonuç yalnız HTTP yanıtında gelir. Gönderici bu yanıtı `OrderCancellationReceipt` ile okur ve kararı kaydeder (§12.4).

| Yanıt | Yerel sonuç |
|---|---|
| `outcome` (`APPLIED` veya `REJECTED`), eşleşen `orderId`, `cancellationId`, `scope: FULL`, `orderVersion`, `decidedAt`; rette `rejectionCode` | Karar mesajı oluşur; karar servisinin kuralları uygulanır (eski sürüm uygulanmaz; `READY` sipariş iptal edilmez, uzlaştırma kaydı oluşur) |
| Bu alanlardan biri eksik (72 saat sonrasındaki tekrar yanıtı dahil) | **Eksik:** karar oluşmaz, hiçbir kayıt değişmez, talep `REQUESTED` kalır |
| Başka sipariş, kısmi kapsam, bilinmeyen sonuç veya onayda `rejectionCode` | **Uyuşmazlık:** hiçbir şey uygulanmaz |

Yanıtın kendi olay kimliği olmadığı için karar, gönderilen Kitchen olayının `eventId` değeriyle tekilleştirilir; aynı yanıtın tekrarı ikinci kez uygulanmaz.

**Kalan risk:** Eksik yanıtta `outcome: APPLIED` ise Order siparişi iptal etmiştir, Kitchen ise siparişi aktif görmeye devam eder. Bu durum yalnız talebin `REQUESTED` kalmasından anlaşılır; uzlaştırmayı kimin nasıl yapacağı belirlenmemiştir. Order'ın `eventId` ile ilk karar bağını inbox saklama süresi boyunca koruma önerisi uygulanırsa geç tekrar da eksiksiz olabilir; bu öneri henüz uygulanmamıştır.

#### 11.6.2 Yanıtların eşlenmesi

Uygulanan eşleme §12.3–§12.6'dadır. `409 ORDER_ALREADY_CANCELLED` ve `409 CANCELLATION_ALREADY_PENDING` artık başarısızlık değil, deneme harcamayan beklemedir (§12.6).

### 11.7 Doğrulamanın sınırı

Davranış Kitchen'ın yerel testleriyle doğrulandı: test amaçlı imzalayıcı, test sırasında üretilen anahtarlar ve gerçek sunucuda geçici sertifikalı TLS. Order yanıtları testlerde PR #47'nin yanıt biçimine göre elle yazıldı. PR #47'nin imzalayıcı sınıfının ürettiği kimlik, önceki bir yerel denemede Kitchen doğrulayıcısından geçti. Gerçek Order ile geçici bir ortamda yapılan iki yönlü deneme §12.9'dadır; anahtar dağıtımı ve ortak ortam doğrulanmadı.

Yukarıdaki `OTHER` kuralı dışında personel uçları bu bölümün kapsamında değildir (§2–§5).

## 12. Kitchen → Order olay teslimatı (KITCHEN-INT-03)

- **Güncelleme:** 1 Aralık 2026. Kitchen–Order iptal yaşam döngüsü bu PR'da tamamlandı; ayrı bir bağlantı PR'ı yoktur.
- **Order tarafı:** `dev`'deki Order (`f0decbb`; PR #47, #79, #82 dahil). Servis kimliği ve Order'ın Kitchen'a gönderdiği iptal isteği PR #47'nin sözleşmesidir.
- **Durum:** Kitchen tarafı yazıldı, yerel testlerle ve gerçek Order ile geçici bir ortamda doğrulandı (§12.9). **Ortak ortamda etkinleştirilmedi.**
- **Order'dan beklenenler:** [kitchen-order-requests-01.md](integration/kitchen-order-requests-01.md)

| Akış | Kitchen'da | Doğrulama |
|---|---|---|
| Sipariş kabulü (`OrderAccepted`) | Uygulandı (§11) | Kitchen testleri; gerçek iki servis |
| `PREPARING` / `READY` gönderimi | Uygulandı; `READY`, `PREPARING` teslim edilmeden seçilmez | Kitchen testleri; gerçek iki servis |
| Kitchen'ın kendi iptal talebi | Uygulandı; Order'ın kararı yanıttan kaydedilir (§12.4); çakışmada deneme harcamadan bekler (§12.6) | Kitchen testleri; gerçek iki servis |
| Order'ın onay isteği → mutfak cevabı → Order'ın sonucu | Uygulandı; cevap ve sonuç ayrı saklanır (§12.5) | Kitchen testleri; gerçek iki servis |
| Order'ın kesin tam iptali (`OrderCancelled`) | `WAITING`/`PREPARING` sipariş iptal edilir ve açık kayıtlar kapanır; `READY` için uygulanmaz (D-02) | Kitchen testleri; gerçek iki servis |
| Order'ın reddi (`OrderCancellationRejected`) | İlgili isteğe sonuç ve Order'ın kodu yazılır | Kitchen testleri; gerçek iki servis (ödeme durumu elle ayarlandı) |
| İptal ve "Hazır" yarışı | Gönderim etkinken karara bağlanmamış tam iptal `READY`'yi engeller; profil kapalıyken engellemez (§12.7) | Kitchen testleri (eşzamanlı denemeler dahil); gerçek iki servis |
| Kısmi iptal (`OrderItemsCancelled`) | **Uygulanmaz:** `422` (D-02 açık) | Gerçek iki servisle etkisi gözlendi (§11.5) |
| İki yönlü imza ve HTTPS | Uygulandı | Gerçek iki servis; sertifika ve host adı doğrulaması açık |
| Personel uçları (#61) | Gerçek cookie/JWT/rol/CSRF zinciri; okuma teyitsiz, cevap Auth teyitli (§2, §12.5) | Kitchen testleri; gerçek iki servis |

Kaynak, Kitchen outbox'ındaki `ORDER` hedefli teslimatlardır; yalnız `kitchen-order` profiliyle gönderilir. `NOTIFICATION` teslimatlarına dokunulmaz.

### 12.1 Olay → uç → gövde

| Kitchen işlemi | Outbox olayı | Order ucu (`/api/v1/internal/order-events`) | Gönderilen alanlar |
|---|---|---|---|
| Hazırlığı başlat | `KitchenPreparationStarted` | `POST /kitchen` | `eventId`, `restaurantId`, `orderId`, `kitchenStatus: "PREPARING"`, `occurredAt` |
| Hazır işaretle | `KitchenOrderReady` | `POST /kitchen` | aynı alanlar, `kitchenStatus: "READY"` |
| Kitchen iptal talebi | `KitchenCancellationRequested` | `POST /kitchen-cancellation-request` | `eventId`, `restaurantId`, `orderId`, `cancelAll: true`, `reasonCodes` (tek kod); yalnız `OTHER`'da `reasonText` |
| Order isteğine cevap | `KitchenCancellationDecided` | `POST /kitchen-cancellation` | `eventId`, `restaurantId`, `orderId`, `cancellationId`, `decision`; rette `rejectionCode: "KITCHEN_DECLINED"` |

Neden kodları: `OUT_OF_STOCK` → `ITEM_UNAVAILABLE`; `CUSTOMER_REQUEST`, `KITCHEN_ERROR`, `OTHER` aynen. Açıklaması olmayan eski bir `OTHER` kaydı gönderilmez (`FAILED`, `REASON_TEXT_MISSING`). Ret kodu Order sözleşmesindeki örnektir; Kitchen'da ret nedeni kataloğu yoktur, ret notu gönderilmez. Order bilinmeyen alanı reddettiği için başka alan eklenmez; personel bilgisi, iç not ve fiyat gönderilmez. Başlıklar: `Authorization: Service <token>`, `Content-Type`, `Accept` ve varsa `X-Correlation-Id`.

### 12.2 İmza, taşıma ve restoran sınırı

- Her denemede yeni RS256 token (`OrderRequestSigner`): `iss=restofy-kitchen`, `sub=kitchen-service`, `aud=restofy-order`, `scope=order:kitchen-events`, `token_type=service`, UUID `jti`, `iat = nbf`, `exp = iat + 30 sn`, `restaurant_id`, `method=POST`, `target`, `body_sha256`. Token başka restoran, yol veya gövde için kullanılamaz.
- Anahtar yalnız Kitchen'da: `KITCHEN_ORDER_SIGNING_KEY_ID`, `KITCHEN_ORDER_SIGNING_PRIVATE_KEY` (Base64 PKCS#8 RSA, en az 2048 bit). Eksik veya geçersizse profil açılmaz; hata mesajı değeri yazmaz. Order'a yalnız açık anahtar ve `kid` verilir. Anahtar, token, istek ve yanıt gövdesi loglanmaz; saklanan hata kodu yalnız HTTP durumu ve Order'ın büyük harfli hata kodudur.
- `ORDER_SERVICE_URL` yalnız yolsuz HTTPS adresi olabilir (düz HTTP yalnız loopback). Sertifika ve hostname doğrulaması kapatılmaz; yönlendirme izlenmez; yanıtın en çok 16 KiB'ı okunur. Order'ın doğrulayıcısı da Kitchen isteklerini yalnız HTTPS ile kabul eder.
- Giden isteklerde `restaurantId` kayıtlı outbox olayından gelir ve imzaya bağlıdır. CSRF, çerez ve `Origin` bu servis çağrısında yoktur.

### 12.3 Teslim onayı

- Teslimat yalnız `200` ve sözleşmeye uyan gövdeyle `DELIVERED` olur: `orderId` aynı, `outcome` ucun değeri (`/kitchen`: `APPLIED`, `IGNORED_STALE`, `IGNORED_ORDER_CLOSED`; `/kitchen-cancellation`: `APPLIED`, `IGNORED_STALE` ve aynı `cancellationId`).
- `/kitchen-cancellation` yanıtında ayrıca `cancellationStatus` `APPLIED` veya `REJECTED` olmalıdır; başka değer onay sayılmaz. Bu değer Order'ın nihai sonucu olarak kaydedilmeden teslimat `DELIVERED` olmaz; kayıttakiyle çelişirse `FAILED` (`DECISION_CONFLICT`).
- Kesin retler (`400`, `415`, `422 VALIDATION_ERROR` / `UNKNOWN_ORDER_ITEM` / `CANCEL_QUANTITY_EXCEEDED`, `409 IDEMPOTENCY_CONFLICT`) hemen `FAILED`; `409 INVALID_STATUS_TRANSITION`, diğer `409`, `401`, `403`, `404`, `408`, `429`, `5xx`, `3xx`, zaman aşımı, bağlantı hatası ve sözleşmeye uymayan `200` yeniden denenir. Mutfağın kendi talebine özel iki yanıt bekleme sayılır (§12.6). Okunamayan kayıtlı olay gönderilmez; bir kez `FAILED` (`UNREADABLE_EVENT`) olur.
- **Teslim, uygulama değildir.** `/kitchen` için `IGNORED_ORDER_CLOSED` teslimi tamamlar, ama durum Order'da uygulanmamıştır; Kitchen bunu uyarı olarak loglar.
- Teslim durumu yalnız `outbox_deliveries` satırını değiştirir; Kitchen'da bir siparişi `CANCELLED` yapan tek yol Order'ın kararıdır (§12.4, §11.5).

### 12.4 Kitchen talebinin kararı (ACK ile karar ayrı)

Order, Kitchen'ın kendi talebini aldığı anda karara bağlar (`APPLIED` = iptal edildi, `REJECTED` = edilmedi). Karar yalnız bu yanıttadır.

1. Yanıt, `OrderCancellationReceipt` ile **gönderilen talebe göre** okunur: restoran, sipariş ve talep kimliği yanıttan alınmaz.
2. Tam karar `OrderDecisionService` ile kaydedilir: inbox, sürüm ve zaman kuralları geçerlidir. `APPLIED` → Kitchen siparişi `CANCELLED`, talep `APPROVED`; `REJECTED` → talep `REJECTED`, sipariş aynı.
3. Teslimat ancak karar kaydedilip **Kitchen kayıtları o kararla uyuştuğunda** `DELIVERED` olur. Kayıt sırasında hata → yeniden deneme; Order aynı `eventId` için ilk kararı tekrar döner ve inbox kararı bir kez uygular. Alınan ama uygulanamayan karar `FAILED` kalır: `DECISION_STALE`, `DECISION_NEEDS_RECONCILIATION`, ya da talep başka türlü karara bağlanmışsa `DECISION_CONFLICT`.
4. İlk kararın değerleri olmayan geç yanıt (`DECISION_INCOMPLETE`) ya da başka talebe ait yanıt (`DECISION_MISMATCH`) hiçbir şey uygulamadan `FAILED` olur ve uzlaştırma ister.
5. Order'ın karar saati Kitchen'ın sipariş kabul saatinden en çok 5 dakika geride, şimdiden en çok 5 dakika ileride olabilir.

Yanıt yapılandırılmış Order adresine TLS ile kurulan bağlantıdan gelir; gönderici Order kabul edilir.

Order'ın kendi isteği mutfak cevabı beklerken Kitchen yeni bir Kitchen talebi açmaz (`409 ORDER_CANCELLATION_AWAITING_ANSWER`): Order bu talebi `CANCELLATION_ALREADY_PENDING` ile reddederdi. Order isteği, Kitchen talebi açıldıktan **sonra** gelirse bkz. §12.6.

### 12.5 Mutfak cevabı (personel) ve Order'ın sonucu

- **İsteğin kaydı:** §11'deki alıcı `OrderCancellationRequested` (`kitchenConfirmationRequired=true`) olayını `OrderCancellationConfirmationService.register` ile kaydeder (`V90`). Önce sipariş satırı kilitlenir; biçim, sipariş ve kalemlerin bu siparişe ait olması denetlenir; aynı olayın tekrarı yeni kayıt açmaz, aynı kimlikle farklı içerik çakışmadır; iptal edilmiş sipariş kaydedilmez; siparişte aynı anda tek bekleyen istek olur.
- `GET /api/v1/kitchen/orders/{orderId}/order-cancellations`: KITCHEN ve ADMIN; teyitsiz okumalardandır (§2). Her istekte kapsam (`FULL`/`PARTIAL`), istenen kalem ve adetler, mutfağın cevabı (`status`) ve **ayrı olarak** Order'ın sonucu (`orderOutcome`: `APPLIED`, `REJECTED`, `SUPERSEDED` veya `null`), varsa `orderDecidedAt` ve `orderRejectionCode` bulunur. `status=APPROVED`, `orderOutcome=REJECTED` geçerli bir sonuçtur: mutfak onayladı, Order iptal etmedi. Zaman ve kod yalnız Order olayından gelir; boş olabilir.
- `POST .../order-cancellations/{cancellationId}/answer`: yalnız KITCHEN, Auth teyidi ve CSRF (§2), `Idempotency-Key` zorunlu, gövde `{"decision":"APPROVED"|"REJECTED"}`. İlk cevap `202`, aynı cevabın tekrarı `200`. Restoran ve kullanıcı doğrulanmış kimlikten alınır; başka restoranın isteği `404` döner.
- Retler: aynı anahtar başka cevap için `409 COMMAND_ID_CONFLICT`; cevaplanmış istek `409 CANCELLATION_ALREADY_ANSWERED`; Order'ın karara bağladığı istek `409 ORDER_CANCELLATION_CLOSED`; `READY` veya `CANCELLED` siparişe `APPROVED` `409 ORDER_STATE_CONFLICT`. `REJECTED` her sipariş durumunda verilebilir.
- Cevap ve `KitchenCancellationDecided` olayı aynı transaction'da yazılır; mutfak siparişi değişmez. Siparişi yalnız Order'ın `OrderCancelled` olayı iptal eder.
- Cevap ve sonuç birer kez yazılır; satır silinmez (veritabanı tetikleyicileri). Kısmi (`PARTIAL`) bir isteğe verilen cevap da yalnız bir cevaptır; kısmi iptalin mutfak ekranına yansıması D-02'ye bağlıdır.

### 12.6 Sıra, bekleme, idempotency ve yeniden deneme

- Teslim **en az bir kez**dir; "tam bir kez" garantisi yoktur. Yeniden denemede ve elle yeniden sıraya almada `eventId` ve gövde baytları değişmez; token her denemede yenilenir.
- **Bekleyen teslim deneme harcamaz:**
  - `READY`, aynı siparişin `PREPARING` teslimi `DELIVERED` olmadan seçilmez (`PREPARING` `FAILED` olsa da; §11.6'daki sıra kuralı).
  - Mutfağın kendi talebi, o siparişte Order'ın sonucu bilinmeyen bir isteği varken seçilmez.
  - Order, Kitchen'a henüz ulaşmamış bir isteği yüzünden `409 CANCELLATION_ALREADY_PENDING` dönerse, ya da iptal olayı henüz gelmeden `409 ORDER_ALREADY_CANCELLED` dönerse, teslim `PENDING` kalır, deneme sayılmaz ve 15 saniye sonra yeniden sorulur. İkincisinde iptal olayı talebi kapattıktan sonra aynı yanıt teslimi `DELIVERED` yapar.
  - Bekleme süresizdir. Takılan bir teslim `last_error_code` ile görünür; neden genellikle Order'ın aynı siparişteki `FAILED` bir `KITCHEN` teslimidir.
- Diğer geçici hatalarda gecikmeler 5, 10, 20, 40, 80, 160, 320 sn; 8. denemeden sonra `FAILED` (`MAX_ATTEMPTS_EXCEEDED`). Bekleme sürelerinin toplamı 10 dk 35 sn'dir (istek süreleri ve zamanlayıcı aralığı hariç). Kayıt ve olay silinmez.
- Her deneme satır kilidiyle 60 sn sahiplenilir; HTTP çağrısı sırasında transaction ve kilit açık değildir. Birden çok örnek aynı anda çalışabilir; duran göndericinin işi süre dolunca yeniden alınır. İstemci kendi başına yeniden denemez; Kitchen komutları Order'ı beklemez.
- Bir siparişin teslim hatası başka siparişleri durdurmaz.
- Başarısızları görmek (Kitchen veritabanında, salt okunur):

  ```sql
  SELECT d.id, d.restaurant_id, e.event_type, e.aggregate_id, e.id AS event_id,
         d.attempt_count, d.last_error_code, d.last_attempt_at
  FROM outbox_deliveries d JOIN outbox_events e ON e.id = d.event_id
  WHERE d.destination = 'ORDER' AND d.status = 'FAILED'
  ORDER BY e.restaurant_id, e.occurred_at;
  ```

- **Yeniden sıraya alma:** neden giderildikten sonra Kitchen veritabanında yetkili operatör tek bir `FAILED` teslimatı [`requeue-order-delivery.sql`](../../backend/services/kitchen-service/ops/requeue-order-delivery.sql) ile aynı olay ve gövdeyle `PENDING`'e döndürür; yalnız verilen restorana ait, `ORDER` hedefli ve `FAILED` teslimat değişir. Önceki deneme sayısını, hata kodunu ve işlemi yapanı döner; satır dönmezse yeniden sıraya alınacak teslimat yoktur. Aynı siparişte önce `PREPARING`, sonra `READY`. Talebi sonradan kapanmış bir `FAILED` teslim de yeniden sıraya alınınca `DELIVERED` olur.

  ```text
  psql -X -v ON_ERROR_STOP=1 -d <KITCHEN_DATABASE> -v restaurant_id=<RESTAURANT_UUID> -v event_id=<EVENT_UUID> -f backend/services/kitchen-service/ops/requeue-order-delivery.sql
  ```

### 12.7 "Hazır" koruması

`mark-ready`, siparişin tamamı için bir iptal Kitchen ile Order arasında açıkken `409 ORDER_CANCELLATION_UNDECIDED` döner (`retryable: true`):
- mutfağın karara bağlanmamış kendi talebi (`REQUESTED`), ya da
- mutfağın onayladığı `FULL` Order isteği; Order sonucu boş veya `APPLIED`.

Sebebi: Order bu iptali uygulayabilir; mutfak o arada `READY` olursa iki servis farklı sonuca varır. Koruma, sipariş satırı kilidi altında okunur; onay, talep ve `mark-ready` birbirini geçemez.

- **Koruma kalkar:** ilgili teslim, Order'ın hiç kabul etmediği biçimde `FAILED` olduysa (`HTTP_4xx` kesin ret, `409 IDEMPOTENCY_CONFLICT` hariç; `UNREADABLE_EVENT`; `REASON_TEXT_MISSING`; `UNMAPPED_REASON`). Talep veya istek kayıtta açık kalır; neden giderilince teslim yeniden sıraya alınır.
- **Koruma sürer:** sonuç bilinmiyorsa (`MAX_ATTEMPTS_EXCEEDED`, `IDEMPOTENCY_CONFLICT`, `DECISION_*`). Order 10 dakikadan uzun kapalı kalırsa operatör teslimi yeniden sıraya almadan sipariş `READY` yapılamaz.
- **Koruma yalnız gönderim etkinken (`kitchen-order` profili) uygulanır.** Profil kapalıyken talep ve cevap Order'a gitmez, karar da hiç gelmez; koruma o durumda siparişi süresiz kilitlerdi. Bu yüzden profil kapalıyken `mark-ready` eskisi gibi çalışır; talep ve cevap kuyrukta (`PENDING`, deneme 0) değişmeden bekler.
- **Profil sonradan açılırsa:** kuyruktaki mutfak talebi ya da onay cevabı, sipariş Kitchen'da `READY` olduktan sonra Order'a ulaşabilir. Talep, `READY` olayından önce kuyruğa girdiği için ondan önce gider; Order siparişi henüz `PREPARING` bildiği için iptali uygulayabilir. Kitchen `READY` siparişi iptal etmez: kendi talebinde karar `NEEDS_RECONCILIATION` olarak kaydedilir ve teslim `FAILED` (`DECISION_NEEDS_RECONCILIATION`) olur; onay cevabında Order'ın sonraki `OrderCancelled` olayı Kitchen'dan `409 NEEDS_RECONCILIATION` alır. Sonuçta Order `CANCELLED`, mutfak `READY` kalır ve elle uzlaştırma gerekir (D-02). Bunu önlemek için profil açılmadan önce aşağıdaki sorgu boş olmalıdır; boş değilse bu kayıtların nasıl ele alınacağı ekip kararıdır:

  ```sql
  SELECT e.restaurant_id, e.payload->>'orderId' AS order_id, e.event_type, e.id AS event_id
  FROM outbox_deliveries d
  JOIN outbox_events e ON e.id = d.event_id
  JOIN kitchen_orders o ON o.restaurant_id = e.restaurant_id AND o.order_id = (e.payload->>'orderId')::uuid
  WHERE d.destination = 'ORDER' AND d.status = 'PENDING' AND o.status = 'READY'
    AND e.event_type IN ('KitchenCancellationRequested', 'KitchenCancellationDecided')
  ORDER BY e.restaurant_id, e.occurred_at;
  ```
- Kısmi (`PARTIAL`) onay ve cevaplanmamış Order isteği `READY`'yi engellemez.

### 12.8 Yapılandırma

| Ayar | Yön | Not |
|---|---|---|
| `KITCHEN_ORDER_CALLER_PUBLIC_KEYS`, `ORDER_KITCHEN_SERVICE_RESTAURANTS` | Order → Kitchen | §11.2.1 |
| `kitchen-order` Spring profili | Kitchen → Order | Gönderici, imzalayıcı ve zamanlayıcı yalnız bu profille oluşur |
| `KITCHEN_ORDER_SIGNING_KEY_ID`, `KITCHEN_ORDER_SIGNING_PRIVATE_KEY` | Kitchen → Order | `.env.example`'da boş; `docker-compose` geçirmez, çünkü oradaki Order adresi HTTP'dir ve bu profil orada çalışamaz |
| `ORDER_SERVICE_URL` | Kitchen → Order | HTTPS; yerel değer `http://order-service:8080` bu profille reddedilir |
| `REST_CLIENT_CONNECT_TIMEOUT_MS`, `REST_CLIENT_READ_TIMEOUT_MS` | Kitchen → Order | Varsayılan 3000 / 5000; pozitif, toplamı 60 sn'den kısa |
| `restofy.kitchen.order-delivery.interval` | Kitchen → Order | Düz uygulama ayarı; varsayılan `PT2S`, turda en çok 20 teslimat |

Yeni bağımlılık yok. **Migration `V90`** (Kitchen aralığının son numarası): `order_cancellation_confirmations`; Order'ın sonucunu tutan sütunlar dahil. Bundan sonraki Kitchen şema değişikliği için ekipten yeni aralık istenmelidir.

### 12.9 Doğrulama

| Kontrol | Sonuç |
|---|---|
| Kitchen testleri | Gerçek PostgreSQL (Testcontainers): imzalı alıcı, HTTP gönderici, karar kaydı, sıra, bekleme, yeniden başlatma, yeniden sıraya alma, #61 kimlik ve CSRF zinciri. Yaşam döngüsü matrisi: `OrderCancellationMatrixTests`, `OrderCancellationLifecycleTests`; alım: `OrderCancellationEventApiTests`; gönderim: `HttpOrderEventSinkTests`, `OrderHttpDeliveryIntegrationTests`. Order burada bir test karşılığıdır |
| Gerçek iki servis (1 Aralık 2026, geçici, commit edilmedi) | `dev`'deki Order (`f0decbb`) ve bu PR'ın Kitchen'ı iki ayrı uygulama olarak, ayrı PostgreSQL veritabanları ve gerçek `order-kitchen` / `kitchen-order` profilleriyle; iki yönde gerçek HTTPS (sertifika ve host adı doğrulaması açık) ve gerçek RS256 imzaları; Kitchen personel çağrıları #61'in gerçek cookie/JWT/rol/CSRF zincirinden. **17/17 senaryo geçti** |

Gerçek iki servisle geçen senaryolar:
- Sipariş kabulü (masa numarası dahil), `PREPARING` → `READY`.
- Mutfağın kendi talebi (`WAITING` ve `PREPARING`, `OTHER` açıklamasıyla) ve karar beklerken "Hazır" engeli (`409`).
- Order isteği: ret ve ardından `READY`; onay ve iptalin mutfağa yansıması; `READY` siparişte onayın reddi (`409 ORDER_STATE_CONFLICT`); Order isteği beklerken yeni mutfak talebi `409 ORDER_CANCELLATION_AWAITING_ANSWER`.
- Mutfak onayından sonra Order'ın kendi reddi (`ORDER_ALREADY_PAID`).
- Kuyruktaki mutfak talebi varken anında iptal (talep `REJECTED:ORDER_ALREADY_CANCELLED`); kesişen iki talep (mutfak talebi Order isteği sonuçlanana kadar deneme harcamadan bekledi); Order isteği Kitchen'a henüz ulaşmamışken `409 CANCELLATION_ALREADY_PENDING` (deneme sayısı 0/0, Kitchen yeniden başlatıldı).
- İki yönde onayın kaybolması ve yeniden teslim (ikinci uygulama olmadı); Order kapalıyken hazırlık ve iki servisin yeniden başlatılması (`READY`, `PREPARING`'den sonra gitti).
- İmzasız ve sahte imzalı istekler iki yönde `401`; personel cookie'si olmadan `401`.
- #61 zinciri: `GET .../order-cancellations` KITCHEN ve ADMIN için `200` ve Auth'a sormadı; WAITER `403`; cevapta ADMIN `403`, CSRF kanıtı olmadan `403`, `Idempotency-Key` olmadan `400`, Auth reddinde `401` ve hiçbir şey yazılmadı; geçerli cevap Auth'a tam bir kez sordu.
- Loglarda parola, özel anahtar, servis veya personel token'ı ve CSRF değeri bulunmadı.

Gözlemler (karar bekleyen, Kitchen hatası değil):
- **Order tarafı:** Kitchen yaklaşık 78 sn kapalıyken Order `OrderPlaced` teslimini 5 denemeden sonra `FAILED` yaptı; Kitchen açılınca sipariş operatör yeniden sıraya almadan gelmedi, Order'ın betiğiyle geldi.
- **D-02 kısmi iptal:** `OrderItemsCancelled` `422` → Order'da `FAILED`; aynı siparişin sonraki tam iptali gönderilmedi (`PENDING`). Order `CANCELLED`, mutfak `WAITING`.
- **D-02 gecikmiş kesin iptal:** mutfak `READY` iken gelen `OrderCancelled` `409` → Order'da `FAILED`. Order `CANCELLED`, mutfak `READY`.

**Bu denemede test karşılığı olanlar:**
- Order'ın Menu ve Auth bağlantıları: projenin kendi bellek içi adaptörleri.
- QR: her misafir token'ını A1 masasında ayrı bir misafire eşleyen geçici bir karşılık.
- Kitchen personeli için Auth'un `/session` yanıtı: yerel bir HTTPS sunucusu; personel token'ları test anahtarıyla imzalandı.
- Ödeme durumu: Payment entegre olmadığı için SQL ile ayarlandı.

**Doğrulanmadı:** gerçek Auth, QR, Menu ve Payment ile birlikte çalışma; ortak ortam, anahtar dağıtımı ve `kid` değişimi; iki sunucu arasındaki saat farkı.

### 12.10 Açmadan önce

1. Anahtar değişimi: Kitchen'ın açık anahtarı ve `kid` → Order `ORDER_KITCHEN_SERVICE_PUBLIC_KEYS`; Order'ın açık anahtarı ve `kid` → Kitchen `KITCHEN_ORDER_CALLER_PUBLIC_KEYS`; iki tarafta `ORDER_KITCHEN_SERVICE_RESTAURANTS`. Özel anahtarlar paylaşılmaz.
2. İki servis için HTTPS adresi ve sertifika güveni; Kitchen'ın kendi TLS dinleyicisi (§11.2.2); saat eşitlemesi (iki yönde de ileri tarihli `iat` reddedilir).
3. Order'da birikmiş `KITCHEN` teslimleri: Order bunları profil kapalıyken de yazar; açılınca eski siparişler Kitchen'a gelir. Açmadan önce nasıl ayıklanacağı Order ile kararlaştırılmalı.
4. Kısa kesintide kaybolan teslimler: Order'ın Kitchen'a deneme süresi (gerçek denemede yaklaşık 75 sn, §12.9) Order ile ele alınmalı.
5. D-02: kısmi iptal ve gecikmiş kesin iptal kararı (§11.5).
6. Profil ilk açıldığında Kitchen'da birikmiş `PENDING` olaylar da gönderilmeye başlar; önce incelenmeli. Özellikle `READY` olmuş siparişlere ait bekleyen iptal talepleri ve onay cevapları (§12.7'deki sorgu).
