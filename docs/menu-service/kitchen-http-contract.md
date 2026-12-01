# Kitchen → Menu HTTP sözleşmesi (MENU-INT-03)

**Durum:** Menu tarafı **UYGULANDI** (alıcı uçlar, servis kimliği doğrulaması, testler). Kitchen tarafı adaptörü **henüz yok**
(Nisa'nın PR #85'inde yalnız `MenuAvailabilityPort` / `MenuClosedProductsPort` sözleşmeleri ve fail-closed varsayılan var);
gerçek Kitchen → Menu uçtan uca testi **YAPILMADI**. Karar kaydı: [ADR-MENU-010](../decisions/ADR-MENU-010-kitchen-http-uclari-ve-servis-kimligi.md).
Talep ve açık sorular: [`requests/kitchen-request-01.md`](requests/kitchen-request-01.md).

Bu uçlar **yalnız iç ağdadır**: Gateway bu öneki yönlendirmez (`/api/v1/internal/menu/kitchen/**`), tarayıcıdan çağrılmaz.
İç ağda düz HTTP kullanımı ADR-ORTAK-001 istisnasına tabidir (`INTERNAL_HTTP_ALLOWED`); Menu bunu değiştirmez.

## 1. Kabul edilen varsayımlar (kanonik V1)

| Konu | Karar |
|---|---|
| `commandId` | **JSON gövdesinde**. Zorunlu `Idempotency-Key` başlığı **yoktur**. Kitchen kendi istemcisinde `Idempotency-Key` kullanıyorsa değeri `commandId` olarak iletir. |
| `expectedVersion` | **İsteğe bağlı** (K-2). Yoksa gecikmiş eski komut daha yeni durumu ezebilir (ADR-MENU-002, "dürüst sınırlar"). |
| Kapatma nedeni | `reasonCode` kapatmada **zorunlu** (mevcut Menu kuralı; K-1 açık). Yoksa `400 INVALID_COMMAND`. |
| Migration | **Yok.** K-1/K-2 kararlanana kadar şema değişmez. |
| Restoran | Yalnız doğrulanmış JWT'deki `restaurant_id`. Gövdedeki/başlıktaki/sorgudaki restoran alanı yok sayılır. |
| Bilinmeyen gövde alanları | Yok sayılır (Jackson varsayılanı); yetki veya davranış kaynağı değildir. |

## 2. Servis kimliği

`Authorization: Service <JWT>` (tek başlık). JWT **Kitchen'ın kendi RSA anahtarıyla** imzaladığı, **isteğe bağlı** bir kimliktir.

| Kural | Değer |
|---|---|
| Algoritma / anahtar | RS256, başlıkta `kid`; Menu `kid` → açık anahtar eşler. `alg=none`, HS*, bilinmeyen/boş `kid` → 401 |
| Standart claim'ler | `iss=restofy-kitchen`, `sub=kitchen-service`, `aud=restofy-menu` (**tek** audience), `token_type=service`, `jti` (küçük harf UUID) |
| Süre | `iat == nbf`, `exp - iat ≤ 30 sn`; ±5 sn saat farkı toleransı |
| Bağlama | `restaurant_id`, `method`, `target`, `body_sha256` |
| `scope` | Komut: `menu:availability-command` · Liste: `menu:closed-products-read` · Tek ürün okuma: `menu:product-availability-read` (rota başına tek scope) |
| `on_behalf_of` | Komutta **zorunlu**, okumada isteğe bağlı; varsa kanonik UUID. **Yalnız denetim** (değişikliğin yazarı); hiçbir yetki vermez |
| Anahtar → restoran | `MENU_KITCHEN_CALLER_RESTAURANTS`: anahtar başına izinli restoranlar. Girdisi olmayan anahtar **hiçbir** restoran için yetkili değildir (403). Joker yok |
| Reddedilen istek başlıkları | `Cookie`, `Origin`, `Content-Encoding`, birden fazla `Authorization` → 401 |
| Gövde sınırı | 8 KiB; `Content-Length` olmayan (chunked) gövdede de sınırlı okunur → `413 REQUEST_TOO_LARGE` |
| Tek kullanım (komut) | Her imzalı komut isteği **bir kez** kabul edilir: `jti` Menu veritabanında kalıcı kaydedilir (`kitchen_used_credentials`, V69), tüm Menu örneklerinde ortaktır ve yeniden başlatmada kaybolmaz. Aynı `Authorization` ile ikinci istek → `401 CALLER_REFUSED`, sonucu ne olursa olsun. Kitchen her isteği yeni `jti` ile imzalar; yeniden deneme yeni bir istektir. Okuma uçları (liste ve tek ürün) kimliği tüketmez |

