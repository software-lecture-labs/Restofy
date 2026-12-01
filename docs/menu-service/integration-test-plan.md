# Menu Service entegrasyon test planı (MENU-INT-06)

- **Sahip:** Menu (Merve)
- **Tarih:** 1 Aralık 2026 (ilk sürüm 25 Kasım 2026)
- **Temel alınan kod:** `origin/dev` @ `a9bd321` + bu PR
- **Kardeş belge:** [Entegrasyon rehberi](integration-guide.md)

## 1. Adlandırma: neye ne denir

| Ad | Anlamı |
|---|---|
| **E2E (gerçek servisler)** | Ayrı süreçler olarak çalışan gerçek Auth, QR, Menu, Order ve Kitchen JVM'leri, gerçek PostgreSQL, gerçek HTTPS ve gerçek imzalı servis kimlikleri. Yalnız `ops/tests/menu-e2e.mjs` |
| **Sözleşme / API testi** | Gerçek Menu (HTTP, güvenlik zinciri, PostgreSQL), karşı servis yok; imzalayıcı testte bağımsız yazılmış (ör. `KitchenCallerSecurityApiTests`, `OrderCatalogEndpointApiTests`) |
| **STAND-IN** | Karşı servisin kimliği `src/test` içindeki sahte sağlayıcıyla verilir (ör. `CrossSurfaceAvailabilityJourneyTests`). Menu'yu sınar, karşı servisi sınamaz; E2E diye adlandırılmaz |
| **Açılış (smoke) testi** | Üretim bağlaması, anahtar yok: her kapının kapalı olduğu (`ProductionWiringHttpSmokeTests`) |

## 2. Durum etiketleri

`PASS` gerçekten çalıştı ve geçti · `SKIP` önkoşul yok, çalışmadı, **başarı sayılmaz** · `BLOKE` karar veya başka ekibin işi bekleniyor ·
`DOĞRULANMADI` hiç denenmedi.

## 3. Gerçek servislerle E2E — `ops/tests/menu-e2e.mjs`

Order ekibinin `ops/tests/order-e2e.mjs` düzeneğiyle aynı yapı: tek kullanımlık PostgreSQL konteyneri, koşuda üretilen RSA anahtarları,
geçici self-signed HTTPS; `.env` okunmaz/yazılmaz, sırlar yazdırılmaz, sonunda konteyner ve anahtar dosyaları silinir.

