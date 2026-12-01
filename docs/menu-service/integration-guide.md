# Menu Service entegrasyon rehberi (MENU-INT-06)

- **Sahip:** Menu (Merve)
- **Tarih:** 1 Aralık 2026 (ilk sürüm 25 Kasım 2026)
- **Temel alınan kod:** `origin/dev` @ `a9bd321` (Auth #46, Order #49, Kitchen #50, QR #55 ve Hız sınırı #56 birleşmiş). Bu belgedeki
  "bugün" ifadeleri bu `dev` içindir.
- **Kardeş belge:** [Entegrasyon test planı](integration-test-plan.md) (hangi senaryo nasıl doğrulandı, neyin bloke olduğu)

Bu rehber, Menu Service ile Auth, Order, Kitchen ve QR arasındaki entegrasyonların **gerçekte** nerede olduğunu anlatır. Bir şeyin
belgelenmiş olması çalıştığı anlamına gelmez; her bölüm neyin `dev`'de çalıştığını, neyin başka bir ekibin açık PR'ına bağlı olduğunu ve
neyin bir karar beklediğini ayrı yazar.

## 1. Bir bakışta durum

| Entegrasyon | Menu tarafı (`dev`) | Karşı servis | Gerçek servislerle doğrulama | Karar |
|---|---|---|---|---|
| **Auth → Menu** (personel kimliği) | `restofy_access` çerezi yerelde doğrulanır; mutasyonda CSRF + `Origin`; yönetim yalnız ADMIN ([ADR-MENU-005](../decisions/ADR-MENU-005-auth-personel-kimligi.md)) | Auth `staff-v1` | `menu-e2e.mjs` A1, M1–M4 | — |
| **Order → Menu** (ürün, fiyat, KDV) | `POST /api/v1/internal/menu/catalog/products:lookup`, Order'ın imzalı servis JWT'si ([ADR-MENU-009](../decisions/ADR-MENU-009-order-katalog-http-ucu.md)) | Order Menu istemcisi (#79) | `menu-e2e.mjs` O1–O2, `order-e2e.mjs` | D-09 resmi onayı |
| **Kitchen → Menu** (availability komutu, kapalı ürün listesi ve tek ürün okuması) | Üç iç uç (komut, kapalı liste, MENU-06 tek ürün okuması), Kitchen'ın imzalı servis JWT'si, komutta tek kullanımlık kimlik ([ADR-MENU-010](../decisions/ADR-MENU-010-kitchen-http-uclari-ve-servis-kimligi.md), [sözleşme](kitchen-http-contract.md)) | Kitchen Menu istemcisi **PR #85'te, `dev`'de değil** | `menu-e2e.mjs` K1–K7, #85'in K-2 öncesi bir jar'ıyla. Betik henüz `expectedVersion` göndermediği için güncel #85 jar'ıyla komut adımları geçmez. Güncel hâl Kitchen'ın geçici düzeneğinde denendi (21/21; Auth teyidi test karşılığı) | D-09 |
| **Menu → QR** (müşteri restoranı) | Gerçek QR istemcisi; restoran yalnız QR'ın doğruladığı guest oturumundan ([ADR-MENU-008](../decisions/ADR-MENU-008-public-menu-guest-oturum-baglami.md)) | QR'ın Menu'ye özel iç ucu (#65), müşteri yolları (#71) | `menu-e2e.mjs` G1, P1–P3 | D-09 |
| **Hız sınırı** | PostgreSQL sayaçları (V68), guest ve kullanıcı başına, restoran bütçesine yalnız ADMIN ([ADR-MENU-011](../decisions/ADR-MENU-011-api-hiz-siniri.md)) | — | `menu-e2e.mjs` M3, P3 | Değerler ve `MENU_TRUSTED_PROXY_CIDRS` ekip onayı |

Gerçek çok servisli akış artık çalıştırılabilir: [`ops/tests/menu-e2e.mjs`](../../ops/tests/menu-e2e.mjs) gerçek Auth, QR, Menu, Order ve
(verilirse) Kitchen JVM'lerini tek kullanımlık bir PostgreSQL'e karşı HTTPS ile çalıştırır. Sonuçlar ve sınırları test planındadır.

## 2. Her entegrasyon için geçerli ilkeler

`docs/SECURITY.md` ve ADR-MENU-001/002 kararlarıdır.

1. **Kimlik yalnız doğrulanmış kaynaktan.** Restoran, kullanıcı ve rol `X-Restaurant-Id`, `X-Role`, `X-User-Id`, `X-Service-Name`,
   sorgu veya gövdeden **okunmaz**; bunları göndermek hiçbir şeyi açmaz (testle ve E2E'de kilitli).
2. **Varsayılan reddet (fail-closed).** Her bağlantı yalnız kendi anahtarı tanımlıysa açılır:

   | Port / uç | Ayar yokken | Gerçek kaynak |
   |---|---|---|
   | Yönetim aktörü (`CurrentActorProvider`) | Her istek 401 | Auth çerezi, `MENU_AUTH_STAFF_PUBLIC_KEY` |
   | Müşteri restoranı (`PublicRestaurantScopeResolver`) | Her istek 404 | QR guest doğrulaması, `MENU_QR_CALLER_*` |
   | Order katalog ucu | Her istek 401 (anahtar), 403 (restoran listesi) | `MENU_ORDER_CALLER_*` |
   | Kitchen uçları | Her istek 401 (anahtar), 403 (restoran listesi) | `MENU_KITCHEN_CALLER_*` |
   | Rating özeti | `UNAVAILABLE`, ağ çağrısı yok | Rating Service yok |

3. **Personel kimliği servis kimliği değildir.** Doğrulanmış bir KITCHEN personeli Kitchen **servisinin** komut yetkisini vermez; tersi de
   geçerlidir (`CrossSurfaceAvailabilityJourneyTests`, `KitchenCallerSecurityApiTests`).
4. **Restoran izolasyonu.** Restoran her zaman doğrulanmış bağlamdan gelir. Başka restoranın nesnesi ile var olmayan nesne **aynı yanıtı**
   verir (404).
5. **Hata gövdesi** RFC 9457 `ProblemDetail`, sabit metin; neden ayrımı (imza, süre, tenant) sızdırılmaz. İç uçlarda makine okunur `code`.
6. **Müşteri yanıtları** `Cache-Control: no-store` taşır ve ayrı bir alan allowlist'i kullanır.
7. **Gateway** yalnız `/api/v1/menu/**` yolunu iletir; `/api/v1/internal/**` yönlendirilmez. İç uçlar Gateway'siz, servis kimliğiyle çağrılır.
8. **Servis kimliği (her yön aynı model).** Çağıran servis kendi RSA anahtarıyla her isteği imzalar: RS256 + `kid`, tek `aud`, `iss`/`sub`
   çağıran, ≤30 sn, `jti`, rota başına `scope`, `method`/`target`/`body_sha256`. Alan yalnız açık anahtarı tutar. D-09'un resmi onayı hocadadır.

## 3. Auth → Menu: personel kimliği

| Konu | Sözleşme |
|---|---|
| Taşıyıcı | HttpOnly `restofy_access` çerezi (Path `/api/v1`). Başlıkla gelen token kabul edilmez |
| Token | RS256; `iss` yapılandırılmış; tek `aud=restofy-staff-api`; `token_type=access`; `auth_state=AUTHENTICATED`; ömür ≤ 300 sn |
| Rol | Yönetim uçları yalnız **ADMIN** (WAITER/KITCHEN → 403) |
| Mutasyon | `restofy_csrf` çerezi + `X-CSRF-TOKEN` eşit, tek ve izinli `Origin`; yoksa 403, hiçbir şey yazılmaz |
| Anahtar | `MENU_AUTH_STAFF_PUBLIC_KEY` (Auth'un **açık** anahtarı); `CORS_ALLOWED_ORIGINS` |

**Sınır:** iptal (logout, rol değişikliği) eski token için en çok 300 sn gecikir; anlık iptal yoktur (ADR-MENU-005).

## 4. Order → Menu: ürün, fiyat ve KDV

`POST /api/v1/internal/menu/catalog/products:lookup`, en çok 50 farklı ürün. İmzadaki restoran = gövdedeki restoran **ve** anahtar o restoran
için yetkili (`MENU_ORDER_CALLER_RESTAURANTS`). Fiyat **tam doğru ya da yok**: `grossPriceMinor` yalnız KDV dahil ve para biriminin minor
hanesinde tam ifade ediliyorsa; aksi hâlde `null` + `priceIssue`. Desteklenmeyen para birimi KDV durumundan önce denetlenir
(`UNSUPPORTED_CURRENCY`). Order sipariş anında yeniden doğrular; yanıt rezervasyon değildir. Ayrıntı: ADR-MENU-006 ve ADR-MENU-009.

## 5. Kitchen → Menu: availability komutları ve kapalı ürün listesi

- `POST /api/v1/internal/menu/kitchen/availability-commands` → `{outcome, replayed, status, version}`;
  `GET /api/v1/internal/menu/kitchen/closed-products?status=&page=&size=`;
  `GET /api/v1/internal/menu/kitchen/product-availability?productId=` → `{productId, status, version}` (MENU-06). Tel biçimi ve hata kodları:
  [`kitchen-http-contract.md`](kitchen-http-contract.md).
- **İdempotency:** `(restaurantId, commandId)`; aynı içerik ilk makbuzu döndürür (replay tarihsel makbuzdur), farklı içerik 409
  `COMMAND_CONFLICT`. Reddedilen komut kayıt bırakmaz.
- **Tek kullanımlık kimlik:** her imzalı komut isteğinin `jti`'si komut çalışmadan önce kalıcı kaydedilir (V69); aynı imzalı istek ikinci
  kez kabul edilmez (401 `CALLER_REFUSED`). Kitchen'ın yeniden denemesi yeni imzalı istektir.
- **Sınır:** `expectedVersion` Menu'de isteğe bağlıdır; göndermeyen gecikmiş eski komut yeni durumu ezebilir. Kitchen K-2 (Alper onayı, 2 Aralık 2026)
  gereği her komutta gönderir. Kapatma nedeni Menu'de zorunludur; Kitchen K-1 (Alper onayı, 2 Aralık 2026) ile aynı kuralı uygular.
- **Kitchen tarafı:** Menu istemcisi ve imzalayıcı Kitchen PR #85'tedir, `dev`'de değildir. E2E'de o dalın jar'ı kullanıldı; PR #85'e dokunulmadı.

## 6. Menu → QR: müşteri restoranı

Müşteri uçları yalnız `GET`: `/api/v1/menu/public/restaurants/{restaurantRef}/categories|products|products/{id}`. `restofy_guest` çerezi
web katmanında, transaction'dan **önce** QR'ın Menu'ye özel ucuna (`POST /api/v1/internal/qr/menu/guest-sessions/validate`) Menu'nün kendi
imzalı kimliğiyle sorulur.

| Sonuç | HTTP |
|---|---|
| QR doğruladı + URL o restoranın UUID'si | 200 |
| Reddedildi, çerez yok, URL başka restoran | 404 (aynı gövde) |
| Karar verilemedi (QR yok, zaman aşımı, kimlik reddi) | 503, menü verisi yok, önbellek yok |

`MENU_QR_CALLER_PRIVATE_KEY` boşsa bağlantı kapalıdır (her istek 404). Geçersiz anahtar uygulamayı başlangıçta durdurur ve değeri göstermez.

## 7. Hız sınırı

Menu'nün PostgreSQL'inde sabit pencere sayaçları (V68); bütün örnekler aynı sayacı paylaşır. Sayaç anahtarı yalnız doğrulanmış restoran,
doğrulanmış kullanıcı, QR'ın doğruladığı guest kimliğinin tek yönlü özeti veya istemci adresidir; başlıklar okunmaz.

| Sınıf | Anahtar | Öneri (ekip onayı bekliyor) |
|---|---|---|
| Müşteri | guest (önce), restoran / doğrulanmamış istek: istemci adresi | 120, 600 ve 30 / 60 sn |
| Yönetim okuma | kullanıcı / restoran (**yalnız ADMIN**) | 120 ve 600 / 60 sn |
| Yönetim yazma | kullanıcı / restoran (**yalnız ADMIN**) | 30 ve 150 / 60 sn |
| Yönetim, aktör yok | istemci adresi | 20 / 60 sn |

Aşımda `429` + `Retry-After`; sayaç sayamazsa `503` (fail-closed). İstemci adresi: `X-Forwarded-For` yalnız `MENU_TRUSTED_PROXY_CIDRS`'teki
Gateway'den gelirse ve sağdan okunur (Compose: `10.213.0.10/32`). Order ve Kitchen iç uçları bu sayaçlara bağlı değildir (ADR-MENU-011).

## 8. Hata kodları, idempotency ve tenant izolasyonu: özet

| Durum | Kod |
|---|---|
| Kimlik yok / geçersiz | 401 (iç uçlarda `CALLER_REFUSED`) |
| Yanlış rol, CSRF/Origin hatası, yetkisiz restoran | 403 |
| Yok, gizli, başka restoranın nesnesi, doğrulanmamış müşteri restoranı | 404, hepsi aynı gövde |
| Sürüm / komut kimliği çakışması, availability kaydı yok | 409 (Kitchen ucunda `VERSION_CONFLICT`, `COMMAND_CONFLICT`, `AVAILABILITY_MISSING`) |
| Doğrulama hatası | 400 (yetki kontrolünden **sonra**) |
| Hız sınırı | 429 + `Retry-After` |
| Karar verilemedi (QR yok, sayaç yok, kimlik kaydı yazılamadı) | 503; asla "izin ver" sayılmaz |

## 9. Yerel test ve doğrulama komutları

Java 25 ve çalışan Docker gerekir.

```sh
# Menu'nün bütün testleri, kapsam raporuyla
mvn -f backend/pom.xml -pl services/menu-service clean verify

# Projenin yerel kapısı (yalnız Menu)
sh ./pre-push/pre-push.sh menu-service dev

# Gerçek servislerle E2E (önce jar'lar):
mvn -f backend/pom.xml -pl services/auth-service,services/qr-service,services/menu-service,services/order-service -am -DskipTests package
E2E_POSTGRES_IMAGE=postgres:17 node ops/tests/menu-e2e.mjs
# Kitchen adımları için Kitchen PR #85 dalından üretilmiş jar:
MENU_E2E_KITCHEN_JAR=<kitchen-service jar> E2E_POSTGRES_IMAGE=postgres:17 node ops/tests/menu-e2e.mjs
```

`menu-e2e.mjs` hiçbir `.env` dosyası okumaz veya yazmaz; anahtarları koşuda üretir, sonunda konteyneri ve anahtar dosyalarını siler.
Kitchen jar'ı verilmezse Kitchen adımları `SKIP` (bloke) olarak raporlanır, asla `PASS` olarak değil.

## 10. Ekiplerden beklenen kararlar

| # | Karar | Sahip |
|---|---|---|
| 1 | D-09 servis kimliğinin resmi onayı | Hoca |
| 2 | Kitchen'ın Menu istemcisinin `dev`'e alınması (PR #85) | Kitchen (Nisa) |
| 3 | K-1 kapatma nedeni zorunluluğu, K-2 `expectedVersion`: **kararlandı** (Alper onayı, 2 Aralık 2026); Kitchen'da uygulandı (#85), Menu sözleşmesi değişmedi | Kitchen + ürün |
| 4 | Hız sınırı değerleri ve `MENU_TRUSTED_PROXY_CIDRS` ENV'i | Ekip |
| 5 | Ortak ortamda anahtar dağıtımı, TLS (Compose iç adresleri düz HTTP) ve rotasyon | Ekip (Alper) |
| 6 | QR'sız menü, restoran açık/kapalı durumu (Admin) | Ürün + Admin |

## 11. Bilinen sınırlar (gizlenmiyor)

- Gerçek servislerle E2E **yerelde, tek kullanımlık ortamda** yapıldı; paylaşılan Docker ortamında, Gateway ve tarayıcı üzerinden yapılmadı.
- Kitchen adımları `dev`'de olmayan Kitchen PR #85 koduyla çalıştı; o PR değişirse yeniden koşulmalıdır.
- İki gerçek Menu örneğiyle çoklu instance denemesi ve yük testi yapılmadı (çoklu örnek davranışı PostgreSQL testleriyle sınandı).
- Rating Service yok; Rating puan ölçeği (1–5) geçici varsayımdır. Restoranın açık/kapalı durumu Menu'ye yansımaz.