`target` = istek yolu + **gönderildiği haliyle** sorgu dizesi (`?` dahil, varsa). `body_sha256` = gövdenin SHA-256'sı, küçük harf
hex; gövdesiz istekte boş gövdenin özeti (`e3b0c442…b855`). Komut rotasında sorgu dizesi **yasaktır** (imzalı olsa bile 403).

Hata sırası: kimlik bilgisi bozuk/yetkisiz → **401**; kimlik geçerli ama rota, scope, bağlama, `on_behalf_of` veya restoran yetkisi
uygun değil → **403**. Her ikisinde gövde `{"status":…,"title":…,"code":"CALLER_REFUSED"}`.

### ENV (yalnız `menu-service`)

| Anahtar | Biçim | Varsayılan |
|---|---|---|
| `MENU_KITCHEN_CALLER_PUBLIC_KEYS` | tek satır JSON `{"<kid>":"<Base64 X.509 RSA açık anahtar, ≥2048 bit>"}` | boş = kimseye güvenme (her istek 401) |
| `MENU_KITCHEN_CALLER_RESTAURANTS` | tek satır JSON `{"<kid>":["<restoran uuid>", …]}` | boş = hiçbir anahtar hiçbir restoranda yetkili değil (403) |

Geçersiz değer uygulamayı başlangıçta durdurur; hata **yalnız ayar adını** söyler, değeri göstermez. Yalnız açık anahtar paylaşılır.

## 3. `POST /api/v1/internal/menu/kitchen/availability-commands`

İstek (`Content-Type: application/json`):

```json
{
  "commandId": "6f1c2d9e-3b7a-4c55-9e0a-2d8f4a1b7c90",
  "productId": "0b8e5f3a-1c64-4a7d-b2e9-7f3d9a6c1e48",
  "targetStatus": "OUT_OF_STOCK",
  "reasonCode": "SOLD_OUT",
  "reasonText": "Tavuk bitti",
  "expectedVersion": 3
}
```

`targetStatus`: `AVAILABLE | OUT_OF_STOCK | TEMPORARILY_CLOSED`. `reasonText` ve `expectedVersion` isteğe bağlıdır; `AVAILABLE`
için neden gerekmez.

Başarı — **HTTP 200** (hem ilk uygulama hem tekrar için):

```json
{ "outcome": "APPLIED", "replayed": false, "status": "OUT_OF_STOCK", "version": 4 }
```

- `outcome`: `APPLIED` (durum değişti, yeni sürüm + geçmiş kaydı) veya `NO_CHANGE` (zaten o durumda; kayıt edilir, sürüm aynı).
- `replayed: true` → aynı `commandId` daha önce kabul edilmişti; **hiçbir şey yeniden uygulanmadı**, `outcome/status/version` **ilk
  yürütmenin** makbuzudur (ürünün şimdiki durumu değil).