**Koşu (1 Aralık 2026, Java 25, `postgres:17`):** `dev` `a9bd321` + bu PR'ın jar'ları; Kitchen için Kitchen PR #85'in `a1d067e` ucundan
üretilen jar (o PR'a dokunulmadı). Sonuç: **21 PASS, 0 FAIL, 0 SKIP**. Kitchen jar'ı verilmeden koşu: **14 PASS, 7 SKIP (K1–K7), 0 FAIL**.

| # | Senaryo | Sonuç |
|---|---|---|
| S0 | Auth, QR, Menu, Order, Kitchen JVM'leri HTTPS ile ayağa kalkar | PASS |
| A1 | Gerçek Auth: ADMIN, WAITER, KITCHEN girişi | PASS |
| M1 | Gerçek Auth çereziyle kategori ve iki ürün oluşturma, yayınlama (CSRF + Origin) | PASS |
| M2 | Çerezsiz yönetim isteği 401; CSRF kanıtsız yazma 403 | PASS |
| M3 | WAITER/KITCHEN yönetim yazması 403 ve restoranın ADMIN yazma bütçesini tüketmez (#56); ADMIN yazması 201 | PASS (sayaç 5→5) |
| M4 | Sahte `X-Restaurant-Id` / `X-Role` yetki vermez | PASS |
| Q1, G1 | QR masası ve QR kodu; gerçek guest oturumu (`restofy_guest`) | PASS |
| P1 | Menu → QR: guest çereziyle müşteri menüsü 200 | PASS |
| P2 | Çerezsiz, başka restoranı adlandıran URL, sahte çerez: 404, veri sızmaz | PASS |
| P3 | Guest bütçesi sayacı guest kimliğinin SHA-256 özetiyle; kimlik saklanmaz (#56) | PASS |
| O1 | Order → Menu: sepet fiyatı Menu kataloğundan (2 × 1300 = 2600) | PASS |
| O2 | Katalog ve Kitchen uçları imzasız 401 | PASS |
| K1 | KITCHEN personeli Kitchen'dan ürünü kapatır → Menu `APPLIED`, Menu'de `OUT_OF_STOCK/1` | PASS |
| K2 | Aynı `Idempotency-Key` ve gövde → Menu replay (`replayed:true`), ikinci komut veya geçmiş kaydı yok | PASS |
| K3 | Kapanış müşteri menüsüne (`canOrder=false`) ve Order'a (409) yansır | PASS |
| K4 | Kitchen kapalı ürün listesini Menu'den okur | PASS |
| K5 | Yeniden açma → `AVAILABLE/2`, müşteri menüsü `canOrder=true`, Order sepete ekler | PASS |
| K6 | Her Kitchen komutu ayrı, tek kullanımlık imzalı kimlikle geldi (`kitchen_used_credentials`, #50) | PASS (3 kayıt) |
| K7 | Kitchen'da ADMIN yazamaz, WAITER erişemez | PASS |
| L1 | Hiçbir servis logunda JWT, özel anahtar, guest kimliği veya parola yok | PASS |

**Yapılmayan (DOĞRULANMADI):** paylaşılan Docker ortamı, Gateway ve tarayıcı üzerinden akış; Compose iç ağında TLS; iki Menu örneğiyle
çoklu instance ve yük testi; Kitchen'ın `dev` sürümü (Menu istemcisi yalnız PR #85'te).

## 4. Menu içindeki entegrasyon testleri (bu PR)

| Test | Tür | Ne sınar |
|---|---|---|
| `CrossSurfaceAvailabilityJourneyTests` (11) | STAND-IN | Kitchen komutu, personel API'si ve müşteri menüsü arasında tutarlılık; replay tarihsel makbuzdur; personel ve servis kimliği birbirinin yerine geçmez; restoran izolasyonu; eşzamanlı personel/Kitchen yazımı. Personel yazmaları gerçek CSRF kanıtıyla (`StaffRequests.csrf()`) |
| `ProductionWiringHttpSmokeTests` (7) | Açılış | Gerçek gömülü sunucu, anahtar yok: Order ve Kitchen iç uçları her yöntemde **tam 401**, diğer yollar zincirinin tam reddi (okuma 401, yazma 403); hiçbir şey okunmaz veya yazılmaz; hata ve kapalı araçlar bir şey sızdırmaz |

Her yönün kendi sözleşme testleri ilgili PR'lardadır (Auth #46, Order #49, Kitchen #50, QR #55, Hız sınırı #56).

## 5. Çalıştırılan komutlar ve sonuçlar (1 Aralık 2026)

| Komut | Sonuç |
|---|---|
| `sh ./pre-push/pre-push.sh menu-service` | Bkz. PR açıklaması (Menu test sayısı ve kapsam) |
| `node ops/tests/menu-e2e.mjs` (Kitchen #85 jar'ıyla) | 21 PASS, 0 FAIL |
| `node ops/tests/menu-e2e.mjs` (Kitchen jar'ı yok) | 14 PASS, 7 SKIP, 0 FAIL |
| SonarQube (yerel, `restofy-backend`) | Issue #89'daki 20 bulgu giderildi; ayrıntı PR açıklamasında |

## 6. Yeni bir entegrasyon açıldığında

1. Sözleşme testini Menu'de yaz (gerçek PostgreSQL, bağımsız imzalayıcı, her ret durumu için tam HTTP kodu).
2. `ProductionWiringHttpSmokeTests`'e yeni yolu ekle: anahtar yokken tam 401.
3. `menu-e2e.mjs`'e gerçek servisle bir adım ekle; önkoşulu yoksa `SKIP` olarak raporla, asla `PASS` değil.
