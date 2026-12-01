# ADR-MENU-006 — Order katalog sorgusu: güvenilir çağıran, tam doğru fiyat ve açık kararlar

- **Durum:** Kabul edildi ve uygulandı. İç katman (bu ADR) ile HTTP ucu, tel biçimi ve servis JWT doğrulaması ([ADR-MENU-009](ADR-MENU-009-order-katalog-http-ucu.md), 2026-11-28) Menu'de hazır; gerçek Order (PR #79 dalı) ile yerelde doğrulandı. **D-09'un resmi (hoca) onayı hâlâ bekleniyor**; uç üretimde Order açık anahtarı ve restoran yetki listesi tanımlanana kadar kapalıdır.
- **Not:** Karar 1'deki "HTTP ucu yok" ve `DenyAllOrderCallerProvider` ifadeleri 24 Kasım durumudur; güncel bağlantı aşağıda belirtilmiştir.
- **Tarih:** 2026-11-24
- **Sahip:** Menu (Merve); Order ve Auth ile ortak karar gerektirir
- **İlgili talep:** [`order-request-01.md`](../menu-service/requests/order-request-01.md) (PR #49)
- **İlgili kod:** `OrderCatalogService`, `OrderCatalogProduct`, `OrderCatalogOption`, `PriceIssue`, `CatalogMoney`,
  `TrustedOrderCallerProvider`, `RequestOrderCallerProvider` (üretim; imzası doğrulanmış istekteki çağıran), `OrderCallerFilter`

## Bağlam

Order, `MenuCatalogPort.findProducts` ile ürünün güncel adını, KDV dahil brüt fiyatını (minor birim), KDV oranını
(baz puan), seçeneklerini ve satışa uygunluğunu Menu'den ister. Menu'de Order için bugün bir uç, bir servis kimliği ve
bir tel sözleşmesi yoktur. Talep belgesi hangi noktaların koddan doğrulandığını, hangilerinin Order ile kararlaştırılacağını
ayırır. Bu ADR yalnız Menu'nun kararlardan **bağımsız** ve güvenle yapabildiği kısmı kaydeder.

## Karar

1. **İş kuralı iç katmanda, ince HTTP ucu üstünde.** `OrderCatalogService.lookup(restaurantId, productIds)` birden çok ürünü
   tek çağrıda yanıtlar. Korunmasız iç uç açılmaz: tek giriş `POST /api/v1/internal/menu/catalog/products:lookup`'tır ve
   yalnız `OrderCallerFilter` imzalı Order servis JWT'sini doğruladıktan sonra çalışır (ADR-MENU-009). Üretim sağlayıcısı
   `RequestOrderCallerProvider`'dır: çağıranı yalnız o istekte doğrulanmış kimlikten verir; doğrulanmış istek yoksa çağıran
   yoktur ve sorgu `UnauthenticatedException` (401) alır. (24 Kasım'da yerinde reddeden `DenyAllOrderCallerProvider` vardı;
   kaldırıldı.)
2. **Sıra:** doğrulanmış çağıran → istek doğrulaması → restoranın çağıranınkiyle eşitliği (`Forbidden`) → sorgu.
   Kimlik hiçbir başlık, parametre veya gövdeden okunmaz.
3. **Restoran izolasyonu.** Her sorgu `restaurant_id` taşır. Bilinmeyen id ile başka restoranın id'si aynıdır: yanıtta yoktur,
   hata yoktur. Boş, `null` içeren veya 50'den çok farklı id `InvalidProductException` (400) alır; tekrarlanan id bir kez
   yanıtlanır. **50 geçicidir** (Order sepeti 50 satır), son sınır sözleşmenin parçasıdır.
4. **Ürün durumları.** Arşivli, taslak, kategorisi kapalı ve availability'si kapalı veya kaydı olmayan ürünler **yanıtta
   yer alır, işaretli** (`published=false` / `available=false`) ve hiçbir zaman sipariş edilebilir değildir
   (`published && available` = `ProductEligibility.canOrder`). Arşivlilerin yanıttan çıkarılması Order sorusudur ve güvenlik
   özelliğini değiştirmez.
5. **Fiyat tam doğru ya da yok.** Ham değerler (`basePrice`, `priceIncludesVat`, `vatRatePercent`) her zaman tam verilir.
   Türetilen `grossPriceMinor` yalnız fiyat KDV dahilse, para biriminin kendi minor hane sayısında tam ifade ediliyorsa ve
   Order'ın 10¹² sınırı içindeyse verilir; aksi hâlde `null` ve `priceIssue` nedeni (`VAT_EXCLUSIVE`,
   `PRECISION_EXCEEDS_CURRENCY`, `UNSUPPORTED_CURRENCY`, `AMOUNT_OUT_OF_RANGE`). Para birimi **ilk** denetlenir: Menu her
   `[A-Z]{3}` kodunu saklayabildiği için desteklenmeyen kod (ör. `XAU`, `AAA`) KDV dahil de hariç de `UNSUPPORTED_CURRENCY`
   alır; Order bu işaret olmadan gelen desteklenmeyen kodu geçersiz yanıt sayar. **KDV hariç fiyattan brüt üretilmez,
   yuvarlama yapılmaz (D-08 açık).** `taxRateBps` yalnız yüzde tam sayı baz puansa verilir (8,25 → 825), kesirli ise `null`.
   Seçenek farkı aynı kuralları izler; sıfır fark her zaman `0`.
6. **`priceVersion` üretilmez.** Mantığı kararlaştırılmadı; `null` kalması Order'ın mevcut davranışıdır.
7. **Seçenekler.** Aktif olmayanlar `active=false` ile listelenir (Order sorusu 4.3); sıra `sortOrder`, ad, id.
8. **Tek anlık görüntü.** Sorgu `REPEATABLE_READ` salt okunur transaction'dadır; bir yanıttaki ürünler aynı veritabanı
   anındandır. Bu bir rezervasyon değildir: yanıttan sonra kapanan ürünün siparişi geri alınmaz (`architecture.md` §5.2).
   Önbellek yoktur; fiyat veya availability değişikliğinden hemen sonra yeni değer döner.

## Kararların durumu

Talep belgesinin 6. bölümündeki sorular Order tarafından yanıtlandı ve uygulandı (talep belgesi bölüm 10, ADR-MENU-009):
uç biçimi ve 50 sınırı, minor tutar ve baz puan KDV, `priceVersion` üretilmemesi, arşivli ürün ve pasif seçenek,
`availabilityStatus` gönderilmemesi, servis JWT modeli ve `kid` bazlı restoran yetkisi, iki ENV ve Compose bağlantısı.

**Hâlâ açık:** D-09'un resmi (hoca) onayı; gerçek açık anahtar ve restoran listesinin ortak ortamda tanımlanması; üretim
TLS'i; anahtar dağıtımı/rotasyonu; hız sınırı.

## Sonuçlar

- İş kuralları ve testleri bu katmanda; HTTP katmanı ve kimlik sağlayıcısı ADR-MENU-009'da eklendi.
- Menu veritabanında, migration'da ve başka serviste değişiklik yoktur. ENV: `MENU_ORDER_CALLER_PUBLIC_KEYS`,
  `MENU_ORDER_CALLER_RESTAURANTS` (ADR-MENU-009).
- Kapsam dışı: Menu → Order olayları (D-10), stok ayırma, varyasyon grupları, Kitchen servis kimliği uygulaması.