- 200, komut ve geçmiş kaydı **commit edildikten sonra** gönderilir (servis tek transaction'dır, controller transaction açmaz).

### Kesin (definitive) ret kodları

Yalnız aşağıdaki `code` değerleri "Menu bu komutu kendisi reddetti" demektir; yeni karar yeni `commandId` ister. Reddedilen komut
**hiçbir kayıt bırakmaz**.

| HTTP | `code` | Anlamı |
|---|---|---|
| 400 | `INVALID_COMMAND` | Geçerli JSON ama kabul edilemez (eksik/yanlış değer, bilinmeyen durum, kapatmada neden yok, negatif `expectedVersion`; `expectedVersion` yalnız JSON tam sayısıdır: `1.5`, `"1"`, `1e30` veya `long` aralığını aşan sayı da buraya girer) |
| 401 / 403 | `CALLER_REFUSED` | Kitchen bu istek için kabul edilmedi (kimlik, scope, bağlama, `on_behalf_of`, restoran yetkisi, **aynı imzalı isteğin ikinci kullanımı**). Bu deneme hiçbir şey yapmadı |
| 404 | `PRODUCT_NOT_FOUND` | Ürün yok **veya başka restoranın** (iki durum ayırt edilemez) |
| 409 | `COMMAND_CONFLICT` | Aynı `commandId` farklı içerikle daha önce kullanılmış |
| 409 | `VERSION_CONFLICT` | `expectedVersion` güncel availability sürümünden farklı |
| 409 | `AVAILABILITY_MISSING` | Ürün var ama availability kaydı yok |

### Kesin **olmayan** cevaplar (sonuç belirsiz sayılmalı; **aynı `commandId`** ile yeniden denenebilir)

| HTTP | `code` | Not |
|---|---|---|
| 400 | `MALFORMED_REQUEST` | Gövde JSON değil/boş (taşıma sorunu); komut okunamadı, ret **değildir** |
| 413 | `REQUEST_TOO_LARGE` | Gövde 8 KiB'tan büyük; komut okunmadı |
| 503 | `CALLER_CHECK_UNAVAILABLE` | Tek kullanımlık kimlik kaydı yazılamadı; komut **çalıştırılmadı**. Yeni imzalı istekle aynı `commandId` tekrar gönderilebilir |
| 415 | (kodsuz) | JSON olmayan `Content-Type` |
| 5xx | (kodsuz, `incidentId`) | Beklenmeyen/altyapı hatası; komut uygulanmış **olabilir**. Aynı `commandId` ile tekrar → `replayed:true` |

Kodsuz veya tanınmayan her cevap kesin ret sayılmamalıdır (Kitchen'ın `MenuAvailabilityPort`'unda `UNAVAILABLE`).

## 4. `GET /api/v1/internal/menu/kitchen/closed-products`

Sorgu: `status` (tekrarlanabilir veya virgülle ayrılmış; `OUT_OF_STOCK`, `TEMPORARILY_CLOSED`; yoksa **ikisi de**), `page` (≥0,
varsayılan 0), `size` (1–100, varsayılan 20). `status=` (boş), `AVAILABLE`, bilinmeyen durum, sınır dışı sayı ve satır başlangıcı (`page × size`) 2 147 483 647'yi aşan sayfa → **400
`INVALID_QUERY`** (kırpılmaz).
**Sorgu dizesi JWT'deki `target` içindedir:** başka sayfa/boyut/süzgeç için aynı JWT kullanılamaz (403).

Örnek istek: `GET /api/v1/internal/menu/kitchen/closed-products?status=OUT_OF_STOCK&page=0&size=20`

```json
{
  "items": [
    {
      "productId": "0b8e5f3a-1c64-4a7d-b2e9-7f3d9a6c1e48",
      "productName": "Tavuk Şiş",
      "status": "OUT_OF_STOCK",
      "reasonCode": "SOLD_OUT",
      "reasonText": "Tavuk bitti",
      "changedAt": "2026-11-29T16:02:11.482913Z",
      "changedByUserId": "dddddddd-0000-0000-0000-000000000004",
      "version": 4,
      "active": true,
      "published": true
    }
  ],
  "totalElements": 1,
  "page": 0,
  "size": 20
}
```

Sıra `changedAt DESC, productId ASC`; yalnız JWT'deki restoran; `totalElements` aynı süzgeçle, sayfa ile aynı anlık görüntüden
(`REPEATABLE_READ`); önbellek yok (`Cache-Control: no-store`). `version`, komutun `expectedVersion` alanının karşılaştırıldığı
değerdir. `active`/`published` ham bayraktır (yorumlanmaz; K-sorusu 5 ve 6 açık). Hatalar da `code` taşır: geçersiz süzgeç veya
sayfa `400 INVALID_QUERY`, kimlik reddi `401/403 CALLER_REFUSED`; 5xx kodsuzdur. Kitchen bu okumanın 200 dışındaki her cevabını
"Menu'ye sorulamadı" sayar; kodlar bunu değiştirmez, yalnız bilgi verir.

## 4a. `GET /api/v1/internal/menu/kitchen/product-availability` (MENU-06)

Tek bir ürünün **güncel** availability durumu ve sürümü; açık (`AVAILABLE`) ürün dahil. Kitchen, komutun `expectedVersion`
alanını bu sürümle doldurur (K-2). Yalnız okur, hiçbir şey değiştirmez, kimliği tüketmez.

Sorgu: `productId` (zorunlu, UUID). Eksik, boş veya geçersiz → **400 `INVALID_QUERY`**. Ürün yoldan değil sorgudan gelir; rota
sabittir ve **sorgu dizesi JWT'deki `target` içindedir:** bir ürün için imzalanmış JWT başka ürünü okuyamaz (403). `on_behalf_of`
isteğe bağlıdır (okuma).

Örnek istek: `GET /api/v1/internal/menu/kitchen/product-availability?productId=0b8e5f3a-1c64-4a7d-b2e9-7f3d9a6c1e48`

```json
{ "productId": "0b8e5f3a-1c64-4a7d-b2e9-7f3d9a6c1e48", "status": "AVAILABLE", "version": 4 }
```

| HTTP | `code` | Anlamı |
|---|---|---|
| 200 | — | Ürünün durumu ve availability sürümü. Önbellek yok (`Cache-Control: no-store`) |
| 400 | `INVALID_QUERY` | `productId` eksik, boş veya UUID değil |
| 404 | `PRODUCT_NOT_FOUND` | Ürün yok **veya başka restoranın** (komut rotasıyla aynı; ayırt edilmez) |
| 409 | `AVAILABILITY_MISSING` | Ürünün availability kaydı yok (komut rotasıyla aynı) |
| 401 / 403 | `CALLER_REFUSED` | Kimlik, scope, bağlama veya restoran yetkisi uygun değil |

Yalnız JWT'deki restoran okunur; sorgudaki başka alanlar yetki için yok sayılır. Arşivli veya yayınsız ürün de okunur (komut onlara da
uygulanır). 5xx kodsuzdur; Kitchen bu okumanın 200, `404 PRODUCT_NOT_FOUND` ve `409 AVAILABILITY_MISSING` dışındaki her cevabını
"Menu'ye sorulamadı" sayar.

