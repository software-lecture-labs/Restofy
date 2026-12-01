# QR Service — Entegrasyon Rehberi

**Güncelleme:** 31 Ekim 2026. **Kapsam:** QR-01–QR-04 ve [ADR-QR-001/A](../decisions/ADR-QR-001-masa-kapanisi-ve-siparis-koordinasyonu.md) doğrultusunda yenilenen QR kodu.

QR masa, QR kimliği ve main/guest oturumlarının sahibidir. Sipariş kabulü/iş durumu Order'da, mali doğruluk Payment'ta kalır. QR ayrıntılı sipariş/ödeme defteri tutmaz. Bu rehber Java sınırlarını açıklar; çalışan karşı-servis endpoint'i, broker veya gerçek servisler arası entegrasyon ilan etmez. Servisler QR domain/JPA sınıflarını import etmez veya QR DB'sine bağlanmaz.

## 1. Teslim kapsamı ve gerçek durum

| Alan | Uygulanan QR davranışı |
| --- | --- |
| QR-01 | Tenant kapsamında masa CRUD, aktiflik/doluluk ayrımı, filtre/sayfalama ve optimistic version |
| QR-02 | Rastgele QR kimliği, digest + AES-GCM şifreli içerik, rotate/aktiflik/silme, metadata, PNG görüntüleme/indirme |
| QR-03 | QR doğrulama, tek açık main, her kabul edilen taramada ayrı guest/token/event, tutarlı yerel istatistik |
| QR-04 / A | Bağımsız guest/main idle; Order kaynaklı koruma; kalıcı otomatik ve staff isteğiyle normal kapanış/idle; kayıp yanıt uzlaştırması; ayrı yetkili temizlendi |

**IMPLEMENTED:** QR tarafındaki A koordinatörü, kısa yerel transaction'lar, değişmez işlem/sonuç kaydı, bounded retry işi, yeni V29/V30 ve PostgreSQL testleri. Eski `OrderAdmissionService`, `OrderBusinessOutcomeService` ve sipariş/finans tabloları kaldırıldı. Personel kapanış komutu 31 Ekim K11 kararıyla güvenli Order protokolüne bağlı biçimde geri eklendi.

**NOT IMPLEMENTED:** Gerçek Auth üyelik/rol ve servis kimliği adaptörleri; Order → Payment sorgusu ve gerçek QR/Order transport'u; frontend aktivitesi/guest taşıması ve downstream bildirimleri; K12 yönetici force-rotate/kurtarma API'si ve paneli. Order PR #13 fd4e7a9'da gate, order-state, izin yenileme/geri çekme ve K13 sapma kaydı vardır; QR yerel sonuç işlemesi buna uyarlandı, gerçek bağlantı/E2E yoktur.

**NOT VERIFIED:** Gerçek Auth → Gateway → QR → Order → Payment başarı/yarış E2E, çoklu gerçek Order instance gate'i, gerçek ödeme ve mobil kamera. Testlerde PostgreSQL/Flyway gerçektir; Order otoritesi test double'ıdır.

Health dışındaki HTTP iş API'leri **denyAll** kalır. Auth'ı başlatmak veya rol/restoran header'ı göndermek erişimi açmaz. `OrderSessionAccess.inspect` varsayılan `UNKNOWN`; diğer kaynak metotları unavailable döner. Dolayısıyla çalışan job'lar henüz gerçek siparişsizliği/ödemeyi doğrulayıp masa kapatamaz.

Normatif kaynaklar: [güvenlik](../SECURITY.md), [gereksinimler](../requirements.md), [mimari](../architecture.md), [veri modeli](../database.md), [ER](../er-diagram.md), [yerleşim](../folder-structure.md), [migration aralıkları](../decisions/migrations.md), [web kuralları](../web-rules.md). Eski analizlerin tarihli tespitleri güncel kod yerine geçmez.

## 2. Gerçek HTTP envanteri

Önek **`/api/v1/qr`**; aşağıdaki yollar buna göredir. Gateway'de bu önek için Web MVC route mevcut, path korunur. Route varlığı authentication/authorization veya iş akışının açık olduğu anlamına gelmez. Personel izin matrisi Auth ekibiyle kesinleşecek; “yönetim” burada mevcut kapalı `TableManagementAccess` sınırını ifade eder. Müşteri uçları (`POST /validate`, `POST /table-sessions/open`, `POST /guest-sessions/activity`, `GET /guest-sessions/csrf`) ADR-QR-002 K3–K7 kanıtları ve hız sınırlarıyla açıktır (26 Kasım 2026); diğer iş endpoint'leri personel/servis kimliği ister.

| Method | Yol | Tasarlanan kapsam / istek | Uygulanan başarı sözleşmesi |
|---|---|---|---|
| POST | `/tables` | Yönetim; CreateTableRequest | 201 TableResponse + Location |
| PUT | `/tables/{id}` | Yönetim; UpdateTableRequest | 200 TableResponse |
| PATCH | `/tables/{id}/active` | Yönetim; ChangeTableActiveRequest | 200 TableResponse |
| DELETE | `/tables/{id}?version=…` | Yönetim; masayı arşivler, version query zorunlu | 204, body yok |
| GET | `/tables/{id}` | Yönetim; tenant kapsamlama | 200 TableResponse |
| GET | `/tables` | Yönetim; filtre/page/sort query | 200 TablePageResponse |
| POST | `/tables/{tableId}/qr-codes` | Yönetim; body yok | 201 CreatedQrCodeResponse |
| POST | `/tables/{tableId}/qr-codes/{qrId}/rotate` | Yönetim; QrCodeVersionRequest | 201 CreatedQrCodeResponse |
| PATCH | `/tables/{tableId}/qr-codes/{qrId}/active` | Yönetim; ChangeQrCodeActiveRequest | 200 QrCodeResponse |
| DELETE | `/tables/{tableId}/qr-codes/{qrId}?version=…` | Yönetim; version query zorunlu | 204, body yok |
| GET | `/tables/{tableId}/qr-codes` | Yönetim; page/size | 200 QrCodePageResponse |
| GET | `/tables/{tableId}/qr-codes/{qrId}` | Yönetim; metadata | 200 QrCodeResponse |
| GET | `/tables/{tableId}/qr-codes/{qrId}/image` | Yönetim; görsel | 200 image/png, inline |
| GET | `/tables/{tableId}/qr-codes/{qrId}/download` | Yönetim; aynı görsel | 200 image/png, attachment |
| POST | `/validate` | İncelenecek müşteri scan erişimi; ValidateQrCodeRequest | 200 ValidatedQrCodeResponse; oturum açmaz |
| POST | `/table-sessions/open` | İncelenecek müşteri scan erişimi; ValidateQrCodeRequest | Her kabulde 201 OpenedGuestSessionResponse |
| POST | `/guest-sessions/activity` | Aynı guest/masa bağlamı; GuestActivityRequest | 200 GuestActivityResponse |
| GET | `/tables/{id}/session-statistics` | Yönetim | 200 TableSessionStatisticsResponse |
| POST | `/table-sessions/{sessionId}/close` | Doğrulanmış WAITER/ADMIN; StaffCloseRequest + Idempotency-Key | 200 CLOSED / 202 CLOSING, StaffClosureResponse |
| GET | `/table-sessions/{sessionId}/close-commands/{commandId}?tableId=…` | Aynı tenant staff; salt okuma | 200 StaffClosureResponse |
| POST | `/table-sessions/{sessionId}/cleaned` | Aynı restoran doğrulanmış WAITER/ADMIN; SessionLifecycleRequest | 200 SessionLifecycleResponse |

**Bu önek altında 21 iş method/path'i vardır.** Personel normal close ve close-commands status metotları geri eklendi. Ayrıca Gateway dışı iki internal staff-delegasyon metodu aşağıda belirtilir; toplam 23 iş method/path'i vardır. Otomatik kapanış public HTTP komutu değildir. `/actuator/health` önek dışında public 200'dür, ayrıntıları açmaz. Swagger/OpenAPI dev ayarı olsa bile HTTP yetkisi otomatik açılmaz; anonim `/v3/api-docs` isteğinin 401 dönmesi güvenlik testinde doğrulanır. Yukarıdaki 200/201/202/204 uygulanan controller sözleşmesidir; gerçek kimlikli HTTP başarı E2E'si değildir.

Bütün iş JSON yanıtları `Cache-Control: no-store`. PNG 512×512; `Content-Disposition` adı `qr-{qrId}.png`, nosniff, noindex/nofollow/noarchive ve no-referrer header'ları mevcut. Metadata liste/detayı digest, şifreli payload veya ham token döndürmez. INACTIVE QR/masa görseli basılabilir; bu, tarama yetkisi sağlamaz. REVOKED görseli 409 olur.

### Ağ adresleri ve istemci kurulumu

`.env.example` içindeki örnek topoloji aşağıdadır; gerçek ortam portları ENV ile değişebilir:

| İstemci | Base adres | Kullanım |
| --- | --- | --- |
| Tarayıcı / host uygulaması | `http://localhost:5050/api/v1/qr` | Gateway üzerinden dış istek; üretimde onaylanmış HTTPS edge adresi kullanılır |
| Aynı Compose ağındaki servis | `QR_SERVICE_URL=http://qr-service:8080` | Base URI'ye `/api/v1/qr/...` yolu eklenir; servis kimliği ayrıca gerekir |
| Yerel tanılama | `http://127.0.0.1:5056` | QR host portu; doğrudan erişim QR yetki kontrolünü atlamaz |

