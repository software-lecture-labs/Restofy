# Menu Service — MENU-01 … MENU-04

Menu Service, restoranın kategori, ürün, içerik, seçenek ve satışa uygunluk bilgisinin **tek sahibidir** ve müşteri menüsünü salt
okunur sunar. Java 25, Spring Boot 4, PostgreSQL 17 (Flyway V61–V69), kendi veritabanı `DB_MENU_NAME`.

## Durum özeti (gerçek durum)

| Alan | Durum |
|---|---|
| Kategori, ürün, içerik metni, görsel referansı, seçenekler, kalori/gramaj/hazırlık süresi, availability (ADMIN uçları) | Uygulandı ve testli. Kimlik: Auth `staff-v1` cookie'si **yerel** doğrulanır. **MENU-INT-01 tamamlanmadı (KISMİ)**: gereksinim bazlı durum [ADR-MENU-005](../../../docs/decisions/ADR-MENU-005-auth-personel-kimligi.md)'te. **Auth açık anahtarı (`MENU_AUTH_STAFF_PUBLIC_KEY`) yapılandırılana kadar 401**; anahtar eklemek onaylı ENV değişikliğidir |
| Müşteri menüsü (kategori ağacı, ürün listesi, filtre, arama, ürün detayı) | Uygulandı ve testli. **Üretimde 404**: QR/Admin restoran doğrulaması yok, çözümleyici fail-closed |
| Kitchen availability komutları ve kapalı ürün listesi (kalıcı idempotency V67, tek kullanımlık kimlik V69) | **Uygulandı ve testli**: iki iç HTTP ucu ve Kitchen servis kimliği doğrulaması ([sözleşme](../../../docs/menu-service/kitchen-http-contract.md), [ADR-MENU-010](../../../docs/decisions/ADR-MENU-010-kitchen-http-uclari-ve-servis-kimligi.md)). Kitchen anahtarı (`MENU_KITCHEN_CALLER_PUBLIC_KEYS`) tanımlanana kadar 401. Gerçek Kitchen ile uçtan uca test **yapılmadı** |
| Rating özeti | **Yalnız port ve varsayılan**. Rating Service yok, üretimde puan her zaman `UNAVAILABLE` |