## 5. Nisa'nın PR #85 kodu ile karşılaştırma (tahmin yok)

PR #85 başı `48cf42a`. Kitchen'da **HTTP adaptörü, imzalayıcı ve Menu'ye giden istemci yoktur**; yalnız port/sözleşme tipleri vardır.

| Konu | PR #85 | Bu sözleşme | Durum |
|---|---|---|---|
| Sonuç türleri | `CONFIRMED, PRODUCT_NOT_FOUND, AVAILABILITY_MISSING, INVALID_COMMAND, COMMAND_CONFLICT, VERSION_CONFLICT, CALLER_REFUSED, UNAVAILABLE` | Aynı adlar `code` olarak birebir | **Uyumlu** |
| Makbuz | `outcome, replayed, status, version` (dört alan) | Aynı dört alan | **Uyumlu** |
| Restoran ve kullanıcı gövdede yok, kimlikte | Aynı | `restaurant_id`, `on_behalf_of` JWT'de | **Uyumlu** |
| 5xx/okunamayan cevap kesin ret değildir | `UNAVAILABLE` | Kodsuz/`MALFORMED_REQUEST`/413/415/5xx kesin değil | **Uyumlu** (adaptör `code`'a bakmalı, yalnız HTTP durumuna değil) |
| `commandId` | Kod yorumu: "client's Idempotency-Key and Menu's idempotency key" | Gövdede `commandId`, `Idempotency-Key` başlığı yok | **Belirsiz:** yorum Kitchen'ın **dış** API'sine ait görünüyor; adaptör `commandId`'yi gövdeye koymalı. Nisa onaylamalı |
| `expectedVersion` | Gönderilmiyor | İsteğe bağlı | **Uyumlu** (K-2 açık) |
| Kapatma nedeni | `null` iletilebilir | Kapatmada zorunlu → `INVALID_COMMAND` | **Çelişki riski (K-1 açık):** Kitchen neden istemezse kapatmalar reddedilir |
| Kapalı ürün öğesi | `ClosedProduct` tipi (ayrıntı Kitchen'a ait) | Yukarıdaki alanlar | **Doğrulanmadı:** alan eşlemesini Nisa'nın adaptörü yazılırken karşılaştırmak gerekir |
| Sayfa boyutu üst sınırı | Kitchen'ın kendi sınırı | 100 (geçici) | **Açık** |