Docker içindeki `localhost`, QR container'ını değil çağıran container'ı gösterir. Servis URL'sinin ENV'de bulunması gerçek bir HTTP istemcisi veya servis güveni kurulduğu anlamına gelmez. İlgili servisin kendi infrastructure/client katmanında Spring `RestClient` ve sürümlü DTO'lar kullanılmalı; başka servisin JPA/domain sınıfları paylaşılmamalıdır.

Mevcut `REST_CLIENT_CONNECT_TIMEOUT_MS` / `REST_CLIENT_READ_TIMEOUT_MS` sözleşmesinden yararlanın; örnekte 3000/5000 ms vardır. Bunların bütün QR/karşı-servis çağrılarına otomatik uygulandığını varsaymayın; mevcut istemci yapılandırması ve testleri kontrol edilmelidir. HTTP timeout'ı işlem başarısızlığına dair kesin kanıt değildir. Özellikle create/rotate/open/lifecycle komutlarına genel otomatik POST retry eklemeyin; işlem türünün uzlaştırma ve tekrar güvenliği kuralını uygulayın.

Guest doğrulama ve Order lifecycle Java sınırları için gerçek transport hâlâ yoktur. Waiter kapanışı için `/api/v1/internal/tables/{tableId}/sessions/{sessionId}/close` POST ve `/close-commands/{commandId}?restaurantId=…` GET controller'ları eklendi. Bu iki yol artık yalnız `qr-order-inbound` profilinde açılır: kapatma komutu (POST) `qr:session-close` servis kimliği + `X-Restofy-Staff-Delegation` delegasyonuyla, durum okuması (GET) yalnız `qr:session-close` servis kimliğiyle (aşağıdaki "Waiter oturum kapatma" maddesi); delegasyon olmadan WaiterLifecycleAccess olumlu sonuç vermez. İncelenen Waiter'ın `/internal/v1` taslak prefix'i client tarafında canonical `/api/v1/internal` yoluna geçirilmelidir; prefix ve servis güveni karşı servis sahibiyle teyit edilmeden gerçek entegrasyon tamamlanmış sayılmaz.

## 3. Request ve response şekilleri

### Validation

| DTO / query | Alanlar ve gerçek sınırlar |
|---|---|
| CreateTableRequest | `tableNumber`: zorunlu, blank olamaz, en fazla 40; `displayName`: opsiyonel/en fazla 120; `capacity`: opsiyonel/pozitif integer |
| UpdateTableRequest | Aynı alanlar + zorunlu nonnegative `version`; **PUT tam değiştirmedir**, eksik displayName/capacity temizlenir |
| ChangeTableActiveRequest / ChangeQrCodeActiveRequest | Zorunlu boolean `isActive`, zorunlu nonnegative `version` |
| QrCodeVersionRequest | Zorunlu nonnegative `version`; rotate body'de, delete query'de |
| ValidateQrCodeRequest | Yalnız `qrToken`: 43 URL-safe karakter `[A-Za-z0-9_-]` |
| GuestActivityRequest | Aynı biçimde `guestToken` + zorunlu UUID restaurantId/tableSessionId/guestSessionId; bu ID'ler doğrulanacak beklentidir, yetki değildir |
| StaffCloseRequest | commandId, restaurantId, tableId, tableSessionId, nonnegative expectedVersion, requestedByUserId, requestedAt zorunlu; reason opsiyonel düz string ≤300, kontrol karakteri yok. Idempotency-Key UUID'si commandId ile eşleşmeli; path/body hedefi aynı olmalı |
| SessionLifecycleRequest | `version`: zorunlu/nonnegative; cleaned için tableVersion |
| GET tables | isActive yalnız `true/false`; operationalStatus enum; page 0..10000, size 1..100; varsayılan 0/20; sort `tableNumber/createdAt/updatedAt`, direction `asc/desc` |
| GET QR list | page 0..10000, size 1..100, varsayılan 0/20; sıralama issuedAt DESC, id DESC |

İş alanında numara trim edilir; restoran+numara unique'dir. Case-insensitive numara politikası eklenmedi. Unknown JSON alanları uygulama ayarıyla reddedilir; DTO'ya `role`, `paymentSucceeded`, beklenmeyen restaurantId veya operationalStatus eklemek yetki kazandırmaz. UUID/enum/body parse ve Jakarta validation hataları kontrollü 400'dür.

### Örnekler (temsili değerler, gerçek sır/veri değildir)

Masa oluştur:

```json
{"tableNumber":"12","displayName":"Bahçe 12","capacity":4}
```

TableResponse:

```json
{"id":"00000000-0000-0000-0000-000000000012","restaurantId":"00000000-0000-0000-0000-000000000001","tableNumber":"12","displayName":"Bahçe 12","capacity":4,"operationalStatus":"AVAILABLE","isActive":true,"version":0,"createdAt":"2026-10-20T00:00:00Z","updatedAt":"2026-10-20T00:00:00Z"}
```

PUT: `{"tableNumber":"12","version":0}` displayName/capacity'yi NULL yapar. PATCH active: `{"isActive":false,"version":0}`. Rotate ve lifecycle: `{"version":0}`; masa ve QR delete: `?version=0`.

Masa DELETE'i arşivlemedir: QR'ları iptal eder, numarayı serbest bırakır, geçmişi korur. Açık veya kapanmakta olan oturum, OCCUPIED/CLEANING masa ve eski version 409; bulunmayan, başka restorana ait veya zaten arşivli masa 404 döner. Arşivli masa iç masa listesinde (`Waiter`) yer almaz; iç tekil okuma `active=false` ile yanıt vermeye devam eder.

Scan body: `{"qrToken":"<gerçek-43-karakter-token>"}`. Activity body:

```json
{"guestToken":"<gerçek-43-karakter-token>","restaurantId":"00000000-0000-0000-0000-000000000001","tableSessionId":"00000000-0000-0000-0000-000000000002","guestSessionId":"00000000-0000-0000-0000-000000000003"}
```

`<…>` yer tutucuları literal gönderilmez; biçim doğrulamasından geçmez. Ham QR/guest tokenını loga, analytics'e veya kalıcı JS store'a koyma. Müşteri sayfasının guest taşıma/yeniden yükleme sözleşmesi henüz onaylanıp uygulanmadı.

OpenedGuestSessionResponse şekli:

```json
{"tableSession":{"id":"00000000-0000-0000-0000-000000000002","restaurantId":"00000000-0000-0000-0000-000000000001","tableId":"00000000-0000-0000-0000-000000000012","status":"OPEN","version":0,"openedAt":"2026-10-20T00:00:00Z","lastActivityAt":"2026-10-20T00:00:00Z","idleExpiresAt":"2026-10-20T00:15:00Z","orderProtected":false},"guestSession":{"id":"00000000-0000-0000-0000-000000000003","restaurantId":"00000000-0000-0000-0000-000000000001","tableSessionId":"00000000-0000-0000-0000-000000000002","status":"ACTIVE","version":0,"joinedAt":"2026-10-20T00:00:00Z","lastActivityAt":"2026-10-20T00:00:00Z","expiresAt":"2026-10-20T00:15:00Z","orderProtected":false},"guestToken":"<yalnız-ilk-yanıtta-dönen-token>"}
```

Temizlendi yanıtı aynı metadata biçimini kullanır. Otomatik kapanışta `closedByUserId` NULL'dır; sahte personel üretilmez. Aşağıdaki kapanmış oturum için cleaned isteğinde güncel **7** tableVersion kullanılır:

```json
{"sessionId":"00000000-0000-0000-0000-000000000002","tableId":"00000000-0000-0000-0000-000000000012","status":"CLOSED","version":4,"closingAt":"2026-10-20T00:20:00Z","closedAt":"2026-10-20T00:20:00Z","closedByUserId":null,"tableStatus":"CLEANING","tableVersion":7}
```