"Uygulandı" burada Menu'nun kendi kodunu kapsar. QR, Admin veya Rating ile **gerçek bir bağlantı kurulmamıştır**; Kitchen uçları hazırdır ama gerçek Kitchen ile denenmemiştir. Auth ile
bağlantı **izole bir ortamda gerçek Auth koduyla doğrulanmıştır** (24 Kasım 2026, ayrıntı ve sınırları
[ADR-MENU-005](../../../docs/decisions/ADR-MENU-005-auth-personel-kimligi.md)'te): `origin/dev`'deki Auth ve QR kodu geçici bir
veritabanıyla çalıştırıldı, gerçek girişten alınan cookie ile Menu yönetim uçları denendi. **Ekibin paylaşılan Docker ortamında
doğrulanmadı** (orada Menu'ya anahtar aktarılmamış; çalışan Auth imajı eski ve MFA zorunlu). Birim ve entegrasyon testleri ise JVM
içinde üretilmiş bir anahtar çiftiyle Auth'un token biçimini taklit eder.

## Katmanlar

`api` (controller, DTO, hata sözleşmesi) → `application` (servisler, mapper, port arayüzleri) → `domain` (entity, enum, kural) →
`infrastructure` (JPA depoları, güvenlik, istemci varsayılanları). Servisler arası veri paylaşımı yoktur; başka servisin veritabanına
erişilmez. `restaurant_id`, `*_user_id` alanları mantıksal referanstır (fiziksel FK yok).

## API

Tüm yollar `/api/v1/menu` altındadır; hata gövdesi RFC 9457 `ProblemDetail`'dır.

### Yönetim (yalnız ADMIN, kendi restoranı)

| Yol | Amaç |
|---|---|
| `GET/POST /categories`, `GET/PATCH /categories/{id}`, `GET/POST /categories/{id}/subcategories`, `GET/PATCH /subcategories/{id}` | Ana ve alt kategori |
| `GET/POST /products`, `GET/PATCH /products/{id}` | Ürün (fiyat, KDV, içerik, görsel, kalori/gramaj/hazırlık, kısmi güncelleme) |
| `PATCH /products/{id}/active`, `/publication`, `/availability` | Arşiv, yayın ve satışa uygunluk (üç bağımsız eksen) |
| `GET/POST /products/{productId}/options`, `GET/PATCH …/{optionId}` | INCLUDED / ADD seçenekleri (silinmez, pasifleştirilir) |

Güncellemeler `version` ile optimistic locking kullanır (eski sürüm 409). PATCH'te alan yok = korunur, açık `null` = temizlenir
(kalori, gramaj, hazırlık süresi). Yönetim yanıtında `isVisibleToCustomer`, `isListedPublicly` ve `canOrder` türetilmiş değerlerdir.

### Müşteri (salt okunur, oturum gerektirmez, `Cache-Control: no-store`)

| Yol | Yanıt |
|---|---|
| `GET /public/restaurants/{restaurantRef}/categories` | Aktif ana/alt kategoriler |
| `GET /public/restaurants/{restaurantRef}/products?categoryId&subcategoryId&q&page&size&sort` | Ürün kartları (sayfalı) |
| `GET /public/restaurants/{restaurantRef}/products/{productId}` | Ürün detayı (seçenekler ve rating özeti dahil) |

- `categoryId` ana kategoridir (alt kategorilerini kapsar), `subcategoryId` yalnız o alt kategoriyi süzer; uyuşmazlık 400, bulunamayan,
  başka restoranın veya pasif kategori 404. `q` yalnız ürün adında, 2–50 karakter, Türkçe karakter ve harf büyüklüğü duyarsız.
  `size` varsayılan 20, en çok 50; `sort` yalnız `name` (varsayılan), `basePrice`, `createdAt` + `,asc|desc`.
- Gizli, bilinmeyen, başka restoranın ürünü ve doğrulanmamış restoran **aynı 404**; geçersiz UUID 400.
- Müşteri DTO'ları yönetim DTO'larından ayrıdır: restoran kimliği, sürüm, audit, durum bayrakları, availability nedeni ve KDV oranı
  yoktur. `restaurantRef` istemci girdisidir; restoran yalnız doğrulayan çözümleyiciden gelir (aşağıda).

## Güvenlik sınırı

Menu'da dört **port** vardır. Üçünün üretim varsayılanı hiçbir şeyi doğrulamaz (fail-closed); yönetim aktörü ise Auth'un imzaladığı
token'dan gelir (aşağıda). `X-Restaurant-Id`, `X-Role`, `X-User-Id` gibi istemci başlıkları, `Authorization` başlığı, sorgu ve gövde
alanları hiçbir yerde yetki kaynağı değildir.

| Port | Üretim varsayılanı | Gerçek kaynak |
|---|---|---|
| `CurrentActorProvider` (yönetim aktörü) | Auth'un imzaladığı doğrulanmış token yoksa 401; anahtar yapılandırılmamışsa **her zaman** 401 | Auth `staff-v1` `restofy_access` cookie'si, yerel RS256 doğrulama ([ADR-MENU-005](../../../docs/decisions/ADR-MENU-005-auth-personel-kimligi.md)) |
| `PublicRestaurantScopeResolver` (müşteri restoranı) | Doğrulanan restoran yok → 404 | QR / Admin doğrulaması |
| `TrustedKitchenCallerProvider` (Kitchen komutu ve kapalı ürün listesi) | `RequestKitchenCallerProvider`: yalnız imzası doğrulanmış Kitchen isteğindeki çağıran; yoksa 401 | Kitchen'ın kendi RSA anahtarıyla imzaladığı istek-bağlı servis JWT'si ([ADR-MENU-010](../../../docs/decisions/ADR-MENU-010-kitchen-http-uclari-ve-servis-kimligi.md)); D-09'un resmi onayı hocada |
| `RatingSummaryPort` (puan özeti) | `UNAVAILABLE`, ağ çağrısı yok | Rating Service |

Test çözümleyicileri, test çağıranları, test token üreticisi ve test anahtarları yalnız `src/test` içindedir ve paketlenmez.
`SecurityFilterChain` dört parçadır, ilk eşleşen uygulanır (hiçbirinde form/Basic giriş ve yerel kullanıcı yoktur):

| Zincir | Kapsam | Davranış |
|---|---|---|
| Kitchen (iç, `@Order(-1)`) | `/api/v1/internal/menu/kitchen/**` | Yalnız imzalı Kitchen servis JWT'si (`Authorization: Service …`); çerez, `Origin` ve `Content-Encoding` reddedilir; durumsuz, CSRF yok (tarayıcı kimliği yok). Gateway bu öneki yönlendirmez |
| Müşteri | `/api/v1/menu/public/**` | Yalnız `GET` açık, diğer metotlar reddedilir; hiçbir kimlik veya personel yetkisi tanımaz |
| Personel | Diğer tüm `/api/v1/menu/**` | Yalnız geçerli `restofy_access` cookie'si kimlik doğrular; mutasyonlar CSRF + `Origin` kanıtı ister; rol ve restoran endpoint'te doğrulanmış aktörden yeniden denetlenir (yalnız ADMIN) |
| Varsayılan | Diğer her yol | Yalnız `health` açık, gerisi 401 |

**Personel kimliği (Auth `staff-v1`).** Token, Auth'un açık anahtarıyla yerel doğrulanır: yalnız RS256, issuer, tek `restofy-staff-api`
audience, `token_type=access`, `auth_state=AUTHENTICATED`, `auth_policy=q5-idle-v1`, `iat/nbf/exp/jti/sid`, en çok 300 sn ömür,
UUID biçimli `sub/sid/jti/restaurant_id` ve bilinen rol. Restoran ve kullanıcı yalnız imzalı claim'lerden gelir. Mutasyonda `Origin`
(tam bir adet, izin listesinde) + JSON içerik türü + `restofy_csrf` cookie'sinin `X-CSRF-TOKEN` başlığıyla eşitliği aranır; CSRF
kanıtının HMAC'i Auth'ta kaldığından Menu biçim ve süreyi denetler, imzayı değil. Ayrıntı, sınırlar ve engellenmiş maddeler:
[ADR-MENU-005](../../../docs/decisions/ADR-MENU-005-auth-personel-kimligi.md).

| Ayar (ENV) | Anlam |
|---|---|
| `MENU_AUTH_STAFF_PUBLIC_KEY` | Auth'un `AUTH_JWT_PRIVATE_KEY`'ine karşılık gelen Base64 X.509 RSA **açık** anahtar (≥ 2048 bit). Boş = personel kimliği kapalı, her yönetim isteği 401. `.env.example` ve Compose'un `menu-service` bloğunda (Auth PR #46) |
| `JWT_ISSUER` | Auth'un issuer'ıyla aynı olmalı (varsayılan `restofy-auth`) |
| `CORS_ALLOWED_ORIGINS` | Mutasyon `Origin` izin listesi; boş = hiçbir tarayıcı mutasyonu geçmez. Joker/yol/sorgu içeren değer uygulamayı başlatmaz |

**Bilinen sınırlar:** (1) Doğrulama yereldir; logout, pasifleştirme veya rol değişikliği Menu'ye en geç token süresi (300 sn) dolunca
yansır, anlık iptal yoktur (Auth introspection sunmaz, Q5 iptali yalnız QR'a gider). (2) Menu CORS açmaz; farklı origin'li
tarayıcı arayüzü için ön-uçuş (preflight) ayrı onaylı bir iştir. (3) Kitchen → Menu servis kimliği bu dalda uygulandı (ADR-MENU-010); her servis kendi anahtarıyla imzalar, merkezi bir servis kimliği yoktur. D-09'un resmi onayı hocadadır.
Hata yanıtları sabit metin taşır; beklenmeyen hata 500 ve bir `incidentId` döner, sunucu logu yalnız istisna sınıfı,
rota şablonu ve uygulama kare bilgisi içerir (mesaj veya gerçek yol yok).

## Görünürlük ve sipariş uygunluğu

| Ürün durumu | Müşteri menüsünde | `canOrder` |
|---|---|---|
| Aktif + yayınlı + aktif kategori zinciri + availability kaydı + `AVAILABLE` | Görünür | `true` |
| `OUT_OF_STOCK` / `TEMPORARILY_CLOSED` | Görünür | `false` |
| Arşivli, taslak, pasif kategori, pasif üst kategori, availability kaydı yok | Gizli (404) | `false` |

Kural tek yerdedir (`ProductEligibility.isListedPublicly()`) ve SQL filtresiyle 80 durum kombinasyonunda aynı sonucu verdiği testle
doğrulanır. `canOrder` bir **gösterim bilgisidir**; hiçbir şey rezerve edilmez, Order sipariş anında availability'yi yeniden
doğrulamak zorundadır. Müşteri okumaları tek salt okunur `REPEATABLE READ` işlemidir (anlık görüntü; canlı değil).

## Kitchen availability komutları

**Sözleşme sahibi ve availability verisinin tek otoritesi Menu Service'tir; Kitchen tüketicidir.**
`KitchenAvailabilityCommandService` Menu işleyicisidir. HTTP ucu `POST /api/v1/internal/menu/kitchen/availability-commands`,
kapalı ürün listesi `GET /api/v1/internal/menu/kitchen/closed-products`'tır; tel biçimi, hata kodları ve servis kimliği
[`kitchen-http-contract.md`](../../../docs/menu-service/kitchen-http-contract.md)'dedir. Kitchen'ın HTTP adaptörü ve imzalayıcısı
Kitchen PR #85'tedir; iki servis birlikte uçtan uca **denenmedi**. Aşağıdaki v1 veri sözleşmesi Menu modellerini belgeler.

### Canonical request v1

```json
{
  "commandId": "11111111-1111-4111-8111-111111111111",
  "productId": "22222222-2222-4222-8222-222222222222",
  "targetStatus": "OUT_OF_STOCK",
  "reasonCode": "OUT_OF_STOCK",
  "reasonText": "Malzeme tükendi",
  "expectedVersion": null
}
```

| Alan | Kural |
|---|---|
| `commandId` | Zorunlu UUID; ilk deneme ve tekrarlarında aynı kimlik kullanılır; yetki kanıtı değildir |
| `productId` | Zorunlu UUID; yalnız doğrulanmış çağıranın restoranında aranır |
| `targetStatus` | Zorunlu: `AVAILABLE`, `OUT_OF_STOCK`, `TEMPORARILY_CLOSED` |
| `reasonCode` | Kapalı durumlarda zorunlu; normalize edilince 1–40 karakter, `[A-Z][A-Z0-9_]{0,39}`; `AVAILABLE` için isteğe bağlı |
| `reasonText` | İsteğe bağlı, normalize edilince en çok 500 karakter; mevcut güvenli metin doğrulaması uygulanır |
| `expectedVersion` | İsteğe bağlı (`null` olabilir), verilirse negatif olmayan **availability** sürümü; ürün sürümü değildir |

Restoran ve `onBehalfOfUserId`, doğrulanmış Kitchen servis JWT'sindeki `restaurant_id` ve `on_behalf_of` claim'lerinden gelir;
request alanları değildir. İstemcinin restoran/kullanıcı/rol bildirmesi yetki sağlamaz. Her imzalı komut isteği **bir kez**
kullanılabilir (JWT `jti` kalıcı olarak kaydedilir, V69): reddedilen bir komut aynı imzalı istekle sonradan uygulanamaz. Kitchen'ın
olağan yeniden denemesi yeni imzalı istektir ve aynı `commandId` ile ilk makbuzu alır.
Eksik kapatma nedeni adaptörde uydurulmaz. Availability komutu fiyatı, aktifliği veya yayın durumunu değiştirmez.

### Canonical response v1 — işlem makbuzu

```json
{
  "outcome": "APPLIED",
  "replayed": false,
  "status": "OUT_OF_STOCK",
  "version": 8
}
```

| Sonuç | Anlam |
|---|---|
| `APPLIED`, `replayed=false` | Availability değişti; sürüm ve geçmiş güncellendi |
| `NO_CHANGE`, `replayed=false` | Durum ve normalize neden kodu/metni aynı; yeni geçmiş veya sürüm yok, komut yine kaydedilir |
| `replayed=true` | Önceki kabulün `outcome`, `status`, `version` değerleri döner; tekrar uygulama yapılmaz |

Aynı durum fakat farklı neden yeni değişiklik sayılabilir. **Replay tarihsel makbuzdur, canlı ürün durumu değildir.**
Makbuzda `changedAt`, `changedByUserId`, `published` veya `productId` yoktur; Kitchen'ın ayrıntılı durum modeli için
bu alanlar uydurulamaz. Güncel ürün görünümünün yetkili bir okuma ile nasıl sağlanacağı ayrı entegrasyon kararıdır.

V67 idempotency kapsamı `(restaurantId, commandId)`'dir. Aynı kimlik ve aynı normalize içerik ilk sonucu döndürür;
farklı içerik çakışmadır. İçerik; ürün, kaynak, hedef durum, nedenler, beklenen sürüm ve adına işlem yapılan personeli
kapsar. Reddedilen işlem kayıt bırakmaz. Güncelleme, history ve komut kaydı tek yerel transaction'dadır.
`expectedVersion` kontrolü, ürün başına `PESSIMISTIC_WRITE` kilidi ve optimistic locking korunur. Satır kilidi komutları
kilidi elde etme sırasına göre serileştirir; **sürümsüz gecikmiş eski komut daha yeni durumu ezebilir**.

### Hata ve tüketici eşlemesi

Bu tablo komut ucunun uygulanmış HTTP sözleşmesidir (`code` alanı; ayrıntı `kitchen-http-contract.md` §3).

| Senaryo | Mevcut Menu sonucu | Kitchen uyarlaması / önerilen anlam |
|---|---|---|
| Başarılı değişiklik | `APPLIED` | Onay; `outcome` ve replay bilgisi korunur |
| Etkisiz komut | `NO_CHANGE` | Başarılı fakat değişiklik yok; yeni işlemle karıştırılmaz |
| Aynı komutun tekrarı | `replayed=true`, ilk sonuç | Tarihsel makbuz; canlı durum olarak sunulmaz |
| Aynı kimlik, farklı içerik | `CommandIdConflictException` (409) | `COMMAND_CONFLICT` |
| Beklenen sürüm farklı | `ProductAvailabilityVersionConflictException` (409) | `VERSION_CONFLICT` |
| Ürün yok veya başka restoranda | `ProductNotFoundException` (404) | Aynı `PRODUCT_NOT_FOUND`; tenant bilgisi sızdırılmaz |
| Availability kaydı yok | `ProductAvailabilityMissingException` (409) | `AVAILABILITY_MISSING`; sürüm çakışması değildir |
| Geçersiz komut / eksik kapatma nedeni / aralık dışı veya tam sayı olmayan `expectedVersion` | `InvalidProductException` veya geçersiz değer (400) | `INVALID_COMMAND` |
| JSON olmayan gövde | 400 | `MALFORMED_REQUEST` (kesin ret değil) |
| Doğrulanmış çağıran yok, kimlik reddi veya **aynı imzalı isteğin ikinci kullanımı** | 401/403, işlem yapılmaz | `CALLER_REFUSED` |
| Tek kullanımlık kimlik kaydı yazılamadı | 503, işlem yapılmaz | `CALLER_CHECK_UNAVAILABLE` (sonuç belirsiz değil, uygulanmadı; yeni imzayla tekrar) |
| Servise erişilemiyor / timeout / 5xx | Kitchen adaptöründe `UNAVAILABLE` | Sonuç belirsiz; aynı `commandId` ile yeni imzalı istekle tekrar |

### Açık konular

Kitchen `expectedVersion` göndermez (K-2 açık); kapatma nedeni Menu'de zorunludur, Kitchen'da açık karardır (K-1).
Availability ile yayın/aktiflik bağımsızdır; `PRODUCT_INACTIVE` gibi ek bir ret kendiliğinden uygulanmaz. Kapalı ürün yalnız
açık bir `AVAILABLE` komutuyla açılır.

Ayrıntılı karşılaştırma, alternatifler ve açık kararlar:
[ADR-MENU-002](../../../docs/decisions/ADR-MENU-002-kitchen-availability-komutlari.md).

## Veri

`V61` kategoriler, `V62` ürünler, `V63` availability ve geçmiş, `V64` içerik metni, `V65` seçenekler, `V66` kalori/gramaj/süre
sınırları, `V67` komut kayıtları, `V68` hız sınırı sayaçları (`api_rate_limit_windows`), `V69` kullanılmış Kitchen kimlikleri
(`kitchen_used_credentials`). Menu aralığı V61–V70. `ddl-auto=validate`; uygulanmış migration
değiştirilmez.

## Yapılandırma

Standart veritabanı ENV'lerinin (`POSTGRES_*`, `DB_MENU_NAME`) ve yukarıdaki personel kimliği ayarlarının yanında Menu'ya özel
anahtarlar:

| Anahtar | Anlam |
|---|---|
| `MENU_KITCHEN_CALLER_PUBLIC_KEYS` | Tek satır JSON `{"<kid>":"<Base64 X.509 RSA açık anahtar, ≥2048 bit>"}`: Kitchen'ın isteklerini imzaladığı anahtarların **açık** yarıları. Boş = kimseye güvenilmez, her Kitchen isteği 401. Aynı `kid` iki kez yazılırsa uygulama başlamaz |
| `MENU_KITCHEN_CALLER_RESTAURANTS` | Tek satır JSON `{"<kid>":["<restoran uuid>", …]}`: anahtarın adına iş yapabileceği restoranlar. Girdisi olmayan anahtar hiçbir restoranda yetkili değildir (403); joker yoktur |
| `MENU_TRUSTED_PROXY_CIDRS` | API Gateway'in Menu'nün gördüğü adresi (virgülle adres/CIDR; sıfır önek reddedilir). `X-Forwarded-For` yalnız bağlantı bu adresten gelirse ve sağdan okunur; Menu'ye Gateway'siz gelen bağlantıda soket adresi kullanılır. Compose varsayılanı Gateway'in sabit adresi `10.213.0.10/32`; Compose dışındaki ortamda o ortamın yalnız Gateway adresi yazılmalıdır. Boş = başlık yok sayılır. **Yeni ENV, ekip onayı bekliyor** |
| `MENU_IMAGE_ALLOWED_ORIGINS` | Ürün görseli URL'sinin işaret edebileceği tam HTTPS origin'leri (virgülle). **Boş = görseller kapalı**: URL kaldırılabilir, ayarlanamaz. Geçersiz giriş uygulamayı başlatmaz ve hata iletisi anahtar adını verir (değeri vermez) |

Menu görseli indirmez, saklamaz, yönlendirmez; yalnız doğrulanmış bir referans tutar. Anahtarları `.env.example` ve `docker-compose.yml`
içinde bulabilirsiniz.

**Hız sınırı** ([ADR-MENU-011](../../../docs/decisions/ADR-MENU-011-api-hiz-siniri.md)). Bütçeler `restofy.menu.rate-limit.*`
özellikleridir (ENV değil; gerekirse `RESTOFY_MENU_RATELIMIT_…` ile ezilir). Koda gömülü varsayılan ve kapatma anahtarı yoktur: eksik veya
aralık dışı değer uygulamayı başlatmaz. Önerilen değerler `application.properties`'tedir ve ekip onayı bekler:

| Kapsam | Anahtar (sayaç konusu) | Öneri |
|---|---|---|
| Müşteri, tek istemci | `public-guest`: QR'ın doğruladığı guest kimliğinin tek yönlü özeti | 120 / 60 sn |
| Müşteri, restoran | `public-restaurant`: doğrulanmış restoran (tüm müşterileri) | 600 / 60 sn |
| Müşteri, doğrulanmamış | `public-unverified`: istemci adresi | 30 / 60 sn |
| Yönetim, kullanıcı | `admin-read` / `admin-write`: doğrulanmış kullanıcı (her rol) | 120 / 30 |
| Yönetim, restoran | `admin-restaurant-read` / `admin-restaurant-write`: **yalnız ADMIN istekleri** | 600 / 150 |
| Yönetim, doğrulanmamış | `admin-unverified`: istemci adresi | 20 |

Aşımda `429` + `Retry-After`, sayaç sayılamazsa `503` + `Retry-After` (istek geçirilmez).

## Java 25 ile test

```sh
cd backend
JAVA_HOME=<JDK 25> mvn -pl services/menu-service clean verify
```

Testler gerçek PostgreSQL 17 (Testcontainers) kullanır; JaCoCo satır kapsamı eşiği %80'dir. Docker çalışıyor olmalıdır. Test
veritabanının bağlantı sınırı sonludur ve her farklı Spring bağlamı kendi bağlantı havuzunu tutar: yeni testler mevcut bağlam
anahtarını (aynı `@Import` kümesi) paylaşmalıdır, aksi hâlde `too many clients` hatası çıkabilir.

## Bilinen sınırlar ve bekleyen bağımlılıklar

- Gerçek QR/Admin doğrulaması bu dalda yok; Kitchen → Menu servis kimliği uygulandı ama gerçek Kitchen adaptörüyle uçtan uca
  denenmedi; Menu'nun gerçek Rating bağlantısı yok (yukarıdaki tablo). D-09'un resmi onayı hocadadır.
- Personel kimliği yerel doğrulanır: hesap pasifleştirme/rol değişikliği/logout Menu'ye en çok 300 sn gecikmeyle yansır. Gerçek
  Auth'la ölçüldü: logout'tan sonra Auth eski cookie'yi hemen reddetti, Menu süre dolana kadar kabul etti. Anlık iptal yoktur
  ([ADR-MENU-005](../../../docs/decisions/ADR-MENU-005-auth-personel-kimligi.md)).
- Hız sınırı Menu'nün kendi PostgreSQL'inde sabit pencereyle tutulur ([ADR-MENU-011](../../../docs/decisions/ADR-MENU-011-api-hiz-siniri.md)); değerler ekip onayı bekler. Restoran açık/kapalı kontrolü yok (Admin yok).
- `expectedVersion` olmayan gecikmiş Kitchen komutu yeni durumu ezebilir; gerçek entegrasyonda sıralama/tazelik gerekir.
- Rating puan ölçeği (1–5) geçici bir varsayımdır; tazelik bilgisi sözleşmede yoktur.
- Seçenek fiyat farkı ürünün para birimiyle okunur; ürün para birimi değişirse aynı sayı yeni birimde okunur (belgelenmiş açık karar).
- Ürün araması için indeks yok (ölçülmedi); ürün adı sıralaması katlanmış anahtarladır, Türkçe sözlük sırasıyla birebir aynı değildir.
- Kilitler **ürün başınadır** (availability ve seçenek sınırı); servis genelinde global bir kilit yoktur.

## Kararlar

[ADR-MENU-005](../../../docs/decisions/ADR-MENU-005-auth-personel-kimligi.md) Auth personel kimliği ·
[ADR-MENU-001](../../../docs/decisions/ADR-MENU-001-musteri-menusu-guven-modeli.md) müşteri menüsü güven modeli ·
[ADR-MENU-002](../../../docs/decisions/ADR-MENU-002-kitchen-availability-komutlari.md) Kitchen komutları ·
[ADR-MENU-010](../../../docs/decisions/ADR-MENU-010-kitchen-http-uclari-ve-servis-kimligi.md) Kitchen HTTP uçları ve servis kimliği ·
[ADR-MENU-003](../../../docs/decisions/ADR-MENU-003-rating-ozeti-sozlesmesi.md) Rating özeti ·
[ADR-MENU-004](../../../docs/decisions/ADR-MENU-004-kalicilik-erisimi-ve-arama.md) kalıcılık erişimi ve arama ·
[ADR-MENU-011](../../../docs/decisions/ADR-MENU-011-api-hiz-siniri.md) API hız sınırı.
