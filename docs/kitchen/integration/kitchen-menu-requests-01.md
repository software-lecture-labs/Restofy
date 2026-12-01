# Kitchen → Menu talepleri 01 (KITCHEN-INT-04)

- **Tarih:** 29 Kasım 2026
- **Talep eden:** Kitchen (Nisa)
- **İlgili servis / sorumlu:** Menu (Merve, [`@MerveCemre`](https://github.com/MerveCemre)). Bilgi: Kerem (Auth), Alper (ortak Compose/ENV).
- **Yanıt verilen talep:** Menu'nun [KITCHEN-REQUEST-01](https://github.com/software-lecture-labs/Restofy/pull/50) belgesi (`docs/menu-service/requests/kitchen-request-01.md`, PR #50).

Bu belge Menu kodunda, testlerinde, migration'ında veya yapılandırmasında değişiklik içermez. "Öneri" diye yazılanlar onaylanmış sözleşme değildir.

## 0. Durum güncellemesi (2 Aralık 2026)

**K-1 ve K-2 kararlandı (2 Aralık 2026).**
- **K-1, UYGULANDI:** kapatmada (`OUT_OF_STOCK`, `TEMPORARILY_CLOSED`) neden kodu zorunlu; Kitchen kodsuz kapatmayı Menu'ya göndermeden `400 REASON_REQUIRED` ile reddeder ve neden uydurmaz. Açmada Menu'nun kuralı (isteğe bağlı) korunur. Menu'da değişiklik gerekmez.
- **K-2, UYGULANDI:** komutlar `expectedVersion` taşır (zorunlu); ilk sürüm Kitchen V134 ile komut kaydında saklanır ve bütün tekrarlarda korunur; aynı anahtarla farklı sürüm `409 COMMAND_ID_CONFLICT`; `VERSION_CONFLICT`'te otomatik okuma veya yeniden deneme yoktur. Açık ürünün sürümü MENU-06 ile okunur. Gerçek Menu ve Kitchen ile doğrulandı. Ayrıntı: [rehber §13.6](../entegrasyon-rehberi.md#136-bilinen-sınırlar-ve-açık-kararlar).

Merve, MENU-01–05'i [PR #50](https://github.com/software-lecture-labs/Restofy/pull/50)'de karşıladı; #50 `dev`'e birleşti (`a9bd321`). Gerçek Menu ile son deneme 2 Aralık 2026'da `dev` `bb63515` üzerinde yapıldı. Sözleşme `docs/menu-service/kitchen-http-contract.md` ve ADR-MENU-010'dadır. Kitchen adaptörü bu sözleşmeye göre yazıldı ve gerçek Menu koduyla denendi ([rehber §13](../entegrasyon-rehberi.md#13-menu-entegrasyonu-kitchen-int-04)).

| Talep | #50'deki karşılığı | Kitchen'da |
|---|---|---|
| MENU-01 komut ucu | `POST /api/v1/internal/menu/kitchen/availability-commands`; canonical v1 gövde, `200` makbuz | `HttpMenuClient` **UYGULANDI** |
| MENU-02 servis kimliği | `Authorization: Service <JWT>`, Kitchen'ın kendi anahtarı, anahtar başına restoran listesi. **Okumada personel kimliği isteğe bağlı** (tercihimiz kabul edildi) | `MenuRequestSigner` **UYGULANDI**; okumada `on_behalf_of` gönderilmez |
| MENU-03 hata kodları | `INVALID_COMMAND`, `PRODUCT_NOT_FOUND`, `COMMAND_CONFLICT`, `VERSION_CONFLICT`, `AVAILABILITY_MISSING`, `CALLER_REFUSED`; çerçeve hataları kesin olmayan, kodsuz ya da ayrı kodlu (`MALFORMED_REQUEST`, `REQUEST_TOO_LARGE`) | Durum + kod ikilisiyle eşlendi; başka her yanıt sonucu bilinmeyen |
| MENU-04 kapalı liste ucu | `GET /api/v1/internal/menu/kitchen/closed-products?status&page&size` | **UYGULANDI** |
| MENU-05 sözleşme belgesi | `kitchen-http-contract.md` | Adaptör ve testler bu belgeye göre |

Kitchen'ın `Idempotency-Key`'i gövdedeki `commandId` olarak gider; Menu bunu kalıcı idempotency kimliği olarak kullanır.

**Menu'dan yeni talep yok.** MENU-06'yı, Menu sorumlusunun yerine, bu PR'da en küçük okuma ucu olarak biz karşıladık (§2); Menu'nun gözden geçirmesi beklenir. Ortak ortamda anahtar çifti, restoran izni ve iç ağ taşıması yapılmadı.

Aşağıdaki §1–§5, 29 Kasım tarihli ilk yanıttır; durum sütunları bu güncellemeyle aşılmıştır.

## Okunan kaynakların durumu

| Kaynak | Durum (29 Kasım 2026 kontrolü) |
|---|---|
| `dev` | `9a7f560` |
| [ADR-MENU-002](../../decisions/ADR-MENU-002-kitchen-availability-komutlari.md) ve Menu README "Kitchen availability komutları" | `dev`'de. Canonical v1 istek ve makbuz alanları burada; **HTTP method/path değildir** |
| [PR #50](https://github.com/software-lecture-labs/Restofy/pull/50) (`9191871`): talep belgesi, ADR-MENU-007, `KitchenClosedProductsService` | Açık, **birleşmemiş**. HTTP ucu içermez. Güncel `dev` ile çakışmasız birleşiyor |
| [#50 yorumu](https://github.com/software-lecture-labs/Restofy/pull/50) ve [#46 yorumları](https://github.com/software-lecture-labs/Restofy/pull/46) (Kerem, 26 Kasım) | Auth merkezi servis kimliği vermiyor ve planlamıyor; her çağıran kendi anahtarıyla imzalıyor. **Kitchen → Menu biçimi Kitchen ile Menu'nun kararı**; bildirilen kullanıcı yalnız denetim bilgisidir. D-09 açık |
| [PR #49](https://github.com/software-lecture-labs/Restofy/pull/49) | Açık. Menu'nun **Order** için imzalı iç ucunu içerir; Kitchen için uç içermez |
| Diğer açık Menu PR'ları ve bütün uzak dallar | Kitchen için komut veya kapalı ürün HTTP ucu **bulunmadı** |

## 1. KITCHEN-REQUEST-01 maddelerine Kitchen yanıtı

| # | Konu | Kitchen yanıtı | Durum |
|---|---|---|---|
| 1 | Kapatma nedeni | **2 Aralık 2026: K-1 kararıyla kod zorunlu, UYGULANDI (§0).** İlk yanıt: **Değiştirilmedi.** Kitchen'da neden isteğe bağlıdır (KITCHEN-03 ürün sahibi kararı, `V85`); Menu kapatmada kod ister. Kitchen eksik nedeni **uydurmaz** (sizin (c) seçeneğiniz iki tarafta da reddedilir). Nedensiz kapatma bugün Menu kuralıyla `INVALID_COMMAND` olur ve Kitchen bunu ret olarak gösterir; ürün kapatılmış gösterilmez | Karşılandı (K-1) |
| 2 | Başarı makbuzu | (a) kabul edildi ve uygulandı: Kitchen yalnız `outcome`, `replayed`, `status`, `version` ile çalışır. `changedAt` beklemez ve uydurmaz. Kitchen'ın `confirmed_at` sütunu artık **Kitchen'ın onayı ilk kaydettiği zamandır** ve API'de gösterilmez. Menu'dan yeni alan istenmiyor | Karşılandı |
| 3 | `outcome` ve `replayed` | Porta ve personel yanıtına taşındı; `NO_CHANGE` ile replay birbirine karıştırılmaz. Eksik alanlı, negatif sürümlü veya istenen durumdan farklı makbuz **başarı sayılmaz** | Karşılandı |
| 4 | `expectedVersion` | **2 Aralık 2026: K-2 UYGULANDI (V134, MENU-06; §0).** İlk yanıt: Bugün gönderilmiyor (ADR-MENU-002 seçenek A). Göndermek, alanı Kitchen komut kaydında saklamayı gerektirir (idempotency içeriğinin parçasıdır); bu Kitchen migration'ı demektir ve Kitchen aralığı V81–V90 doludur (V90, birleşmemiş #80'de). Kalan risk sizin yazdığınız gibidir: ulaşması geciken eski bir komut yeni durumu ezebilir | Karşılandı (K-2) |
| 5 | Pasif/yayınsız ürün | (a) kabul edildi: Kitchen'daki `PRODUCT_INACTIVE` reddi kaldırıldı | Karşılandı |
| 6 | Kapalı ürün listesi | Alanlar kabul: ürün kimliği ve adı, durum, neden, `changedAt`, `changedByUserId`, availability `version`, `published`, `active`. `published` ve `active` **ham bayraktır**, yorumlanmaz; arşivli ve yayınsız kapalı ürünler listede kalır. Sıra `changedAt DESC, productId ASC`, sayfa 1–100 uyumlu. Kitchen, toplamı dolu olduğu halde boş gelen sayfayı "kapalı ürün yok" saymaz. Eksik olan yalnız HTTP ucu (MENU-04) | Kitchen tarafı hazır |
| 7 | Hata kodları | Kitchen eşlemesi hazır (aşağıda MENU-03 tablosu). Ayrık makine okunur kod gerekiyor. `AVAILABILITY_MISSING` için Kitchen'da ayrı tür açıldı | Kitchen tarafı hazır; Menu kodu bekliyor |
| 8 | Servis kimliği (D-09) | Kitchen'da imzalayıcı veya adaptör **uygulanmadı**: Menu'da doğrulayıcı ve ortak biçim yok. Öneri MENU-02'de | **Ortak karar bekliyor** |
| 9 | Belirsiz sonuç ve yeniden deneme | Yeniden denemeyi **kullanıcı**, aynı `Idempotency-Key` ve aynı içerikle yapar. Kitchen kendiliğinden tekrar denemez, arka plan işi yoktur ve komut kimliği üretmez. Zaman aşımı için ortak `REST_CLIENT_CONNECT_TIMEOUT_MS` / `REST_CLIENT_READ_TIMEOUT_MS` adaptörde kullanılacaktır | Karşılandı (adaptör kısmı MENU-01'e bağlı) |
| 10 | Saklama | Kitchen komut kayıtlarını silmez; silme veya süre sonu işi yoktur. Genel saklama politikası D-11'de açık | Yanıtlandı |
| 11 | Ret kalıcılığı | Ret o komut kimliği için kalıcıdır ve Kitchen reddedilmiş komutu Menu'ya **bir daha göndermez**: siz reddi kaydetmediğiniz için yeniden gönderilen komut sonradan uygulanabilir, Kitchen ise "reddedildi" gösterirdi. Kural gevşerse personel **yeni** anahtarla yeni karar verir. Aynı komutun paralel bir denemesinden onay gelirse onay esas alınır | Karşılandı |
| 12 | Sürümleme ve sözleşme yeri | `v1`; sözleşmenin yeri Menu README. Kitchen tanımadığı `outcome`/durum değerini veya eksik alanı sonucu bilinmeyen sayar. HTTP biçimi aynı belgeye eklenmeli (MENU-05) | Yanıtlandı |

## 2. Menu'dan ihtiyaçlar (tek liste)

Menu'da bugün zaten karşılananlar (komut işleyicisi, kalıcı idempotency, replay, sürüm kontrolü, tenant kontrolü, `NO_CHANGE`, kapalı ürün sorgusunun servis katmanı) yeniden istenmiyor. Aşağıdakiler olmadan Kitchen'da gerçek adaptör yazılamaz: yazmak yol, header ve hata kodu tahmin etmek olurdu.

### MENU-01 — Komut için HTTP ucu

- **Mevcut:** `KitchenAvailabilityCommandService` hazır; HTTP ucu yok.
- **İstenen:** Gateway'in yönlendirmediği iç bir yol (ADR-MENU-002 `/internal/v1/...` öneriyor; #49'daki Order ucu `/api/v1/internal/menu/...` kullanıyor — yol sizin kararınız). İstek ve yanıt canonical v1 alanları; JSON adları ve başarı durum kodu belgelensin.
- **Gerekçe:** Kitchen'ın `MenuAvailabilityPort` adaptörünün tek eksiği taşımadır.
- **Kabul:** Başarı yanıtı yalnız işlem commit edildikten sonra döner; gövde dört alanı da taşır; aynı `commandId` ve içerik `replayed=true` döner; 3xx kullanılmaz.

### MENU-02 — Servis kimliği doğrulaması

- **Mevcut:** `DenyAllKitchenCallerProvider`; her komut ve sorgu 401. D-09 açık.
- **İstenen:** Kitchen için doğrulayıcı ve hangi bilgilerin imzalanacağı. **Öneri:** #49'daki Order doğrulayıcınızın kalıbı (`Authorization: Service <jwt>`, RS256 ve `kid`, tek `aud`, en çok 30 sn, `method`/`target`/`body_sha256`/`restaurant_id`, anahtar başına izinli restoran listesi, yalnız HTTPS ya da ADR-ORTAK-001 kuralı), Kitchen'a ait `iss`/`sub`/`scope` ve anahtarlarla. `TrustedKitchenCaller.onBehalfOfUserId` için personel kimliğinin hangi imzalı claim ile taşınacağını belirleyin.
- **Önemli:** `KitchenClosedProductsService` da `TrustedKitchenCaller` istiyor, yani **okumada da personel kimliği** zorunlu; Kitchen'ın kapalı liste sorgusu bugün personel taşımıyor. Lütfen ya okumada kullanıcıyı zorunlu tutmayın (tercihimiz) ya da zorunlu olduğunu belirtin; ikinci durumda Kitchen sorguya personeli ekleyecek ve bu okumanın Auth teyidi gerektirip gerektirmediğini yeniden değerlendirecek.
- **Gerekçe:** Güvenilir çağıran olmadan uç açılamaz; kendi başımıza güven modeli kurmuyoruz.
- **Kabul:** Anahtar tanımsızken her istek reddedilir; yanlış imza, audience, restoran, yol veya gövde özeti reddedilir; kimlik reddi komut reddinden ayrı bir yanıt olur; açık anahtar yalnız Menu'ya verilir. İki tarafta da yeni ENV'ler `docs/SECURITY.md` gereği ayrıca onaylanır.

### MENU-03 — Makine okunur, ayrık hata kodları

- **Mevcut:** `ApiExceptionHandler` komut kimliği çakışması, sürüm çakışması ve availability kaydı yokluğunu aynı `409 "Conflict"` ile döner.
- **İstenen:** Aşağıdaki her satır için gövdede ayrı ve sabit bir kod (adları siz belirleyin).

| Menu sonucu | Kitchen karşılığı | Komut için |
|---|---|---|
| `CommandIdConflictException` | `COMMAND_CONFLICT` | kesin ret |
| `ProductAvailabilityVersionConflictException` | `VERSION_CONFLICT` | kesin ret |
| `ProductAvailabilityMissingException` | `AVAILABILITY_MISSING` | kesin ret |
| `ProductNotFoundException` | `PRODUCT_NOT_FOUND` | kesin ret |
| `InvalidProductException` | `INVALID_COMMAND` | kesin ret |
| Kimlik veya yetki reddi | `CALLER_REFUSED` | hüküm değil; aynı anahtar sonra yeniden denenebilir |
| 5xx, zaman aşımı, okunamayan yanıt | `UNAVAILABLE` | sonuç bilinmiyor |

- **Gerekçe:** Kesin reddi belirsiz sonuçtan ayıramazsak ya uygulanmış bir komutu "reddedildi" gösteririz ya da reddi sonsuza kadar tekrar deneriz.
- **Kabul:** Kesin ret kodları yalnız hiçbir şey kaydedilmeden (işlem geri alınarak) döner; çerçeve düzeyindeki hatalar (ör. gövde okunamaması) bu kodları taşımaz.

### MENU-04 — Kapalı ürünler için HTTP ucu

- **Mevcut:** #50'de `KitchenClosedProductsService` (birleşmemiş); HTTP ucu yok.
- **İstenen:** #50'nin birleşmesi ve bu servis için MENU-01/02 ile aynı güvenlikte okuma ucu; `KitchenClosedProduct` alanları ve `totalElements`, durum süzgeci ve sayfalama parametrelerinin adları belgelensin.
- **Gerekçe:** `GET /api/v1/kitchen/products/closed` bugün yalnız `MENU_NOT_INTEGRATED` dönebiliyor.
- **Kabul:** Yalnız imzalı çağıranın restoranı; `AVAILABLE` listelenmez; sayfa ve toplam aynı anlık görüntüden; erişilemezlik asla boş liste olarak dönmez.

### MENU-05 — Sözleşme belgesi

- **İstenen:** MENU-01–04'ün yol, header, JSON, durum kodu ve hata kodlarıyla Menu README'ye eklenmesi.
- **Kabul:** Kitchen adaptörü yalnız bu belgeye bakılarak yazılabilir ve yerel bir test sunucusuyla doğrulanabilir.

### MENU-06 — Açık ürünün availability sürümü (K-2 için, 2 Aralık 2026) — KARŞILANDI (bu PR)

- **Mevcut:** Kitchen'ın okuyabildiği tek liste kapalı ürünlerdir (`AVAILABLE` listelenemez). Menu'nun personel ürün okumaları yalnız ADMIN'e açık. Mutfak personeli açık bir ürünü kapatırken göndereceği `expectedVersion`'ı hiçbir yerden okuyamıyor.
- **İstenen:** Kitchen'ın imzalı kimliğiyle, aynı restoran kapsamında açık ürünlerin availability sürümünü okuyabileceği bir yol (biçim Menu'nun kararı). Kitchen sürümü tahmin etmez.
- **Karşılığı (bu PR):** `GET /api/v1/internal/menu/kitchen/product-availability?productId=…` → `{productId, status, version}`; mevcut Kitchen imzası ve restoran kapsamı, ayrı scope `menu:product-availability-read`; `404 PRODUCT_NOT_FOUND`, `409 AVAILABILITY_MISSING`, `400 INVALID_QUERY`. Sözleşme `docs/menu-service/kitchen-http-contract.md` §4a. Menu'nun başka ucu, yetkisi, yapılandırması ve migration'ı değişmedi.

## 3. Ürün ve ekip kararı bekleyenler (yalnız Menu veremez)

- **K-1 — Kapatma nedeni (ürün sahibi). 2 Aralık 2026: (b) seçildi ve uygulandı.** (a) Menu nedeni isteğe bağlı yapar (Menu migration'ı ve iki veritabanı kısıtı) ya da (b) Kitchen kapatmada kodu zorunlu yapar (KITCHEN-03 kararı geri alınır; `docs/requirements.md` F-KT-03 "neden/zaman" der, `docs/database.md` kapalı durumda nedeni zorunlu önerir). Karar verilene kadar nedensiz kapatma **çalışmaz**.
- **K-2 — Sıra ve tazelik (Kitchen + Menu + ekip). 2 Aralık 2026: gönderilmesine karar verildi ve uygulandı (Kitchen V134, MENU-06).** `expectedVersion` zorunlu mu olacak? Evetse: açık (`AVAILABLE`) ürünün sürümünü Kitchen'ın nereden okuyacağı belirlenmeli ve Kitchen'a yeni bir migration aralığı verilmeli.
- **Ortak ortam (Alper).** Servis anahtarları, Compose/ENV ve iç ağda TLS ya da ADR-ORTAK-001 istisnasının Menu'nun gelen uçları için nasıl uygulanacağı.

## 4. Doğrulama sınırı

Kitchen'ın davranışı yerel testlerle ve geçici bir ortamda **gerçek Menu komut işleyicisi ile #50'deki kapalı ürün servisine** karşı denendi. O denemede iki uygulama ayrı süreçlerde ve ayrı veritabanlarında çalıştı; aradaki HTTP, Menu'daki çağıran kimliği, hata kodları, Auth oturum teyidi ve ürün verisi **yalnız teste ait karşılıklardı** ve depoya girmedi. Bu deneme gelecekteki HTTP sözleşmesini, servis kimliğini veya ortak ortamı doğrulamaz. Ayrıntı: [entegrasyon rehberi §13](../entegrasyon-rehberi.md#13-menu-entegrasyonu-kitchen-int-04).

## 5. Menu PR'ı geldiğinde Kitchen'ın yapacakları

**30 Kasım 2026: yapıldı** (rehber §13). İki yeni ENV eklendi: `KITCHEN_MENU_CALLER_KEY_ID`, `KITCHEN_MENU_CALLER_PRIVATE_KEY`. `.env.example` ve Compose'da boştur, yani adaptör varsayılan olarak kapalıdır; ortak ortam değerleri henüz verilmedi. İlk plan şuydu: Spring `RestClient` adaptörü (iki port), MENU-02'deki biçimde istek imzalama, onaylanırsa yeni Kitchen ENV'leri, yerel HTTP test sunucusuyla taşıma testleri (zaman aşımı, 5xx, eksik/bozuk gövde, yönlendirmenin izlenmemesi, token'ın loglanmaması) ve PR'ınız geçici, izole ortamda gerçek Menu ile uçtan uca doğrulama.