Diğer response alanları (Java record isimleri gerçek DTO'lardır):

| DTO | Alanlar |
|---|---|
| TablePageResponse | **content**, page, size, totalElements, totalPages |
| QrCodePageResponse | **items**, page, size, totalElements, totalPages (masa listesinden farklı anahtar) |
| CreatedQrCodeResponse | id, restaurantId, tableId, status, version, issuedAt, expiresAt, **qrToken** |
| QrCodeResponse | id, restaurantId, tableId, status, version, issuedAt, revokedAt, expiresAt |
| ValidatedQrCodeResponse | qrId, restaurantId, tableId, tableNumber, displayName, checkedAt; doğrulama snapshot'ı, yetki değil |
| GuestActivityResponse | restaurantId, tableSessionId, guestSessionId, mainVersion, guestVersion, lastActivityAt, mainIdleExpiresAt, guestExpiresAt, mainOrderProtected, guestOrderProtected |
| TableSessionStatisticsResponse | restaurantId, tableId, liveSessionId, liveSessionStatus, activeGuestCount, sessionAcceptedScanCount, tableAcceptedScanCount, checkedAt |

Ham guest tokenı yalnız yeni guest yanıtında döner; DB'de SHA-256 digest bulunur. QR ise digest + AES-GCM şifreli içerikle korunur; aynı QR ileride görsel olarak tekrar alınabilir. QR metadata token kurtarma API'si değildir. Kaybolan QR create/rotate yanıtından sonra önce metadata okunur; kör yeni rotate yapılmaz.

### Hata sözleşmesi

ProblemDetail `status/detail/title` temel sözleşmesi; iç SQL/token/stack trace açılmaz. 400 validation/parse; 401 doğrulanmış kimlik yok; 403 yetki/CSRF; 404 yok/yabancı tenant/uygunsuz QR veya guest; 409 duplicate/stale version/uygunsuz lifecycle/FK veya kapanış koşulu; 503 yapılandırılmamış QR görsel adresi veya eksik gerçek kapanış kanıtı. Genel beklenmeyen hata güvenli 500'dür. Şu an canlı business yazmaları CSRF'siz 403, protected GET'ler anonim 401; varsayılan ADMIN/WAITER rolü de izin sağlamaz. 429 + `Retry-After` hız sınırı aşımıdır; sayaç deposu kullanılamazsa 503 döner (fail closed).

### Hız sınırları (ADR-QR-002 K7)

Sayılar ve tasarım [ADR-QR-002 K7 uygulama notu](../decisions/ADR-QR-002-security.md)'ndadır. Özet: validate QR başına 60/dk; open masa başına 20/10 dk; ana oturumda en çok 20 aktif guest; activity ve csrf doğrulanmış guest başına 30/dk; personel restoran + kullanıcı başına okuma 300/dk, yazma 60/dk. İstemci `429` aldığında `Retry-After` saniyesi kadar beklemeli, otomatik sıkı yeniden deneme yapmamalıdır. Adres başına yalnız başarısız denemeler sayılır: bulunamayan QR kodu veya guest credential'ı; validate 30/dk, open 10/10 dk, activity + csrf ortak 30/dk. Aynı restoran Wi-Fi'sindeki gerçek müşteriler bu bütçeyi harcamaz. Bütçe dolsa da istek aranır: geçerli QR ve guest normal yanıt, kullanılamaz olan `404` alır; yalnız bilinmeyen credential `429` alır, böylece aynı ağdaki biri yeni müşterileri bekletemez. Adres başına limitler yalnız `QR_TRUSTED_PROXY_CIDRS` Gateway'i içerdiğinde çalışır; compose varsayılanı `10.213.0.10/32`. Sayaçlar QR veritabanındaki `rate_limits` tablosundadır (V129). Gateway'de henüz genel limit yoktur; bütün servisler tamamlandıktan sonra eklenecek.

## 4. Durumlar, süreler ve veri sahipliği

QR'ın yerel zinciri: `dining_tables → qr_codes/table_sessions → guest_sessions/qr_scan_events/session_transition_operations`. Tenant kapsamlı yerel FK'ler vardır; Order/Payment/Auth DB'sine FK veya JOIN yoktur.

| Eksen | Güncel davranış |
| --- | --- |
| Masa | İlk main ile AVAILABLE → OCCUPIED; normal otomatik kapanışla CLEANING; ayrı yetkili temizlendi ile AVAILABLE. Güvenli siparişsiz idle doğrudan AVAILABLE |
| QR | ACTIVE/INACTIVE/REVOKED; masa başına tek ACTIVE. Rotate eski kimliği revoke eder. Referanslı silme 409 |
| Main | OPEN → CLOSING, kaynakla koordinasyon, sonra CLOSED/EXPIRED; kesin kaynak abort'uyla OPEN. Aynı masa için tek OPEN/CLOSING |
| Guest | Her kabul edilen scan ayrı ACTIVE guest. Normal kapanış ENDED, idle EXPIRED. Kimlik/scan sayısı tekil insan sayısı değildir |
| Yerel operasyon | REQUESTED → APPLIED → COMPLETED veya REQUESTED → ABORTING → ABORTED. Sonuç ve komut değişmez; ödeme durumları saklanmaz |

Siparişsiz guest kendi son gerçek aktivitesinden 15 dakika kullanılır; main herhangi bir geçerli scan/aktiviteyle yenilenir. Bir telefon diğer guest'in süresini yenilemez. Okuma, token doğrulama, polling ve arka plan sekmesi aktivite sayılmaz. Order'ın başarılı anlamlı sepet değişikliği ve frontend'in gerçek menü etkileşimi entegrasyonda ayrı bildirilir; bağlantıları henüz yoktur.

Order'ın güvenilir kapsamı kabul edilmiş sipariş sahibi guest'leri ve main'i korur. UNKNOWN veya süresi geçmiş kaynak sonucu fiziksel expiry izni değildir. Süresi dolmuş credential'ın kullanımı ile DB satırlarının job tarafından sonlandırılması farklıdır.

Güvenli son tam iptalde ilgili guest, bütün siparişler güvenli iptalse main için `max(lastActivityAt, doğrulanmışİptalAt)+15 dakika` kullanılır. Gecikmiş mesaj alındığı andan yeni süre başlatmaz; terminal guest canlanmaz. Payment belirsizliği veya bekleyen iade güvenli iptal değildir.

Normal kapanış için bütün gerçek siparişler tamamlanmış ve mali açıdan uygun olmalıdır. Ödenmemiş COMPLETED veya ödenmiş ama hazırlanan sipariş kapanışı engeller. Hiç sipariş vermemiş guest için ödeme aranmaz; kapanışta o da main ile sonlanır. Otomatik kapanışın yanında aynı koşullara bağlı doğrulanmış WAITER/ADMIN isteği de desteklenir. Personel paid/force beyanı yetki veya mali kanıt değildir; temizlik ayrı işlemdir.

## 5. Bağlanacak kapalı güven sınırları

| Sınır | Mevcut davranış | Gerçek entegrasyon yükümlülüğü |
| --- | --- | --- |
| TableManagementAccess | Authentication exception | Personel kimliği, güncel tenant üyeliği ve yönetim izni |
| SessionLifecycleAccess | Authentication exception | Normal close/status ve temizlendi için doğrulanmış aynı-restoran WAITER/ADMIN/userId |
| WaiterLifecycleAccess | Authentication exception | Doğrulanmış Waiter servis kimliği VE aktif aynı-restoran staff delegasyonu; body/header beyanı değil |
| GuestSessionValidationService | Yerel token digest'i + main/guest/masa/süre doğrulaması | Servis kimliği doğrulanmış Order taşıması; tokenı güvenli taşıma |
| OrderSessionAccess.inspect | UNKNOWN | Bütün tenant/main kapsamı, korunan guest'ler, güvenli iptal anları ve tazelik |
| prepare/status/acknowledge/abort | Unavailable | Aynı kalıcı komuta bağlı, doğrulanmış Order/Payment kaynak sonucu |

Sabit tenant, test mock'u veya `permitAll` gerçek entegrasyon değildir. Client restaurantId/role beyanı yetki sayılmaz. Guest credential'ı başka guest veya personel erişimi vermez. Ham QR/guest tokenları log/olay/analytics'e konmaz; tarayıcı localStorage/sessionStorage/IndexedDB'de tutulmaz. Servis güveni ve güvenli tarayıcı taşıması ayrıca uygulanıp doğrulanmalıdır.

## 6. Order/Payment ile A sözleşmesi

**Bunlar Java sözleşmeleridir; yeni iç HTTP endpoint'leri açılmadı.** Order kendi infrastructure/client katmanında sürümlü wire DTO ve `RestClient` adaptörü geliştirmelidir. QR'ın sınıfları ortak domain kütüphanesine dönüştürülmez. Ağ endpoint yolu, servis credential'ı ve izin matrisi ayrı entegrasyon PR'ında kesinleştirilir.

### Guest bağlamı

`GuestSessionValidationService.validate(guestToken)` → restaurantId, tableId, tableSessionId, guestSessionId, checkedAt.

QR token digest'inden gerçek bağlamı çözer; aktif masa/OCCUPIED, OPEN main, ACTIVE guest ve süre/Order koruması birlikte kontrol edilir. Token + beklenen ID overload'u da vardır; beyan edilen ID'ler yalnız eşleşme beklentisidir. CLOSING/terminal main veya başka guest/tenant reddedilir. Doğrulama aktivite yazmaz ve sonraki checkout commit'i için kalıcı izin değildir. Order'ın kendi kapanış gate kontrolü yine zorunludur.

### Okuma sonucu — OrderSessionState

`inspect(restaurantId, tableSessionId)` şu minimal bilgiyi sağlar:

| Alan | Anlam |
| --- | --- |
| restaurantId / sessionId | Yetkili kapsam, istekle birebir eşleşmeli |
| knowledge | UNKNOWN, NO_ORDERS, OPEN_WORK, SETTLED; Order'ın bütün kapsam değerlendirmesi |
| revision / verifiedAt / validUntil | Pozitif kaynak sürümü, gelecekte olmayan doğrulama, henüz dolmamış geçerlilik |
| protectedGuests | Kabul edilmiş işi/koruması süren gerçek guest kimlikleri |
| cancellationReleases / mainCancellationAt | Güvenli son iptalden sonraki sabit süre başlangıçları |

Bu sonuç QR'da per-order/finans projeksiyonu olarak saklanmaz. Kaynak erişilemiyorsa veya kapsam/tazelik bilinmiyorsa UNKNOWN kullanılır. NO_ORDERS okuması tek başına expiry izni; SETTLED okuması tek başına kapanış izni değildir.

### Kalıcı kapanış/idle protokolü

Kaynak: [SessionTransition](../../backend/services/qr-service/src/main/java/com/restofy/qr/domain/SessionTransition.java), [koordinatör](../../backend/services/qr-service/src/main/java/com/restofy/qr/application/service/TableSessionClosureService.java), [QR transaction'ları](../../backend/services/qr-service/src/main/java/com/restofy/qr/application/service/SessionTransitionTransactions.java).

1. QR kısa yerel transaction'da masa/main kilidini alır, süreleri kontrol eder, main'i CLOSING yapar ve REQUESTED kaydını yazar. `Command`: değişmez operationId, Purpose SETTLED/IDLE, requestedAt ve snapshot (tenant/main/table kimlikleri, main/table version, zamanlar, aktif guest version/süreleri).
2. QR transaction'ı bittikten sonra Order'a **aynı komutla** `prepare(command)` çağrılır. Order restaurant/main bazında kendi checkout commit'iyle aynı kalıcı gate'i kullanır; bütün siparişler, devam eden kabuller ve Payment belirsizliklerini değerlendirir.
3. `Authority` tam komutu, SourceStatus, Effect, pozitif sourceRevision, verifiedAt/validUntil, complete, checkoutFenced ve gerekiyorsa idleGuestIds içerir. AUTHORISED yalnız kalıcı checkout engeli ve tam güncel mali kapsam sağlanmışsa verilir. Sadece PAID, boolean, JVM kilidi, sayfalı/active sipariş listesi yeterli değildir.
4. QR yeni kısa transaction'da tam komut, kapsam, tazelik, fence ve güncel yerel snapshot'ı tekrar doğrular. SETTLED_CLOSE main + tüm aktif guest + CLEANING; IDLE_MAIN due main + guest expiry + AVAILABLE; IDLE_GUESTS yalnız kaynakça uygun ve yerelde süresi dolmuş guest'ler + main'in yenilenmeden OPEN olmasıdır.
5. Yerel sonuç ile APPLIED aynı transaction'da kalıcılaşır. `LocalResult` operationId/kapsam, etki, main/table durum ve version, completedAt, expiredGuests içerir. Sonradan değiştirilemez.
6. Transaction dışında `acknowledge(command, localResult)` yapılır. `Confirmation` kimlik/digest/amaç/etki, tamlık, pozitif kaynak sürümü ve doğrulama zamanı denetlenir. Doğrulanmış COMPLETED teyidi V121 `session_source_confirmations` içine kaydedilir ve QR işlemi aynı transaction'da COMPLETED olur. scopeDrift varsa da yerel sonuç korunur; IDLE_GUESTS bütün main'i kapatan bir işlem değildir.
7. Güncel/tam BLOCKED veya UNKNOWN + NONE sonucu ya da yerel snapshot değişikliği QR'ı ABORTING'e geçirir. `abort(command)` aynı komut için doğrulanmış RELEASED veya digest'i eşleşen NOT_STARTED döndürünce OPEN/ABORTED olur. Timeout, null, eksik veya yanlış kapsamlı yanıt kendiliğinden yeniden açmaz.

Order `status(command)` ile aynı işlem sonucunu döndürür. Kayıp prepare yanıtından sonra yeni işlem ID'si yaratılmaz. Yalnız yetkili, güncel ve tam NOT_STARTED yanıtı aynı komutun prepare edilmesini sağlar. Ağda bilinmeyen/eksik/stale yanıt REQUESTED/CLOSING'i korur; tam ve güncel UNKNOWN + NONE ise NOT_CLOSED abort yoludur. Kalıcı gate izin süresi doldu diye kalkmaz. QR süresi geçmiş izni aynı işlemle bir kez status üzerinden yeniler; kilit beklerken süre dolarsa uygulamayı erteleyip REQUESTED bırakır. İşlem başına sıkı yenileme döngüsü yoktur.

Kaynak status BLOCKED/UNKNOWN/NOT_STARTED için de komut, kapsam ve tazelik doğrulanır. ACK/abort artık boolean değildir. `Confirmation` operationId, restaurantId, sessionId, purpose, commandDigest, kaynak state/effect/revision/verifiedAt/complete ve scopeDrift/driftBlockers taşır. NOT_STARTED abort'unun purpose alanı null olabilir; diğer sonuçlarda amaç eşleşmelidir. Gerçek wire adaptörü her status/confirmation'a commandDigest göndermeli, bilinmeyen ek JSON alanlarını tolere etmeli ve yanlış kimlik/digest'ten olumlu sonuç üretmemelidir. HTTP IDEMPOTENCY_CONFLICT ve hatalı makbuz operasyonel uzlaştırmadır; kör POST retry edilmez. Bu ağ adaptörü henüz uygulanmadı.

### K13 — Kaynak kapsam sapması

Doğru PREPARED işleme ait CLOSED teyidinde Order artık CLOSURE_SCOPE_CHANGED ile reddetmez; COMPLETED + scopeDrift/driftBlockers döndürür ve kendi V49 kaydını tutar. QR teyidi yerelde değişmez saklar; oturumu yeniden açmaz, tahsilat/iade başlatmaz. Staff/Waiter yanıtında CLOSED korunur; bilinen sapma mevcut blockers alanında yalnız sabit RECONCILIATION_REQUIRED olarak görünür. Ayrıntılı kaynak kodları yerel teyit kaydındadır. ACK kaybolduğunda bilgi henüz bilinmeyebilir; APPLIED işlem aynı kimlikle uzlaştırılır. Yönetici ekranı/raporu ve Order sapma olayı bu görevde yoktur.

### Transaction ve retry sınırı

Dış koordinatörler caller transaction'ını `NEVER` ile reddeder. Order okuma/prepare/status/ACK/abort çağrıları hiçbir QR DB transaction'ında çalışmaz. QR yazımı kısa transaction'larda aynı parent kilit sırası ve optimistic version ile yürür. `openLocked/validateLocked` yalnız mevcut QR transaction'ında ve önceden alınmış kaynak bilgisiyle iç kompozisyon içindir; ağdan çağrılmaz.

`SessionClosureRetryJob` 60 saniyede önce REQUESTED/APPLIED/ABORTING işlemleri, sonra OPEN main adaylarını en fazla 100'er kayıtla keyset tarar. Bir kayıt hatası diğerlerini durdurmaz. `SessionIdleExpiryJob` aynı aralık/batch yaklaşımıyla idle adaylarını değerlendirir ve aynı gate protokolünü kullanır. Bunlar broker/outbox dispatcher veya ödeme retry mekanizması değildir.


### Staff/Waiter normal kapanış ve durum sözleşmesi — K11

Normal kapanış otomatik de, doğrulanmış staff isteğiyle de aynı Order izni üzerinden yürür. Personel komutu ödeme onayı veya force yetkisi değildir; gerçek Order/Payment adaptörü yokken kaynak UNKNOWN kalır.

POST gövdesi (temsili kimlikler, gerçek token içermez):

```json
{
  "commandId": "00000000-0000-0000-0000-000000000010",
  "restaurantId": "00000000-0000-0000-0000-000000000001",
  "tableId": "00000000-0000-0000-0000-000000000012",
  "tableSessionId": "00000000-0000-0000-0000-000000000002",
  "expectedVersion": 3,
  "requestedByUserId": "00000000-0000-0000-0000-000000000004",
  "reason": "Müşteri hesabının kapanmasını istedi",
  "requestedAt": "2026-10-31T10:00:00Z"
}
```

- Header: `Idempotency-Key: 00000000-0000-0000-0000-000000000010`. Client restaurantId/userId yalnız doğrulanacak beklentidir. Beklenen version ana oturumun sürümüdür. Aynı kabul edilmiş komutun farklı hedef, origin, aktör, version, gerekçe veya zamanla tekrarı 409 COMMAND_CONFLICT'tir.
- 200 CLOSED: `commandId,state,tableId,tableSessionId,closedAt,guestSessions{total,ended},table,rejectionCode,blockers`. total == ended olmak zorundadır; ENDED ve daha önce EXPIRED guest'ler terminal sayılır. table alanı `id,restaurantId,tableNumber,displayName,capacity,operationalStatus,active,version,currentSession` taşır.
- 202 CLOSING: kalıcı istek kabul edildi fakat sonuç kesinleşmedi. Gelen GET yalnız durumu okur, retry yapmaz.
- GET 200 REJECTED: kaynak kesin abort doğrulandıktan sonra terminal ret. POST aynı reddi 409 CLOSURE_BLOCKED olarak döndürür. Bilinmeyen commandId GET 404; uyumsuz tenant 403, hedef/versiyon/komut çakışmaları güvenli 404/409'dur.
- Order okuması baştan UNKNOWN ise mutasyon başlamadan 503 olabilir. Prepare yanıtı kalıcı niyetten sonra kaybolursa bilinen CLOSING/yerel CLOSED döner. ACK kaybı yerel kapanışı geri almaz; K9 uzlaştırması devam eder.
- Aynı POST kapatma anındaki makbuzu döndürür; yeni ziyareti etkilemez. GET'in table alanı güncel QR görünümüdür; sonradan temizlenen veya yeni oturum açılmış masa farklı görünebilir. Eski kapanış kendiliğinden geri alınmaz.
- Origin STAFF ve WAITER_SERVICE ayrı doğrulanır. Waiter için servis kimliği tek başına staff yetkisi sağlamaz; active personel delegasyonu da gerekir. Varsayılan adapter'lar kapalıdır. Gerçek servis/cookie/CSRF modeli ayrıca bağlanacak; keyfî Authorization veya X-User/X-Role header'ı olumlu yetki üretmez.
- Waiter, QR kesin CLOSED ve bütün guest'lerin sonlandığını bildirmeden çağrılarını iptal etmemelidir. QR'dan kendiliğinden başlayan kapanışın Waiter'a dayanıklı bildirimi `GET /api/v1/internal/session-closures` olay kaydıyla sağlanır (aşağıdaki "Oturum kapanış olayları" bölümü).

### Nakit/online ve yönetici kurtarması — K10/K12

Payment nakit ve online seçenekleriyle geliştirilecek. Nakit yalnız yetkili personelin Payment kaydıyla, online yalnız güvenilir sağlayıcı kanıtıyla doğrulanır. QR bunların tutar/borç/tahsilat defterini tutmaz; Order tam kapsamı doğrular.

Admin panelinden açık sipariş veya kaynak kesintisi uyarısı sonrası ayrı “zorla QR yenile ve oturumu sonlandır” işlemi **gelecek geliştirme** olarak ADR'ye kaydedildi. Güncel ADMIN yetkisi, zorunlu gerekçe ve ikinci açık onay; değişmez audit ve borç/ödeme/iptal geçmişinin korunması gerekir. Operasyonel kapanış “ödendi” demek değildir. Kaynak belirsizse zorunlu uzlaştırma ve yeni ziyaret/kabul engeli planlanır.

**Bu görevde force API, admin paneli veya kurtarma kayıt altyapısı uygulanmadı.** Normal rotate mevcut main/guest'leri kapatmaz. Normal close gövdesi `force`, `paid` veya rol beyanlarını reddeder. Ayrıntılı akış ve sınırlar [ADR K12](../decisions/ADR-QR-001-masa-kapanisi-ve-siparis-koordinasyonu.md#k12--yönetici-uyarıyla-gerekçeyle-ve-ayrı-onayla-zorla-qr-yenileyebilecek-gelecek-geliştirme) içindedir.

## 7. Karşı servislerin yapacağı işler

| Servis | Gereken |
| --- | --- |
| Order / Hamza | K5 gerçek QR token adaptörü; başarılı sepet aktivitesi; main bazlı kalıcı checkout gate; prepare/status/ACK/abort; tam kapsam/korunan guest/güvenli iptal sonucu; Payment'ın yetkili sorgusu |
| Payment / Alper | Order'a mali kapsam, sürüm/tazelik ve belirsizlik/iade sonuçları; müşterinin yalnız kendi siparişini ödemesi; kesin olmayan ödeme/iadenin clear sayılmaması |
| Auth / QR | Personel kimliği/tenant üyeliği, cleaned/yönetim izinleri ve gerçek servis güveni; kademeli API açılışı |
| Menu / Frontend | Güvenli public URL/fragment ve guest taşıması; gerçek menü aktivitesi; background polling'in aktiviteye dönüşmemesi |
| Waiter | K11 normal close + read-only status request/response alanları QR'da mevcut; canonical prefix ve gerçek servis/staff delegasyonuna client'ı uyarlamak; CLOSED sonrası çağrılarını bitirmek. Internal masa listesi/detayı (`qr:table-read`), oturum kapatma/durum (`qr:session-close` + `X-Restofy-Staff-Delegation`), masa temizleme (`qr:table-clean` + `X-Restofy-Staff-Delegation`) ve kapanış olayı okuma (`qr:session-closure-read`) QR'da mevcut; Waiter client'ı bugün yalnız `qr:guest-validate` imzalıyor, kapanış olaylarını tüketen Waiter tarafı henüz yok |
| Notification / diğer tüketiciler | Kapanış olayları yalnız Waiter için okunabilir (V126); Notification'a teslim ayrıca geliştirilir; mevcut QR retry işi bildirim teslimi sağlamaz |

Order PR #13'ün incelenen `fd4e7a9` sürümünde V48 kalıcı işlem/gate, prepare/status/confirmation, order-state, izin yenileme/idle ve V49 değişmez sapma kaydı vardır. K13, önceki CLOSED uyuşmazlığını çözer. Gerçek Payment sorgusu, QR adaptörü, outbox dispatcher ve sapma ekranı/raporu/olayı yoktur. V41–V49 kullanılır; V50 boştur. Waiter PR #14 `5dcb64b` salt okunur incelendi. Uzak servis kodları değiştirilmedi; gerçek servisler arası E2E çalıştırılmadı.

## 8. Bağlama ve ortak doğrulama sırası

1. Gerçek Auth personel/servis güvenini küçük PR'larla kurun; önce ortak rol/tenant matrisi ve negatif testler.
2. Mevcut Order gate ve sürümlü wire sözleşmesini gerçek Payment sorgusuyla tamamlayın. İncelenen Order zinciri V41–V49 kullanıyor; sonraki numara için güncel geçmiş ve ekip aralığı esas alınır.
3. QR'ın kapalı `OrderSessionAccess` sınırını gerçek adaptörle değiştirin; read authority ile mutation permit'i karıştırmayın.
4. Gerçek token doğrulama ve foreground aktivite taşımasını kurun; müşteri tarama limitleri QR'da uygulandı (K7); Gateway arkasındaki gerçek istemci adresiyle doğrulayın.
5. Checkout-kapanış yarışları, kayıp ACK/restart, Order/Payment kesintisi, tenant/guest sahipliği ve SQL rollback için ortak E2E çalıştırın.
6. Gerçek kimlikli HTTP ve mobil akış doğrulandıktan sonra endpoint gruplarını açın. Tek bir `permitAll` değişikliği entegrasyon değildir.

## 9. ENV, migration ve yerel işletim

- Yeni uygulama ENV'si veya bağımlılık eklenmedi. `QR_PAYLOAD_ENCRYPTION_KEY` mevcut Base64 32-byte AES anahtarıdır; kaybolursa eski QR içerikleri çözülemez. Gerçek değer Git/log dışında, `.env.example` boş tutulur. [Anahtar rehberi](qr-key-uretimi.md).
- `QR_PUBLIC_ENTRY_URL` boşsa görsel 503. HTTPS, userinfo/query/fragment yok; loopback HTTP yalnız dev/test. Payload `entryUrl#token=<qrToken>`; fragment sunucu isteğine gitmez. Gerçek müşteri sayfası/üretim URL'si henüz bağlı değildir.
- Önceki staff düzenlemesinde (9c7ac86) migration/ENV değiştirilmedi veya DB sıfırlanmadı. İsteğe bağlı initiatedBy bilgisi mevcut değişmez komut JSON'una eklenir; eski otomatik komutun digest'i ve eksik-field JSON'u okunabilir kalır. Staff kullanıcı kimliği mevcut closed_by_user_id alanında da tutulur. Sonraki K13 şema birleştirmesi aşağıdadır.
- Branch-only CREATE birleştirmesi kullanıcı tarafından 31 Ekim'de açıkça istendi: V21/V22/V26/V28'de nihai kısıtlar birleştirildi, V23–V25 ara dosyaları kaldırıldı. Mevcut zincir V21, V22, V26–V30 ve V121'dir. V29 yerel komut/sonuç, V30 değişmez geçmiş, V121 değişmez kaynak teyidi/sapma makbuzudur. Sipariş/finans projeksiyonu eklenmedi. QR SQL migration'larında ALTER TABLE adımı kalmadı. Bu genel production migration politikası değildir.
- V29/V30 değişimi bu branch için merge öncesi açık kullanıcı izniyle yapıldı. Eski checksum'lı **yalnız yerel QR DB** yine açık izinle sıfırlandı; geçmiş QR verileri taşınmadı. Diğer servis DB'leri ve ortak PostgreSQL/Sonar volume'leri korunmuştur. Bu istisna paylaşılan ortama veya başka migration'a genellenmez; ekipte eski QR geçmişi olanlar kendi onaylı geçişini planlamalıdır.
- Ek QR aralığı V121–V130 kullanıcı onayıyla [sürüm dağılımına](../decisions/migrations.md) kaydedildi. Güncel kullanım oradadır; V130 ile aralık dolmuştur. Başka servisin aralığı kullanılmaz. K13 için yalnız yerel restofy_qr DB'si sıfırlanıp yeni zincir/JPA validate/health 200 doğrulandı; önceki mevcut tablo sütun/kısıt/indeks katalogları korundu, diğer DB kimlikleri değişmedi. QR verileri taşınmadı; ortak volume silinmedi.
- JPA `ddl-auto=validate` korunur; otomatik repair/clean yoktur. Yeni dağıtım/paylaşılan geçmiş sonrası migration değişimi yeni sürümle yapılır.

## 10. Auth entegrasyonuna başlarken

Auth ekibinin [PR #2](https://github.com/software-lecture-labs/Restofy/pull/2) teslimi referanstır; `dev` birleştirildikten sonra **gerçek güncel Auth kodu ve sözleşmesi yeniden okunmalıdır**. Auth'ın kendi testlerinin geçmesi QR yetkilendirmesinin çalıştığını kanıtlamaz.

Plan, mevcut QR PR'ının dev merge'inden sonra Auth'ı küçük PR'larla bağlamaktır. Endpoint başına zorunlu tek PR yerine ortak yetki/iş akışı bazında gruplama reviewer'a sorulacaktır; ilk öneri masa listeleme/detay ve `TableManagementAccess` doğrulamasıdır. Guest güvenliği ve hız sınırı tamamlanana kadar müşteri tarama endpoint'leri kapalı kalır. Bu, onaylanmış yeni bir erişim matrisi veya tamamlanmış Auth entegrasyonu değildir.

1. Auth'ın personel oturumu ve JWT/cookie sözleşmesini QR/Gateway sınırlarıyla karşılaştırın. İmza algoritması, issuer, audience, süre, token türü ve auth/MFA durumu kaynakta tanımlandığı biçimde doğrulanmalı. Auth'ın private signing key'i QR'a kopyalanmamalı; QR payload AES anahtarı personel JWT anahtarı değildir. Anahtar dağıtımı/yenilemesi ve servis kimliği için yeni güven tasarımı ayrıca onaylanmalıdır.
2. `TableManagementAccess` ve personelde kalacak temizlik/yönetim işlemleri için güncel restoran üyeliği, işlem izni ve kullanıcı kimliği üreten gerçek adaptörleri geliştirin. Otomatik kapanışın Order kaynağını gerçek servis kimliğiyle doğrulayın; kapalı adaptörü `permitAll` veya sahte kullanıcıyla aşmayın. Yönetim/temizlendi izin matrisi ayrıca korunur. Sahte `X-Role`/`X-Restaurant-Id` ve varsayılan Spring kullanıcısı yetki kaynağı değildir.
3. Personel oturumu ile anonim guest yetkisini ayrı tutun. Guest tokenı yalnız eşleşen restoran/main/guest kapsamında geçerlidir; başka guest'in siparişlerini veya personel API'lerini açmaz. Tokenın tarayıcıda taşınması, reload ve kayıp token davranışı ayrıca kararlaştırılmalı; localStorage/sessionStorage/IndexedDB kullanılmamalı.
4. Cookie kullanımı için CSRF, izinli Origin/CORS, logout/revoke ve üyelik değişikliğinin etkisini birlikte uygulayıp test edin. Curl/Postman veya servis çağrısı başarısız diye CSRF kapatılmamalı. Personel cookie'si ile servis kimliği aynı şey değildir.
5. QR tarama/activity ve görsel üretimi için rate limit/kaynak sınırlarını belirleyin. Birden fazla instance'ta tutarlılık, limit kapasitesi dolduğunda masum kullanıcıların engellenmemesi ve güvenilir proxy üzerinden istemci IP'si çözümü doğrulanmalı. İstemcinin gönderdiği `X-Forwarded-For` doğrudan güvenilir kabul edilmemeli.
6. Önce testte ve onaylı entegrasyon ortamında gerçek Auth ile tenant/rol/nesne sahipliği ve CSRF negatif senaryolarını doğrulayın. Ancak bundan sonra endpoint bazlı erişim kurallarını açın; bütün iş API'lerini topluca `permitAll` yapmak entegrasyon değildir.

Mevcut kapalı adaptörleri kaldırıp sabit olumlu sonuç döndürmek güvenlik kontrolünü tamamlamaz. Yerine gerçek adaptör ve sözleşme testleri gelmelidir. Unit/entegrasyon testlerindeki kontrollü mock'lar korunur; gerçek E2E bunlara eklenir. Bu rehber Auth veya servis kimliği için yeni bir üretim sözleşmesini onaylamaz.

## 11. Bakım kararları ve gözlemlenebilirlik

### Beklenmeyen hata kaydı

`ApiExceptionHandler` beklenmeyen hata için `QR_UNEXPECTED_ERROR` olay kodunu ve exception sınıfını ERROR düzeyinde kaydeder. Exception mesajı, cause, stack trace, request URL/body/header veya token loga aktarılmaz; kullanıcıya güvenli 500 ProblemDetail döner. Bu minimal kayıt dağıtık tracing veya kapsamlı audit altyapısının yerini tutmaz. Entegrasyonda correlation/trace tasarımı ayrıca değerlendirilmelidir.

### İstatistik okumasının transaction kararı

`TableSessionStatisticsService.get` salt okunur PostgreSQL `REPEATABLE_READ` transaction'ı kullanır. Yerel main/guest ve tarama sayaçları tek MVCC snapshot'ından okunur. Order okuma bilgisi transaction dışında alınır; uzak kaynakla atomik snapshot iddiası yoktur. Caller transaction'ı varsa uzak I/O yapılmaz ve koruma konusunda konservatif yerel görünüm kullanılır; sırf istatistik için `PESSIMISTIC_WRITE` alınmaz. Devam eden tarama, activity veya kapanış yazma transaction'ının bitmesini beklemek gerekmez.

İlk okuma sırasında commit edilmemiş değişiklikler görülmez; sorgular arasında yeni commit gelse bile aynı yanıt eski snapshot'tan tutarlı kalır. Sonraki istek yeni commit'i görür. Bu yanıt güncel bir mutasyon izni değildir; Order/kapanış/guest yazma akışlarının kilitleri ve güncel doğrulamaları korunur.

`REQUIRES_NEW`, çağıranın varsa transaction'ını askıya alır; daha zayıf izolasyona sessizce katılmayı önler. Bunun maliyeti iç içe çağrıda ayrı bağlantı gerektirmesidir. Normal HTTP okuması bağımsız transaction'dır; yazma transaction'ı içinden istatistik çağırmayın. Yük/bağlantı havuzu kapasitesi production öncesi ölçülmelidir; bu teslim sayısal performans garantisi vermez.

### Sabitler ve otomatik backend kontrolü

Idle ve kapanış retry işleri 60 saniye aralıkla, 100 kayıt sınırı ve keyset sayfalama ile çalışır. URL üst sınırı `MAX_ENTRY_URL_LENGTH` ile adlandırıldı. Masa ve QR listeleri ortak `PageLimits` doğrulamasını kullanır. Liste/URL sınırları değişmedi; yeni uygulama ENV'si eklenmedi.

[Backend verify workflow'u](../../.github/workflows/backend-verify.yml), backend/kalite scripti/workflow değişen push'larda, `dev` hedefli PR'larda ve manuel tetiklemede Java 25 ile mevcut `pre-push backend dev` kapısını çalıştırır. Bu kapı `mvn clean verify`, her serviste gerçekten çalışmış ve atlanmamış JUnit testleri ve servis başına en az %80 satır coverage kontrolünü içerir. Node.js ve Docker/Testcontainers gerekir; gerçek uygulama ENV'si veya Sonar tokenı kullanılmaz. Workflow yalnız okuma iznine sahiptir; deploy/commit/push yapmaz. Bu dosyanın varlığı çalışmasının başarılı olduğu anlamına gelmez; ilk GitHub çalışması ayrıca kontrol edilmelidir. Branch protection veya zorunlu status check ayarı bu teslimde değiştirilmez.

## 12. Kabul ölçütleri ve kanıt sınırı

QR testleri tenant izolasyonu, kapalı API'ler, ayrı guest süreleri/koruması, güvenli iptal zamanı, otomatik tüm-guest kapanışı, CLOSING sırasında kullanım reddi, stale/eksik kaynak kanıtı, değişen snapshot, SQL rollback, paralel aynı işlem, kayıp prepare/ACK ve değişmez audit kayıtlarını kapsar. Test kaynak adaptörleri çağrıldığında açık QR transaction'ı olmadığını ayrıca doğrular.

Yerel PostgreSQL testlerinin geçmesi gerçek Order gate'ini veya Payment doğruluğunu kanıtlamaz. Ortak kabul planı [ADR §8](../decisions/ADR-QR-001-masa-kapanisi-ve-siparis-koordinasyonu.md#8-ortak-kabul-testleri) içindedir. Backend pre-push ve bağımsız Sonar gerçek sonuçları görev raporunda tutulur; bu rehbere geçmiş sayılarla yeni çalışma başarılıymış gibi kanıt eklenmez. Frontend bu görevde çalıştırılmaz.

Entegrasyonun tamamlanması için gerçek servis kimliği/tenant kontrolleri, Order gate + Payment kapsamı, token/aktivite transport'u, tarama rate limit'i, kesinti/yarış E2E ve onaylı kademeli HTTP açılışı birlikte doğrulanmalıdır. QR'ın yerel A uyarlamasının tamamlanması bütün bu servis işlerinin tamamlandığı anlamına gelmez.

### QR-INT-01 teslim durumu

QR'ın `qr-order` profili, Order'a doğrudan imzalı lifecycle çağrıları yapan `OrderSessionAccess` adaptörünü etkinleştirir. QR, IDLE çağrısında en fazla 500 süresi dolmuş misafiri gönderir. Kesinti veya yanıt kaybında aynı kalıcı işlem kimliği ve komut özetiyle uzlaştırır. İmza konfigürasyonu [QR anahtar rehberinde](qr-key-uretimi.md) kayıtlıdır.

QR uygulama teslimi tamamlandı. Önceki yerel iki servis koşusu siparişsiz IDLE, 501 adayın iki işlemde işlenmesi ve Payment kaynağı yokken siparişli oturumun açık kalması senaryolarını kapsadı. Bu senaryolar Order'ın imzalı alıcısını içeren dalda loopback HTTP ile çalıştırıldı. Paylaşılan ortamda HTTPS ile ortak kabul ve Payment'a bağlı K7 mali doğrulaması açık kalır.

## 13. QR-INT-02 — Order → QR iç servis sözleşmesi

Bu bölüm QR-INT-02 için güncel HTTP sözleşmesidir. ADR-QR-001 K5/K6/K8 uygulanır. QR uçları sağlar. Order istemcisini ve outbox göndericisini Order sahibi bağlar. Bu uçlar Gateway'e eklenmedi.

### Kimlik ve taşıma

- Order → QR uçları için `QR_SPRING_PROFILES_ACTIVE=qr-order-inbound` kullan. QR → Order entegrasyonu da etkinse `QR_SPRING_PROFILES_ACTIVE=qr-order,qr-order-inbound` kullan. `QR_ORDER_CALLER_PUBLIC_KEYS`, `kid` → Base64 SPKI DER RSA açık anahtarı eşleyen JSON nesnesidir. QR `AUTH_RESTAURANT_ID` değerini yetkili restoran olarak kullanır. Eksik/geçersiz anahtar ayarı bu profilde başlangıcı durdurur.
- Order, ayrı RSA özel anahtarıyla (en az 2048 bit) her çağrı için JWT üretsin. QR'a yalnız açık anahtar verilir. `Authorization: Service <JWT>`, `alg=RS256`, `kid=<yapılandırılmış-id>`, `iss=restofy-order`, `sub=order-service`, `aud=["restofy-qr"]`, `token_type=service`, `scope=qr:guest-session`, `restaurant_id=<kanonik UUID>`.
- `jti` her çağrıda yeni kanonik UUID. `iat=nbf`, süre en fazla 30 saniye. `method` HTTP fiili, `target` ham path ve varsa `?` ile ham query, `body_sha256` gönderilen baytların küçük harfli hex SHA-256 özetidir. GET gövdesi boş olmalı ve boş gövde özeti imzalanmalı. POST JSON'u bir kez UTF-8'e çevir ve aynı baytları gönder. Gövde sınırı 16 KiB.
- **Waiter çağıranı (#38).** Waiter, Order'ın kimliğini veya anahtarını kullanmaz; kendi kimliğiyle gelir. `iss=restofy-waiter`, `sub=waiter-service`, `scope=qr:guest-validate`, diğer talepler ve imza kuralları yukarıdakiyle aynıdır. Açık anahtarı `QR_WAITER_CALLER_PUBLIC_KEYS` ile (`kid` → Base64 SPKI DER RSA, en az 2048 bit) QR'a verilir. Boşsa Waiter güvenilmez ve 401 alır. Waiter yalnız `POST .../guest-sessions/validate` ve `GET .../table-sessions/{sessionId}/guests/{guestId}/state` uçlarını çağırabilir. `POST .../events/cart-activity` yalnız Order'dır, Waiter 403 alır. Bir `kid` tek bir çağırana aittir: Order ve Waiter listelerinde aynı `kid` varsa QR açılmaz, bir çağıranın anahtarıyla başka çağıranın `iss`/`sub` değeri taşıyan token 401 alır, çağıranın kendi kapsamı dışındaki `scope` 403 alır. `validate` oturum aktivitesini yenilemez.
- **Waiter masa okuma (`qr:table-read`).** Waiter aynı kimlikle, ama ayrı bir scope ile (`scope=qr:table-read`, yetki `WAITER_QR_TABLE_READ`) iki salt okuma ucunu çağırabilir; bir token tek scope taşır. `GET /api/v1/internal/tables?restaurantId=…&page=0&size=200` yanıtı `{items,page,size,totalElements}` olur; `size` 1..200, `page` 0..10000, sıra `id` artan. `GET /api/v1/internal/tables/{tableId}?restaurantId=…` tek masayı döndürür. Masa alanları: `id`, `restaurantId`, `tableNumber`, `displayName`, `capacity`, `operationalStatus`, `active`, `version` ve yalnız OPEN/CLOSING oturum varsa `currentSession{id,status,openedAt,lastActivityAt,scanCount,version}`. Pasif masalar da listelenir (`active=false`). Tenant doğrulanmış servis kimliğinden gelir; `restaurantId` sorgu parametresi yalnız çapraz kontroldür, farklıysa 400 döner ve veri seçmez. Bilinmeyen veya başka restorana ait masa aynı 404'ü alır; masa 404'ü `code` taşımaz. Yanıt `Cache-Control: no-store`. `qr:guest-validate` ya da Order kimliği bu uçlarda 403 alır; `qr:table-read` ise validate/state/cart-activity uçlarında 403 alır. Bu scope yalnız bu iki GET yolunu açar; kapatma yolları yalnız aşağıdaki `qr:session-close`, temizleme yolları yalnız `qr:table-clean` delegasyonuyla açılır.
- **Waiter oturum kapatma (`qr:session-close`).** `POST /api/v1/internal/tables/{tableId}/sessions/{sessionId}/close` (Idempotency-Key = commandId, gövde `StaffCloseRequest`) ve `GET …/close-commands/{commandId}?restaurantId=…` için Waiter servis JWT'si (`scope=qr:session-close`, yetki `WAITER_QR_SESSION_CLOSE`) gerekir. **Kapatma komutu (POST)** ayrıca aktif personel delegasyonu ister; servis kimliği tek başına yetmez. **Durum okuması (GET)** salt okumadır, `commandId` ve restoran ile sınırlıdır ve yalnız servis kimliğiyle açılır; `X-Restofy-Staff-Delegation` istemez ve gönderilmişse de doğrulanmaz. Waiter, kullanıcının Auth'un verdiği erişim JWT'sini **tam olarak bir** `X-Restofy-Staff-Delegation` başlığında iletir (en çok 4096 karakter) ve servis JWT'sine bu token'ın SHA-256 hex özetini `staff_sha256` claim'i olarak koyar; böylece imzalı servis isteği tek bir personel token'ına bağlanır, token değiştirilemez. QR token'ı tarayıcı çerezindekiyle aynı kurallarla doğrular (RS256, issuer, audience `restofy-staff-api`, `auth_policy=q5-idle-v1`, 300 sn, `restaurant_id` = `AUTH_RESTAURANT_ID`) ve yerel iptal korumasına bakar. Yanıtlar: başlık yok/çift, geçersiz ya da bağlanmamış token, iptal edilmiş oturum → 401; KITCHEN rolü ya da başka restoran → 403 (başka restoran token'ı imza/claim doğrulamasında 401 de olabilir); iptal korumasına ulaşılamazsa 503. Gövdedeki `restaurantId`/`requestedByUserId` kanıt değildir: servis, doğrulanmış personelle eşleşmezse 403 verir. `qr:table-read`, `qr:guest-validate`, Order kimliği ve tarayıcı çerezi bu yollarda yetkisizdir. Not: personel token'ı 5 dakika yaşar. Bu yüzden durum okuması delegasyon istemez; Waiter'ın arka plandaki uzlaştırıcısı (reconciler) kayıp yanıttan sonra sonucu yalnız servis kimliğiyle sorgulayabilir.
- Tek Authorization başlığı gönder. `Cookie`, `Origin` ve `Content-Encoding` gönderme. Ortak ortamda doğrudan HTTPS kullan. Tokenı URL, log, olay veya hata gövdesine yazma. İmza/kimlik 401, doğrulanmış token ile yanlış kapsam, restoran claim'i veya istek bağı 403, aşırı gövde 413.

### Guest doğrulama ve checkout

**POST `/api/v1/internal/qr/guest-sessions/validate`**, JSON `{ "guestToken": "<43 karakter URL-safe opak token>" }`. Başarılı `200` yanıtı `restaurantId`, `tableId`, `tableSessionId`, `guestSessionId`, `state: "ACTIVE"`, `checkedAt` taşır. Çağıran **Order** ise yanıtta ayrıca `tableNumber` (personelin verdiği masa numarası, en çok 40 karakter, her zaman dolu) bulunur. Bu değer doğrulamayla aynı masa kaydından ve aynı anda okunur; Order bunu siparişin masa numarası snapshot'ı olarak saklar, masa sonradan yeniden numaralandırılsa da sipariş ilk numarayı korur. **Waiter**'ın yanıtı değişmez ve `tableNumber` içermez; Waiter masa numarasını masa listesi ucundan okur. QR bağlamı token özetinden ve kayıtlarından çözer. Başka restoranın, bilinmeyen, kapalı veya kesin süresi dolmuş guest'in tokenı için aynı 404 döner. Bu 404 sabit `code: "GUEST_SESSION_UNAVAILABLE"` alanı taşır; `detail` metni değişmez ve neden ayırt edilmez. Yapısal doğrulama hatası 400. Süre sınırında güncel Order korumasına ihtiyaç var ve kaynak belirsizse 503.

**GET `/api/v1/internal/qr/table-sessions/{sessionId}/guests/{guestId}/state`**. `200` yanıtı `{ "state": "ACTIVE|EXPIRED|CLOSED", "checkedAt": "<UTC instant>" }`. `CLOSING` ve kullanıma kapalı masa `CLOSED`, kesin süre dolumu `EXPIRED` olarak eşlenir. Bilinmeyen veya yabancı scope aynı `code: "GUEST_SESSION_UNAVAILABLE"` ile 404, süre sınırında eksik Order kanıtı 503. Her iki uç `Cache-Control: no-store` döner ve aktiviteyi yenilemez. Order yalnız `ACTIVE` sonucunda kendi checkout/kapanış gate'ine devam eder. QR yanıtı tekrar kullanılabilir kabul izni vermez.

### Menu guest doğrulaması (QR-REQUEST-01)

Menu, müşteri menüsünde hangi restoranın gösterileceğini istemci girdisinden değil, `restofy_guest` çerezindeki guest token'ını QR'a sorarak öğrenir. Bu uç yalnız Menu içindir; Order/Waiter'ın ortak `guest-sessions/validate` ucu değişmedi. Yalnız `qr-order-inbound` profilinde açılır, Gateway'e eklenmedi.

**POST `/api/v1/internal/qr/menu/guest-sessions/validate`**, JSON `{ "guestToken": "<43 karakter URL-safe opak token>" }`.

- **Kimlik.** Menu kendi RSA anahtarıyla imzalar; Order/Waiter anahtarı kullanılmaz. `Authorization: Service <JWT>`, `alg=RS256`, `kid=<yapılandırılmış-id>`, `iss=restofy-menu`, `sub=menu-service`, `aud=["restofy-qr"]`, `token_type=service`, `scope=qr:menu-guest-validate`. `jti`, `iat=nbf`, en çok 30 sn süre, `method`/`target`/`body_sha256` bağı Order'daki kurallarla aynıdır. **`restaurant_id` claim'i gönderilmez**: Menu restoranı bilmeden sorar; claim varsa 403. Açık anahtar `QR_MENU_CALLER_PUBLIC_KEYS` ile (`kid` → Base64 SPKI DER RSA, en az 2048 bit) verilir. Boşsa Menu güvenilmez ve 401 alır. Gövde sınırı 1 KiB.
- **Yanıt.** `200` yalnız `{ "restaurantId": "<UUID>", "state": "ACTIVE" }`, `Cache-Control: no-store`. Masa, oturum ve guest kimlikleri dönmez. `restaurantId`, guest kaydının restoranıdır; QR'ın `AUTH_RESTAURANT_ID` değeriyle eşleşmeyen guest reddedilir.
- **Doğrulama kuralı.** Order'la aynı mantık kullanılır: önce yerel süreler bakılır; yerel süreler ACTIVE'i kanıtlayamazsa Order'a sorulur. Sipariş verebilen guest menüyü de görür. Doğrulama salt okunurdur, oturum aktivitesini **yenilemez**. Menüde gezinirken oturumu canlı tutmak frontend'in işidir: gerçek menü/sepet hareketinde `POST /api/v1/qr/guest-sessions/activity` çağrılır.
- **Hatalar.** Bilinmeyen, kapalı, süresi dolmuş veya başka restoranın guest'i: `404` + `code: "GUEST_SESSION_UNAVAILABLE"` (ProblemDetail). Yapısal hata 400, aşırı gövde 413. Kimlik/imza hatası, `Cookie`/`Origin`/`Content-Encoding` başlığı 401; yanlış scope, `restaurant_id` claim'i, hedef veya gövde bağı 403. Süre sınırında Order kanıtı alınamazsa 503. K7 hız sınırları iç servis uçlarını kapsamaz; bu uç şu an 429 üretmez. Menu tarafında 404 dışındaki her sonuç (401/403/429/5xx/zaman aşımı/bozuk yanıt) 503'tür; yeniden deneme ve önbellek yoktur.
- **Ayrım.** Order ve Waiter kimlikleri bu uçta 401 alır; Menu kimliği Order/Waiter uçlarında 401 alır. Menu öneki altındaki başka yol 403'tür.
- **Çerez.** Menu çerezi yalnız bu çağrı için kullanır; loglamaz, saklamaz, önbelleğe almaz (ADR-QR-002 §3). Rotate açık oturumları kapatmaz (mevcut davranış); eski QR'dan açılmış canlı oturum menüyü görmeye devam eder.
- **Açılış.** Uç bu PR ile hazırdır. QR'ın misafir yolları K7 ile açıldı; tarayıcıdan uçtan uca akış Menu istemcisine bağlıdır.

### Sepet aktivitesi teslimi

**POST `/api/v1/internal/qr/events/cart-activity`**. Order outbox'ındaki `CartActivityRecorded` v1 gövdesini aynen kullan: `eventId`, `eventType`, `schemaVersion`, `occurredAt`, `correlationId` (en fazla 200 karakter, opsiyonel), `restaurantId`, `tableSessionId`, `guestSessionId`, `cartId`, `activity`. Faaliyet türleri `ITEM_ADDED`, `ITEM_QUANTITY_CHANGED`, `ITEM_REMOVED`, `CART_CLEARED`. Guest tokenı gönderilmez. Yalnız başarıyla commit edilmiş sepet değişiklikleri teslim edilir.

- `204` teslim sonucu kalıcıdır. İşlenen, aynı içerikle tekrar gelen ve artık geçerli olmayan eski olaylar için dönülebilir. Yeni `eventId` ile eski zaman gönderilirse süre geriye gitmez. Geçerli olay yalnız kimi ilgilendiriyorsa onun ve ana oturumun sürelerini olay zamanına göre yeniler. Diğer misafirler etkilenmez. Kesin kapanmış veya süresi dolmuş kayıt yeniden açılmaz.
- V123'te `eventId` ve payload özeti kalıcılaşır. Makbuz ile aktivite değişimi aynı yerel transaction'a aittir. Aynı `eventId` ile farklı içerik 409. Geçersiz eşleşme 404, hatalı/eski şema veya gelecekteki zaman 400. `CLOSING` ya da gerekli Order kanıtının yokluğunda 503, makbuz rollback olur.
- Dispatcher, geçici kesintide aynı olay gövdesi ve `eventId` ile, yeni servis JWT'si imzalayarak sınırlı tekrar yapar. Yanıt kaybı ikinci bir aktiviteye dönüşmez. 400/401/403/404/409'u başarılı teslim olarak işaretleme. Hata gövdeleri güvenli `ProblemDetail` biçimindedir.

### Waiter masa temizleme

- **Waiter masa temizleme (`qr:table-clean`).** `POST /api/v1/internal/tables/{tableId}/cleaned` (Idempotency-Key = commandId, gövde `QrCleanRequestDto`: commandId, restaurantId, tableId, expectedVersion, requestedByUserId, requestedAt) ve `GET /api/v1/internal/tables/{tableId}/clean-commands/{commandId}?restaurantId=…` için Waiter servis JWT'si (`scope=qr:table-clean`, yetki `WAITER_QR_TABLE_CLEAN`) gerekir. **Temizleme komutu (POST)** ayrıca kapanıştakiyle aynı `X-Restofy-Staff-Delegation` delegasyonunu (ADMIN/WAITER, aynı restoran) ister; **durum okuması (GET)** yalnız servis kimliğiyle açılır ve `X-Restofy-Staff-Delegation` istemez. Yeni ENV yoktur. Yalnız `CLEANING` ve aktif masa, canlı (OPEN/CLOSING) ana oturumu yokken `AVAILABLE` olur. Yanıt `{commandId, status: APPLIED|DUPLICATE|REJECTED, rejectionCode, table}`; aynı commandId aynı istekle tekrarlanırsa `DUPLICATE` döner ve `table` ilk uygulamanın sonucunu gösterir (AVAILABLE, aktif, uygulanan sürüm, `currentSession` boş); masanın şimdiki hâli durum ucundadır. Kesin reddler gövdede `code` ile gelir: `TABLE_NOT_FOUND` 404; `TABLE_VERSION_CONFLICT`, `TABLE_NOT_CLEANING`, `TABLE_SESSION_ACTIVE`, `COMMAND_CONFLICT` (aynı commandId, farklı istek) 409. Reddedilen komut da kalıcı kaydedilir (`table_clean_commands`, V125); tekrarı aynı reddi verir ve durum ucu `REJECTED` + `rejectionCode` döndürür; bilinmeyen komut ya da başka masaya ait commandId 404. Diğer scope'lar, Order kimliği ve tarayıcı çerezi bu yollarda yetkisizdir; clean scope'u masa okuma ve kapatma yollarında da geçersizdir. Not: durum ucu personel token'ı istemez; böylece Waiter'ın arka plan uzlaştırıcısı sonucu sorgulayabilir.

### Oturum kapanış olayları

- **Kapanış olayı okuma (`qr:session-closure-read`).** `GET /api/v1/internal/session-closures?restaurantId=…&cursor=0&limit=100` için Waiter servis JWT'si (`scope=qr:session-closure-read`, yetki `WAITER_QR_SESSION_CLOSURE_READ`) yeterlidir; personel token'ı gerekmez, yeni ENV yoktur. Restoran doğrulanmış servis kimliğinden gelir, `restaurantId` yalnız çapraz kontroldür (uyuşmazlık 400). `cursor` ≥ 0, `limit` 1–200; aksi 400. Diğer scope'lar ve Order bu yolda yetkisizdir.
- Her oturum CLOSED ya da EXPIRED olduğunda (Waiter kapatması, QR'ın kendi süre sonu ya da kapanışı) V126 tetikleyicisi, aynı transaction içinde tek bir değiştirilemez olay yazar (`table_session_closure_events`; oturum başına en fazla bir). Yanıt `{items: [{eventId, restaurantId, tableId, tableSessionId, finalStatus, occurredAt}], nextCursor}`; olaylar artan `event_seq` sırasındadır, `nextCursor` son öğenin sırasıdır (boşsa gönderilen imleç). Waiter `nextCursor`'ı kendi tarafında kalıcı saklar ve `tableSessionId` ile idempotent işler.
- Sınırlar: imleç sıra numarasına dayanır. Eşzamanlı transaction'lar sıra dışı commit edebilir; Waiter bu yüzden periyodik olarak son imleçten biraz geriden de okumalı ya da yinelenenleri `eventId` ile yok saymalıdır. V126 öncesi kapanışlar için geri doldurma ve olay saklama/temizleme yoktur. Waiter tarafı tüketici henüz yazılmamıştır.
