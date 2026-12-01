# ADR-MENU-011 — Menu API hız sınırı (rate limiting)

- **Durum:** Kabul edildi (geliştirme aşaması). **Limit değerleri ekip onayı bekliyor**; çoklu instance tutarlılığı PostgreSQL ile sağlanır, Redis/Gateway çözümü yoktur
- **Tarih:** 2026-11-25; güncelleme 2026-12-01 (PR #56 incelemesi)
- **Numara:** İlk taslakta ADR-MENU-009 idi; aynı numarayı Order katalog ucu kararı ([ADR-MENU-009](ADR-MENU-009-order-katalog-http-ucu.md)) aldığı için 011 olarak yeniden numaralandı (010 Kitchen'da).
- **Sahip:** Menu (Merve)
- **İlgili kod:** `RateLimiter`, `RateLimitSettings`, `RateLimitScope`, `RateLimitSubjects`, `PostgresRateLimitStore`, `PublicRateLimitInterceptor`, `AdminRateLimitInterceptor`, `RateLimitWebConfiguration`, `ClientAddressResolver`, `VerifiedGuestClient`, migration `V68`
- **Dayanak:** `docs/SECURITY.md` §12, [ADR-WAITER-002](ADR-WAITER-002-misafir-cagri-hiz-siniri.md), [ADR-AUTH-002](ADR-AUTH-002-rate-limit-ve-kilitler.md), [ADR-QR-002](ADR-QR-002-security.md) K7

## Bağlam

Menu müşteriye açık okuma uçları ve personel yönetim uçları sunar; ikisinde de hız sınırı yoktu (README "Hız sınırı yok"). Repoda ortak bir hız sınırı altyapısı **yoktur**: Compose ve `.env.example`'da Redis yok, Gateway'de limit kuralı yok, "güvenilir proxy" ve istemci IP'si kararı verilmedi (SECURITY.md §12: `X-Forwarded-For` doğrudan güvenilmez). Ekip emsali: Waiter sayacı veritabanında tutar ve IP kullanmaz; Auth'un bellek içi sınırlayıcıları instance başına sayar, dolunca eski anahtarı siler; QR K7 "depo kesintisi sessizce sınırsız erişime dönmeyecek" der.

## Karar

1. **Sayaç Menu'nun kendi PostgreSQL'inde.** `api_rate_limit_windows (scope, subject, window_start, request_count)` (V68). Her istek tek bir atomik `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` ile sayılır; eşzamanlı istekler (farklı instance'larda da) farklı sayı alır. Pencere ve kalan süre **veritabanı saatiyle** hesaplanır, instance saatleri önemsizdir. Yeni altyapı, yeni ENV ve başka servisin veritabanı yoktur.
2. **Sayaç anahtarı yalnız sunucunun doğruladığı değerlerden.** Kapsam (`RateLimitScope`) ve konu: doğrulanmış restoran kimliği, doğrulanmış aktör (restoran + kullanıcı), QR'ın doğruladığı guest kimliğinin tek yönlü özeti (SHA-256, kimliğin kendisi saklanmaz) veya istemci adresi (`ClientAddressResolver`, karar 10). İstemcinin gönderdiği başlık, parametre veya gövde hiçbir zaman sayaç anahtarı değildir; her konu kısa ve sabit biçimlidir, tablo istemci metniyle doldurulamaz.
3. **Üç sınıf.**

| Sınıf | Kapsam ve anahtar | Varsayılan (öneri) |
|---|---|---|
| Müşteri menüsü | Doğrulanmış guest (tek istemci): `PUBLIC_GUEST` (guest kimliği özeti), önce sayılır | 120 / 60 sn |
| | Doğrulanmış restoran: `PUBLIC_RESTAURANT` (restoran, tüm müşteriler) | 600 / 60 sn |
| | Kimsenin doğrulamadığı istek: `PUBLIC_UNVERIFIED` (istemci adresi) | 30 / 60 sn |
| Yönetim | Okuma: `ADMIN_READ` (kullanıcı) ve `ADMIN_RESTAURANT_READ` (restoran, **yalnız ADMIN**) | 120 ve 600 / 60 sn |
| | Yazma: `ADMIN_WRITE` (kullanıcı) ve `ADMIN_RESTAURANT_WRITE` (restoran, **yalnız ADMIN**) | 30 ve 150 / 60 sn |
| | Doğrulanmış aktör yok: `ADMIN_UNVERIFIED` (istemci adresi) | 20 / 60 sn |
| İç servis | `INTERNAL_RESTAURANT` (doğrulanmış restoran) | 600 / 60 sn |

   Değerler `restofy.menu.rate-limit.*` **özellikleridir** (ENV değil; Spring gevşek bağlama ile `RESTOFY_MENU_RATELIMIT_...` olarak da verilebilir). Koda gömülü varsayılan ve kapatma anahtarı yoktur: eksik, sıfır veya aralık dışı değer (`1..1.000.000` istek, `1..3600` sn) uygulamayı başlatmaz.
4. **Restoran izolasyonu.** Bir restoranın bütçesi diğerinin sayacına dokunmaz. Doğrulanmamış istek doğrulanmış restoranın bütçesini harcayamaz ve tersi de geçerli. Yönetimde kullanıcı kendi bütçesinden sonra restoranın bütçesine sayılır; kendi bütçesini aşan kullanıcı restoranınkini harcamaz. **Restoranın yönetim bütçesine yalnız ADMIN sayılır** (PR #56 incelemesi): güvenlik zinciri yalnız doğrulanmış personel ister, rol servis katmanında denetlenir; aksi hâlde 403 alan WAITER/KITCHEN istekleri restoranın bütçesini tüketip ADMIN'i 429'a düşürebiliyordu. Diğer roller kendi kullanıcı bütçelerinden yine sayılır. Müşteride istemci, kendi bütçesinden sonra restoranın bütçesine sayılır; bütçesini aşan istemci restoranınkini harcamaz.
5. **Yanıt.** Aşımda `429 Too Many Requests`, `Retry-After` (pencerenin bitimine kalan saniye, en az 1), `Cache-Control: no-store`, sabit RFC 9457 gövdesi. Hangi sayaç, anahtar veya limit olduğu yazılmaz.
6. **Fail-closed.** Sayaç sayılamazsa (veritabanı hatası, `null` yanıt) istek **geçirilmez**: `503`, `Retry-After` (`fail-closed-retry-after-seconds`, öneri 5). "Sayamadım" asla "limit altında" sayılmaz.
7. **Yer.** İki MVC interceptor (müşteri: `/api/v1/menu/public/**`, yönetim: diğer `/api/v1/menu/**`), Spring'in kendi yol kalıplarıyla, controller'dan **önce** ve DB transaction'ından **önce** (sayaç bağlantısı transaction içinde tutulmaz, havuz kilitlenmesi riski yok). Güvenlik zincirinden sonra çalışırlar: girişsiz (401) ve CSRF'siz (403) istekler sayılmaz.
8. **İdempotency bozulmaz.** Reddedilen istek işlenmeden döner; hiçbir şey yazılmaz. Aynı istek sonra tekrar gönderilince bir kez uygulanır, üçüncü gönderim sürüm çakışması (409) olur. Testle doğrulanır (availability değişimi).
9. **İç servis politikası hazır, bağlı değil.** `RateLimiter.requireServiceCall(restaurantId)` ve `INTERNAL_RESTAURANT` bütçesi vardır. Order katalog ucu (`dev`, [ADR-MENU-009](ADR-MENU-009-order-katalog-http-ucu.md)) ve Kitchen uçları (PR #50) artık var ama bu bütçeyi **henüz kullanmıyor**; bağlanması, çağıran doğrulandıktan sonra ve iş yapılmadan önce yapılacak ayrı bir iştir (Kitchen'da komutun kalıcı idempotency'siyle etkileşimi de o zaman netleşir).
10. **İstemci adresi (Gateway güven sınırı).** Gateway (`ClientAddressHeaderFilter`) istemcinin gönderdiği `X-Forwarded-For`,
    `Forwarded` ve `X-Real-IP` başlıklarını siler ve gerçek eş adresini `X-Forwarded-For`'a ekler; Auth ve QR bunu yalnız Gateway'in
    sabit adresinden (`*_TRUSTED_PROXY_CIDRS`, Compose: `10.213.0.10/32`) gelen bağlantıda ve sağdan okur. Menu aynı kuralı
    uygular (`ClientAddressResolver`, `MENU_TRUSTED_PROXY_CIDRS`): Menu'nün portu Gateway'siz de erişilebilir (ana makine port
    bağlaması, ağdaki diğer konteynerler), bu yüzden başlık koşulsuz güvenilmez; Gateway'den gelmeyen bağlantıda soket adresi
    kullanılır. `Forwarded` ve `X-Real-IP` hiç okunmaz. Sıfır önekli CIDR ve konteynerin eş adresini başlıktan yeniden yazması
    (`server.forward-headers-strategy`, Tomcat RemoteIp) başlangıçta reddedilir. Eski "güvenilir proxy kararı yok, yalnız
    `getRemoteAddr()`" notu bu kararla geçersizdir.
    - **Compose ile uyum (doğrulandı, 2026-12-01):** `restofy_network` alt ağı `10.213.0.0/24`; Gateway'in adresi sabit
      `10.213.0.10` (`ipv4_address`); diğer konteynerler yalnız `10.213.0.128/25` aralığından adres alır, yani `.10` başka bir
      konteynere verilemez. Gateway Menu'ye `MENU_SERVICE_URL` (`http://menu-service:8080`) ile aynı ağ üzerinden gider, bu
      yüzden Menu'nün gördüğü eş adresi `10.213.0.10`'dur. Ana makineden yayınlanmış porta gelen istek Docker'ın köprü adresiyle
      (`10.213.0.1`) görünür ve güvenilmez. Compose varsayılanı bu yüzden yalnız `10.213.0.10/32`'dir (tek adres, genişletilmedi);
      Auth ve QR aynı değeri kullanır.
    - **Ortak ortam ve üretim farklı olabilir:** Compose dışındaki bir ortamda (başka Docker ağı, orkestratör, önde ek bir
      proxy/yük dengeleyici) Gateway'in Menu'nün gördüğü adresi farklıdır. Orada `MENU_TRUSTED_PROXY_CIDRS` o ortamın
      **yalnız Gateway** adresine ayarlanmalıdır. Ayar boşsa başlık yok sayılır (güvenli; doğrulanmamış istekler tek bütçeyi
      paylaşır). Ayar Gateway dışındaki adresleri kapsarsa o adreslerden gelen her bağlantı istemci adresini seçebilir; bu
      yüzden geniş aralık verilmemelidir (sıfır önek zaten reddedilir).
    - **Onay:** `MENU_TRUSTED_PROXY_CIDRS` yeni bir ENV'dir; `docs/SECURITY.md` gereği ekip onayı gerekir (henüz alınmadı).

## Seçenekler

| Seçenek | Artı | Eksi | Sonuç |
|---|---|---|---|
| Bellek içi (Auth'taki gibi) | Hızlı, yazma yok | Instance başına sayar (N instance, N× limit); tabloyu saldırgan doldurabilir | Seçilmedi |
| Redis | Düşük gecikme, yazma yükü yok | Repoda yok; yeni bağımlılık, ENV ve işletim onayı gerekir | Üretimde çalışıyormuş gibi gösterilmez; ortak karar bekler |
| Gateway'de | Servis kodundan bağımsız | Gateway'de kural yok; restoran/kullanıcı bazlı doğrulanmış kimlik orada yok | Ayrıca gereklidir, yerine geçmez (QR K7) |
| **Menu'nun PostgreSQL'i** | Yeni altyapı yok; instance'lar arası tutarlı; atomik | Sayılan istek başına bir yazma; çok yoğun bir restoran için sıcak satır | **Seçildi** |

## Sonuçlar ve bilinen sınırlar (gizlenmiyor)

- **Sabit pencere:** pencere sınırında bir istemci bütçesinin yaklaşık iki katını kullanabilir.
- **Yazma yükü:** her sayılan istek bir DB yazısıdır; sıcak bir restoran anahtarı satır kilidinde sıraya girer. Yük artarsa Redis veya Gateway düşünülmelidir. Bitmiş pencereler (2 saatten eski) instance başına en çok dakikada bir silinir.
- **Müşteri bütçesi restoran ve istemci başınadır** (PR #56 incelemesi). Tek bir istemci (bir guest oturumu) restoranın bütçesini tüketip diğer müşterileri 429'a düşüremez. Bir istemci QR'ın açmasına izin verdiği kadar guest oturumu açabilir; bunun sınırı QR'dadır (K7: tarama ve açılış limitleri, ana oturumda en çok 20 aktif guest). Guest doğrulaması (QR çağrısı) hız sınırından **önce** çalışır, çünkü bütçe doğrulanmış restorandan seçilir; QR'ın Menu'ye özel iç ucu K7 kapsamında değildir.
- **Doğrulanmamış istek bütçesi istemci adresinedir**, ama yalnız `MENU_TRUSTED_PROXY_CIDRS` Gateway'i gösteriyorsa (Compose varsayılanı). Bu ayar boşsa Gateway arkasında herkes Gateway'in adresine düşer ve bu bütçe ortak olur (eski davranış). Aynı ağı (NAT) paylaşan müşteriler aynı adres bütçesini paylaşır; hiçbir veri dönmediği için kabul edildi.
- **Sıralama:** MENU-INT-04'ün guest doğrulama interceptor'ı (PR #55, `dev`'de) bu interceptor'lardan önce çalışır; burada sıra `100` ile açıkça geç tutuldu. Çözümleyici ağ çağrısı yapmamalıdır (bu interceptor onu bir kez daha sorar).
- **MENU-INT-01 ile uyum:** yönetim interceptor'ı aktörü `CurrentActorProvider` portundan alır (Auth `staff-v1` çerezi). Testler gerçek personel CSRF kanıtını (`restofy_csrf` çerezi + `X-CSRF-TOKEN` + `Origin`, `StaffRequests.csrf()`) kullanır; koruma zayıflatılmadı.
- **Doğrulanmadı:** iki gerçek JVM instance ile uçtan uca deneme ve yük testi yapılmadı. Çoklu instance davranışı aynı veritabanını paylaşan iki store örneği ve eşzamanlı istek testleriyle sınandı. Varsayılan değerler ürün/operasyon onayı bekler.
- **Test profili** limitleri yükseltir (`src/test/resources/config/application-test.properties`), çünkü mevcut paketler tek test restoranına dakikada binlerce istek yollar. Gerçek varsayılanlar `RateLimitSettingsTests` ile ayrı sınanır.
