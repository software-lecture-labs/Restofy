# Order entegrasyon rehberi ve E2E doğrulama

Bu rehber QR, Menu, Order, Kitchen ve Waiter akışını Auth personel oturumuyla çalıştırmak için gereken sözleşmeleri ve kabul adımlarını toplar. Ayrıntılı Order sözleşmesi ve hata kodları [INTEGRATION_CONTRACTS.md](INTEGRATION_CONTRACTS.md) dosyasındadır. Örnek kimlik ve zamanlar sentetiktir. Testte bunların yerine ortamın ürettiği değerleri kullanın.

## 1. Sürümler ve çalışma ortamı

İncelenen kod tabanı, `origin/dev` `d806580b` ile birleştirilmiş `chore/order-integration-e2e` dalıdır. Order’ın QR ve Auth bağlantıları, Kitchen teslimi (#47), Menu istemcisi (#79), hız sınırları (#82), Menu’nün katalog alıcısı (#49), Menu’nün QR guest doğrulaması (#55) ve Waiter’ın Order istemcisi (#40) bu tabanda bulunuyor. QR’ın sipariş anındaki `tableNumber` alanı da birleşmiş durumda. Kitchen’ın imzalı dönüşü (#80) henüz birleşmedi. Bölüm 5’teki sonuçların hangi tabanda üretildiği her maddede belirtilmiştir. [Order #47](https://github.com/software-lecture-labs/Restofy/pull/47) · [QR #78](https://github.com/software-lecture-labs/Restofy/pull/78) · [Order #79](https://github.com/software-lecture-labs/Restofy/pull/79) · [Order #82](https://github.com/software-lecture-labs/Restofy/pull/82)

- **Menu.** Order’ın gerçek katalog istemcisi ve Menu’nün `products:lookup` alıcısı (#49) tabanda. Alıcı, `MENU_ORDER_CALLER_PUBLIC_KEYS` ve `MENU_ORDER_CALLER_RESTAURANTS` ile verilen Order açık anahtarına ve restoran listesine bağlıdır. Boş bırakılırsa herkes 401 alır. Menu → QR guest doğrulaması (#55) da tabanda: `QrGuestSessionVerifier` ve `GuestSessionRestaurantScopeResolver` herkese açık menünün restoran kapsamını QR’ın doğruladığı misafir oturumundan çözer. Bağlantı yalnız Menu’de `MENU_QR_CALLER_PRIVATE_KEY` tanımlıysa açılır: `QR_SERVICE_URL` HTTPS olmalı, `MENU_QR_CALLER_KEY_ID` ve özel anahtar Menu’de, eşleşen açık anahtar QR’da `QR_MENU_CALLER_PUBLIC_KEYS` içinde olmalıdır. Anahtar tanımlı değilse herkese açık menü fail-closed kalır ve her istek `404` alır. [Menu #49](https://github.com/software-lecture-labs/Restofy/pull/49) · [Menu → QR #65](https://github.com/software-lecture-labs/Restofy/pull/65) · [Menu #55](https://github.com/software-lecture-labs/Restofy/pull/55)
- **Kitchen.** #77’nin sipariş kabul alıcısı tabanda. Hazırlık bildirimlerinin imzalı dönüşü için #80 sürümü gerekiyor. Karşılıklı iptal akışının tamamı için alıcının `chore/kitchen-int-03-wiring` dalındaki bağlantıları da gerekiyor. [Kitchen #77](https://github.com/software-lecture-labs/Restofy/pull/77) · [Kitchen #80](https://github.com/software-lecture-labs/Restofy/pull/80)
- **Waiter.** Order’ın delege arama ve teslim uçları ve Waiter’ın Order istemcisi (#40) tabanda. Waiter imzalı servis kimliğini `WAITER_ORDER_CALLER_KEY_ID` ve `WAITER_ORDER_CALLER_PRIVATE_KEY` ile üretir. Order’da karşılığı `ORDER_WAITER_SERVICE_PUBLIC_KEYS` ve `ORDER_WAITER_SERVICE_RESTAURANTS`. Gerçek Waiter → Order çağrısı bu belgedeki E2E koşusunda çalıştırılmadı ve **doğrulanmadı**. [Waiter #40](https://github.com/software-lecture-labs/Restofy/pull/40)
- **Auth.** Gerçek `/session` doğrulaması için Auth erişim anahtarı, aynı restoranın test personeli ve geçerli oturum gerekir. Mutfak hazırlığı ve garson teslimi için gerçek rol başına ayrı oturum kullanın. [Order–Auth #33](https://github.com/software-lecture-labs/Restofy/pull/33)

İzole Docker ortamında servisleri kendi veritabanlarıyla çalıştırın. Bir servis için test edilen commit’i ve imajı kayıt altına alın. Açık PR imajları kullanılabilir. Bir dalın başka bir dalın geçmişine alınması gerekmez.

- Order servisinde `order-qr,order-menu,order-kitchen,order-auth` profillerini birlikte seçin. Gerçek akışta `dev`, `test` ve `local` yerine gerçek adaptörlerin profillerini kullanın. Her servisin profil ve anahtar ayarını kendi Compose override’ına verin. Varsayılan Compose iç adresleri düz HTTP. Order’ın HTTPS isteyen istemcilerine güvenilen ve adları sertifikayla eşleşen HTTPS adresleri verin. Gerçek anahtarlar ve çerezler komut çıktısına veya PR’a yazılmaz.
- Tek bir test restoranında QR masası, satılabilir KDV dahil TRY ürünü, mutfak personeli ve garson hazırlayın. İkinci restoranın kaynaklarıyla izolasyon kontrollerini yapın. Kurulumda ilgili servisin normal test verisi veya yönetim API’sini kullanın.
- Açık anahtar ve izinli restoran ayarları için [QR sözleşmesi](QR-REQUESTS-01.md), [Menu rehberi](menu-entegrasyon-rehberi.md), [Kitchen rehberi](kitchen-entegrasyon-rehberi.md) ve [Waiter rehberi](entegrasyon-rehberi.md) esas alınır. Her yönün özel anahtarı yalnız imzalayan serviste kalır.

## 2. API yolları, DTO’lar ve örnekler

### QR ve guest oturumu

- Müşteri QR açılışında `POST /api/v1/qr/table-sessions/open` çağrısı yapılır. Örnek gövde `{"qrToken":"<test masasının QR tokenı>"}`. QR `201` ile `GuestSessionOpenedResponse` döndürür ve `restofy_guest` HttpOnly çerezini verir. Guest CSRF için `GET /api/v1/qr/guest-sessions/csrf`, aktivite için `POST /api/v1/qr/guest-sessions/activity` kullanılır.
- Order → QR, `POST /api/v1/internal/qr/guest-sessions/validate`. `GuestToken` isteği ve `GuestResponse` yanıtı aşağıdadır. Order, restoran kapsamını, `ACTIVE` durumunu ve `checkedAt` tazeliğini doğrular. `tableNumber` sipariş ve Kitchen teslimi için anlık görüntüye alınır.

~~~json
{"guestToken":"<QR tarafından üretilen gerçek test oturumu tokenı>"}
~~~

~~~json
{
  "restaurantId":"10000000-0000-4000-8000-000000000001",
  "tableId":"10000000-0000-4000-8000-000000000002",
  "tableSessionId":"10000000-0000-4000-8000-000000000003",
  "guestSessionId":"10000000-0000-4000-8000-000000000004",
  "state":"ACTIVE",
  "checkedAt":"2026-12-01T10:00:00Z",
  "tableNumber":"T-12"
}
~~~

- Order → QR, `GET /api/v1/internal/qr/table-sessions/{tableSessionId}/guests/{guestSessionId}/state` → `StateResponse` (`state`, `checkedAt`). `POST /api/v1/internal/qr/events/cart-activity` kalıcı `CartActivityRecorded` olayını taşır.
- QR → Order, `GET /api/v1/internal/table-sessions/{id}/order-state?restaurantId=…` → `knowledge`, `revision`, `verifiedAt`, `validUntil` ve korunan guest/iptal kapsamı. Kapanış hazırlığı ve teyit/abort DTO’ları ile tam JSON örnekleri [ADR-QR-001 sözleşme bölümünde](INTEGRATION_CONTRACTS.md#5-adr-qr-001--masa-oturumu-yaşam-döngüsü-order-tarafı).

### Menu ve checkout

- Herkese açık menü yolu `GET /api/v1/menu/public/restaurants/{restaurantRef}/products`. Menu bu yolda misafir çerezini QR’a doğrulatır: Menu → QR, `POST /api/v1/internal/qr/menu/guest-sessions/validate`. İstek `{"guestToken":"<test oturumu tokenı>"}`, yanıt `MenuGuestContext` (`restaurantId`, `state`). QR, Menu kimliğinin izinli restoranını kendi ayarından alır. Menu’nün QR anahtarı tanımlı değilse yol fail-closed olup `404` döner. Order fiyat ve seçenekleri Menu’nün herkese açık yolundan bağımsız olarak kendi yetkili katalog sorgusuyla alır.
- Order → Menu, `POST /api/v1/internal/menu/catalog/products:lookup`. `Lookup` isteği en çok 50 benzersiz ürün kimliği taşır. `CatalogReply.products[]`, `ProductSnapshot` modeline eşlenir.

~~~json
{
  "restaurantId":"10000000-0000-4000-8000-000000000001",
  "productIds":["10000000-0000-4000-8000-000000000005"]
}
~~~

~~~json
{
  "products":[{
    "productId":"10000000-0000-4000-8000-000000000005",
    "name":"Test ürünü",
    "published":true,
    "available":true,
    "currency":"TRY",
    "basePriceGrossMinor":1300,
    "taxRateBps":1000,
    "options":[]
  }]
}
~~~

- `POST /api/v1/carts/current/items` için örnek gövde `{"productId":"10000000-0000-4000-8000-000000000005","quantity":1}`. `GET /api/v1/carts/current` yanıtından `version` ve `totals.grossMinor` alınır. `POST /api/v1/orders` için örnek `CheckoutRequest` gövdesi `{"expectedCartVersion":1,"expectedTotalMinor":1300}`. Gerçek sürüm ve tutarı okunan sepetten alın. Benzersiz `Idempotency-Key` ile başarılı checkout `201` ve `orderId` döndürür.
- Fiyatı kesin olmayan ürünler için `priceIssue` ve nullable fiyat alanları, tam sayı doğrulaması ve `UNSUPPORTED_CURRENCY` davranışı [Menu rehberinde](menu-entegrasyon-rehberi.md) açıklanır.

### Kitchen olayları

- Order → Kitchen, `POST /api/v1/internal/kitchen/order-events`. Order `OrderPlaced` kaydını `OrderAccepted` mesajına dönüştürür. Zarf `eventId`, `eventType`, `schemaVersion`, `occurredAt`, `correlationId`, `restaurantId`, `orderId`, `aggregateVersion`, `orderNumber`, `tableId`, `tableSessionId`, `tableNumber` ve `items` taşır. Kalem alanlarını ve iptal olaylarını [Kitchen sözleşmesi](kitchen-entegrasyon-rehberi.md) listeler. Kalıcı kabul yanıtı boş gövdeli `204`.
- Kitchen → Order, `POST /api/v1/internal/order-events/kitchen`, DTO `KitchenOrderEventRequest`. Hazırlık başlangıcında `PREPARING`, ardından `READY` gönderilir. Aşağıdaki istek geçerli olduğunda `200` döner. Tekrar teslimde yanıtın `duplicate` alanı `true` olur.

~~~json
{
  "eventId":"10000000-0000-4000-8000-000000000006",
  "restaurantId":"10000000-0000-4000-8000-000000000001",
  "orderId":"10000000-0000-4000-8000-000000000007",
  "kitchenStatus":"PREPARING",
  "occurredAt":"2026-12-01T10:01:00Z"
}
~~~

Aşağıdaki `OrderEventResponse` gövdesi ilk geçişi gösterir.

~~~json
{
  "outcome":"APPLIED",
  "duplicate":false,
  "orderId":"10000000-0000-4000-8000-000000000007",
  "fulfillmentStatus":"PREPARING",
  "paymentStatus":"NOT_REQUESTED",
  "reconciliationRequired":false
}
~~~

- Kitchen’ın kendi iptal talebi `POST /api/v1/internal/order-events/kitchen-cancellation-request` (`KitchenCancellationRequest`), bekleyen Order talebine mutfak cevabı `POST /api/v1/internal/order-events/kitchen-cancellation` (`KitchenCancellationDecisionRequest`) üzerinden iletilir. [İptal ve karar sözleşmesi](kitchen-entegrasyon-rehberi.md#3-iptal-talebi-ile-iptal-kararını-ayır)

### Waiter ve Auth

- Waiter → Order, `POST /api/v1/orders/search` (`OrderSearchRequest`), örnek `{"fulfillmentStatuses":["READY"],"limit":20}`. Yanıtın `items` listesi ve sayfalama alanları sipariş kuyruğunu oluşturur. Diğer toplu okuma `POST /api/v1/orders/session-summaries` (`SessionSummariesRequest` ve `SessionSummariesResponse`). İstek `tableSessionIds` dizisini, yanıt `items[].tableSessionId` ve `items[].activeOrderCount` alanlarını taşır.
- Waiter → Order teslimi `POST /api/v1/internal/orders/{orderId}/serve`, sonuç sorgusu `GET /api/v1/internal/orders/{orderId}/serve-commands/{commandId}?restaurantId=…`. `ServeOrderCommandRequest` örneği aşağıdadır. `Idempotency-Key`, `commandId` ile aynı olmalı. Başarılı makbuz `commandId`, `orderId`, `tableSessionId`, `orderVersion`, `servedAt` ve `outcome` taşır. Tekrar aynı ilk sürümü ve zamanı döndürür. [Waiter teslim rehberi](entegrasyon-rehberi.md#2-servis-edildi-komutunu-imzalı-gönder)

~~~json
{
  "commandId":"10000000-0000-4000-8000-000000000008",
  "restaurantId":"10000000-0000-4000-8000-000000000001",
  "tableSessionId":"10000000-0000-4000-8000-000000000003",
  "expectedVersion":3,
  "requestedByUserId":"10000000-0000-4000-8000-000000000009",
  "requestedAt":"2026-12-01T10:03:00Z"
}
~~~

Aşağıdaki makbuz ilk başarılı teslim çağrısına aittir.

~~~json
{
  "commandId":"10000000-0000-4000-8000-000000000008",
  "orderId":"10000000-0000-4000-8000-000000000007",
  "tableSessionId":"10000000-0000-4000-8000-000000000003",
  "orderVersion":4,
  "servedAt":"2026-12-01T10:03:00Z",
  "outcome":"APPLIED"
}
~~~

- Order → Auth, `GET /api/v1/auth/session`. İstek gövdesi boş ve Order yalnız `restofy_access` çerezini iletir. Order’ın `SessionResponse` DTO’sunun tükettiği yanıt alanlarına örnek `{"status":"AUTHENTICATED","role":"WAITER","idleExpiresAt":"2026-12-01T10:30:00Z","absoluteExpiresAt":"2026-12-01T18:00:00Z","mfaSetupRequired":false}`. Order bu yanıtı yerelde doğruladığı Auth JWT’siyle karşılaştırır.

## 3. Kimlik, zaman aşımı ve hata davranışı

- **Tarayıcı.** Guest yazma istekleri izinli Origin, `restofy_guest_csrf` çerezi ve eşleşen `X-Guest-CSRF` ister. Personel yazma istekleri izinli Origin, `restofy_csrf` ve `X-CSRF-TOKEN` ister. Personel rolü ve restoran kapsamı doğrulanmış Auth oturumundan alınır.
- **Servis kimliği.** Order–QR, Order–Menu, Order–Kitchen ve Waiter→Order çağrılarında yön başına ayrılmış anahtarla `Authorization: Service <JWT>` kullanılır. RS256 imzası `kid`, servis/kapsam ve restoran bilgisini, istek yöntemini, ham hedefi ve gönderilen gövde özetini bağlar. Waiter ayrıca `X-Restofy-Staff-Delegation` taşır. Order delege oturumu Auth’a doğrulatır. [İmza ve kapsam ayrıntıları](INTEGRATION_CONTRACTS.md#2-kimlik-ve-yetki-d-09)
- **Rate limit.** Order kotası doğrulanmış kimlikten sonra çalışır. `429 RATE_LIMIT_EXCEEDED` yanıtı saniye cinsinden `Retry-After` taşır. QR `order-state` ve kapanış uçları, ödeme olayları ve Waiter komut sonucu sorgusu kotanın dışında. Guest doğrulaması kotadan önce QR’a ulaşabilir. [Kota ayrıntıları](INTEGRATION_CONTRACTS.md#order-int-07--istek-hız-sınırları)
- **Zaman aşımı ve yeniden deneme.** Order’ın varsayılan HTTP zaman aşımı bağlantı için 3 sn, okuma için 5 sn. Senkron iş isteklerini yeni kimlikle otomatik tekrarlamayın. Order → Kitchen outbox’ı geçici ağ ve servis hatalarını aynı `eventId` ve gövdeyle en fazla beş kez dener. Aynı siparişin sonraki olayları önceki teslimi bekler. Order → QR sepet aktivitesi outbox’ında da teslim denemesi üst sınırı beştir. Başarısız Kitchen teslimleri için yetkili operatörün yeniden sıraya alma adımı [Kitchen rehberinde](kitchen-entegrasyon-rehberi.md).
- **Idempotency ve hatalar.** Checkout, iptal ve Waiter servis komutunu aynı anahtar ve gövdeyle tekrarlayın. Waiter yanıtı kaybolursa önce kalıcı sonucu sorgulayın. Geçersiz kimlik `401`, yetkisiz işlem `403`, gizlenen kaynak `404`, geçiş/sürüm veya idempotency çakışması `409`, geçersiz iş verisi `422`, doğrulanamayan bağımlılık `503` döndürebilir. Belirsiz yanıtı başarılı işlem veya boş masa olarak yorumlamayın.

## 4. Gerçek servis kabul senaryosu

1. **QR ve Menu.** Gerçek QR masa kodundan guest oturumu açın. Menu’de satılabilir ürünü personel yoluyla hazırlayın. Menu’nün QR anahtarı tanımlıyken guest çerezini kullanarak herkese açık menüden ürün listeleyin, çerezsiz isteğin reddedildiğini doğrulayın. Yanlış restoranın ürününü ve başka guest oturumunun kapsamını deneyin.
2. **Order.** Ürünü sepete ekleyin. Menu’deki gerçek fiyat ve KDV’nin sepete alındığını doğrulayın. Aynı checkout isteğini aynı anahtarla iki kez gönderin. Tek bir `orderId` ve tek bir sipariş kaydı bekleyin. Fiyat değişikliği ve satışa kapanma durumunda checkout’un iş kuralı hatasını ayrıca kaydedin.
3. **Kitchen.** Kitchen kuyruğunda aynı siparişin `WAITING` kaydını ve QR masa numarasını görün. Gerçek mutfak personeliyle hazırlığı başlatıp siparişi hazır yapın. Order’ın sırasıyla `PREPARING` ve `READY` durumlarına geldiğini kontrol edin. Aynı `eventId` ile yeniden teslimin ikinci durum geçişi üretmediğini doğrulayın.
4. **Waiter ve Auth.** Gerçek Auth oturumu olan garsonla Waiter hazır kuyruğunu okuyun ve servis edildi komutunu gönderin. Order’da `SERVED` ve aynı komuta ait kalıcı sonuç görünmeli. Aynı komutun tekrarında ikinci geçiş oluşmamalı. Oturum iptalinden sonra delege isteğin reddedildiğini doğrulayın.
5. **Kapanış sınırı.** Siparişsiz bir oturumda IDLE hazırlık, izin, checkout engeli ve K13 teyit/abort davranışını ayrı deneyin. Siparişi olan oturumda doğrulanmış mali kapsam olmadan SETTLED kapanış beklemeyin. Bu adımın iş kuralları [ADR-QR-001](../decisions/ADR-QR-001-masa-kapanisi-ve-siparis-koordinasyonu.md) ve [Order kapanış sözleşmesinde](INTEGRATION_CONTRACTS.md#5-adr-qr-001--masa-oturumu-yaşam-döngüsü-order-tarafı).

Her senaryoda servis sürümlerini, sonucu, varsa HTTP durumunu, beklenen ve gözlenen iş durumunu kaydedin. Teşhis için `correlationId`, `orderId` ve `commandId` kullanılabilir. Çerez, token ve özel anahtarları kayıt dışı tutun.

## 5. Doğrulama sonuçları

**#86 yeniden açıldıktan sonraki değişiklik:** Aşağıdaki `False Positive` kaydı ilk SonarQube incelemesine aittir. Güncel çözüm, `SecurityConfiguration.apiSecurity` metodundaki gerekçeli `@SuppressWarnings("java:S4502")` açıklamasıdır. Çerez tabanlı akışların CSRF denetimleri [entegrasyon sözleşmesinin 2.2. bölümünde](INTEGRATION_CONTRACTS.md#22-csrf-koruması-ve-kimlik-doğrulama-yöntemi) kayıtlıdır.

`ba0c322b` tabanına bu değişiklik uygulanarak Maven `verify` ve `sonar:sonar` yeniden çalıştırıldı. **1.171 test geçti**, Quality Gate başarılı oldu ve yerel `restofy-order-service` projesindeki hedef S4502 kaydı `CLOSED / FIXED` durumuna geçti.

- **Order Maven ve Testcontainers geçti.** `.\pre-push\pre-push.cmd order-service dev` komutu Maven Verify ve JaCoCo kontrollerini geçti. **1.171 test başarılı**, 0 hata, 0 atlanan, satır kapsamı **%96,27** (`origin/dev` `d806580b` ile birleşmiş tabanda, SonarQube ve CORS düzeltmelerinden sonra yeniden çalıştırıldı). Sonuç incelenen kod tabanına aittir.
- **ADR-QR-001 için Order tarafı geçti.** `QrServiceIdentityHttpTests` gerçek Order HTTP sunucusunda imzalı QR test istemcisiyle IDLE hazırlık, durum, teyit, hazırlık öncesi abort ve kayıp yanıtın ikinci Order instance’ı tarafından kurtarılmasını doğruladı. `TableSessionClosureConcurrencyTests` checkout ile kapanış hazırlığının aynı oturumda nasıl sıralandığını PostgreSQL üzerinde doğruladı. Gerçek QR uygulaması bu testlerde süreç olarak yer almadı.
- **Docker Compose yapılandırması geçti.** `docker compose --env-file .env.dev config --quiet` ve `node --test backend/services/order-service/compose-secret-isolation.test.mjs ops/qr/qr-compose.test.mjs` çalıştırıldı. Beş Docker yapılandırma ve anahtar izolasyonu testi geçti. Bu koşuda servisler arası iş isteği gönderilmedi.
- **SonarQube: Order için Quality Gate geçti, `S4502` gerekçeyle False Positive olarak kaydedildi.** Yerel SonarQube’da `restofy-order-service` projesi tek başına analiz edildi (Maven `verify` ve `sonar:sonar`). İlk analizde gate 30 yeni bulgu nedeniyle (29 kod kokusu, 1 `BUG`) düşmüştü. 29 bulgu yalnız Order servisinde, davranış değiştirmeden giderildi: kullanılmayan import, `catch` değişkenlerinin adsız desene çevrilmesi, karmaşık metotların küçük yardımcılara bölünmesi, Waiter yollarının `WaiterRoute` numaralandırmasına taşınması, `S2259` için `Authorization` null kontrolünün açık hale getirilmesi ve test düzenlemeleri. **`S4502`** (`SecurityConfiguration`, CSRF) kodla giderilmedi: kural, CSRF denetiminin kimlik doğrulama yöntemine göre koşullu uygulanmasını (`requireCsrfProtectionMatcher`) işaretler ve bu tasarımda temiz bir projede de Vulnerability olarak tetiklenir. Kod incelendi, her yöntemde CSRF davranışı [INTEGRATION_CONTRACTS.md bölüm 2.2](INTEGRATION_CONTRACTS.md#22-csrf-koruması-ve-kimlik-doğrulama-yöntemi) içinde belgelendi ve regresyon testleriyle doğrulandı. Çerezle kimlik doğrulanıp CSRF denetiminden geçmeyen bir yazma yolu bulunmadı. Issue #86 üzerindeki karar uyarınca koda `@SuppressWarnings` eklenmedi, bulgu SonarQube’da bu belgelere ve testlere referans veren bir gerekçeyle **False Positive** olarak kaydedildi. Bu kayıt SonarQube sunucusuna aittir, her sunucuda ayrıca yapılmalıdır. Son analiz: **Quality Gate OK**, açık bulgu 0, yeni kod kapsamı %86,1, yeni kod tekrarı %0,0. Tüm kod: 1.171 test, 0 başarısız, kapsam %92,0, tekrar %0,3, 0 güvenlik noktası, 0 hata, güvenilirlik, güvenlik ve bakım kolaylığı A.
- **SonarQube genel taraması tamamlanmadı.** `sonar.cmd scan dev` Auth servisinin Maven testlerinde ve frontend Vitest dosyalarında durdu. Backend ve frontend Quality Gate ile toplam hedefler `SKIPPED`. Bu hatalar Order dışındadır ve bu çalışmada incelenmedi. Genel `restofy-backend` ve `restofy-frontend` sonuçları **doğrulanmadı**.
- **Gerçek Auth → QR → Menu → Order akışı: 25 kontrolün 25’i geçti (`origin/dev` `d806580b` tabanı).** Koşu `node ops/tests/order-e2e.mjs` betiğiyle tekrarlanabilir. İlk koşu (24 kontrol) `b8460c75` tabanında yapıldı ve aşağıdaki CORS hatasını buldu, bu koşu düzeltme sonrası güncel tabanda yeniden yapıldı. 1 Aralık 2026’da gerçek Auth, QR, Menu ve Order JVM’leri tek kullanımlık PostgreSQL ve geçici self-signed HTTPS ile çalıştırıldı. Servis başına anahtar çiftleri koşuda üretildi, `.env` dosyalarına dokunulmadı, koşu sonunda konteyner ve anahtar dosyaları silindi. Aynı veritabanına bağlı iki Order örneği çalıştı: misafir akışı için `order-qr,order-menu`, personel oturumu için `order-qr,order-menu,order-auth`. QR `qr-order,qr-order-inbound`, Menu varsayılan profille ve QR anahtarı tanımlı olarak (`MENU_QR_CALLER_*`) çalıştı. Yalnız Auth, personel kimlikleri için `dev` profilinde ve geliştirme kullanıcılarıyla çalıştı. `order-auth` Auth’a yalnız HTTPS ile bağlanır (`AUTH_SERVICE_URL` HTTPS değilse Order açılmaz). Doğrulananlar:
  - Gerçek Auth girişi, QR’da masa ve QR kodu, Menu’de kategori ile KDV dahil 13,00 TRY ürünün oluşturulup yayımlanması.
  - QR’dan guest oturumu: `restofy_guest` çerezi HttpOnly olarak geldi, token JSON gövdesinde yer almadı.
  - Order sepetine ürün ekleme: Order → QR guest doğrulaması ve Order → Menu imzalı katalog çağrısı çalıştı. Sepet tutarı Menu fiyatından 2 × 1300 = 2600 kuruş geldi.
  - Checkout `201`. Aynı `Idempotency-Key` ve gövde tek sipariş kaydı üretti, aynı anahtar farklı gövdeyle `409` aldı.
  - Negatifler: guest çerezi olmadan `401`, guest CSRF olmadan ve izinsiz Origin ile `403`, Menu’de olmayan ürün `404`. Order imzası olmadan Menu katalog ucu ve QR guest doğrulama ucu `401`.
  - ADR-QR-001: QR personel kapanış isteği, siparişli oturumda `503` aldı ve oturum `OPEN` kaldı. Order günlüğü nedeni `Authoritative Payment verification is unavailable` olarak kaydetti. Yani QR → Order imzalı çağrısı Order’a ulaştı ve kapanış, Payment kanıtı olmadan reddedildi.
  - Menu → QR: misafir çerezi ile herkese açık menü `200` döndü ve yayımlanan ürünü listeledi. Çerez olmadan istek `404` ile reddedildi ve menü sızmadı.
  - Order → QR sepet aktivitesi outbox kaydı QR’a `DELIVERED` oldu. Kitchen, Notification ve Waiter hedefleri `PENDING` kaldı, çünkü bu koşuda bağlı değiller.
  - Order ↔ Auth: gerçek Auth oturumuyla personel sipariş okuması `200`. Aynı masadaki başka misafir siparişi okuyamadı (`404`), sahibi okuyabildi. Auth’tan çıkış sonrası iptal edilen oturum Order’da `401` aldı.
- **Bulunan ve giderilen hata: `order-auth` açıkken misafir checkout’u reddediliyordu.** İlk koşuda `POST /api/v1/orders` Origin başlığıyla `403 Invalid CORS request` döndü. `SecurityConfiguration.staffCors()` `/api/v1/orders` yolunu yalnız `GET` için kaydediyordu, aynı yol misafir checkout’u için de kullanılıyor. Misafir yazmaları Origin zorunlu kıldığı için üretimde `order-auth` açıkken tarayıcıdan sipariş verilemezdi. Düzeltme: bu yol `GET` ve `POST` için kaydedildi, başka bir şey eklenmedi. `X-Guest-CSRF` preflight’ta bilerek izinli değildir: `/api/v1/carts/**` için CORS yapılandırması yoktur ve `/cancellations` bu başlığa izin vermez, yani misafirin cross-origin tarayıcı akışı zaten desteklenmiyor. Aynı origin proxy’sinde preflight oluşmaz ve `POST` izni yeterlidir. Origin listesi, izinsiz yöntem ve izinsiz başlık reddi korundu. Misafir Origin ve CSRF kontrolü aynı filtrede kalmaya devam ediyor. `StaffCookieAuthenticationApiTests` içine üç regresyon testi eklendi (checkout’un CORS’a takılmaması, preflight sınırları, CSRF kanıtı olmadan reddi). Düzeltme sonrası gerçek servislerle B1 adımı `201` verdi.
- **Gerçek Kitchen ve Waiter → Order adımları doğrulanmadı.** Kitchen #80 henüz birleşmedi ve `order-kitchen` profili bu koşuda kullanılmadı. Waiter’ın Order istemcisi (#40) `dev`’de var ama bu koşuda Waiter servisi başlatılmadı, Order’ın Waiter uçları gerçek bir Waiter çağrısıyla denenmedi. Bölüm 1 gerekli sürümleri, bölüm 4 kabul adımlarını gösterir.
- **Payment doğrulanmadı.** Gerçek tahsilat, ödeme olayı ve mali uzlaştırma, ödeme belirsizliği ve ödeme uygunluğuna bağlı SETTLED masa kapanışı bu koşuda doğrulanmadı. `SERVED` geçişi tahsilat kanıtı değildir. Gerçek servislerle yalnız Payment kanıtının bulunmadığı durumda kapanışın engellenmesi doğrulandı. Siparişsiz IDLE hazırlık ve K13 teyit/abort akışı gerçek servis kabulünde ayrıca doğrulanmalıdır.
