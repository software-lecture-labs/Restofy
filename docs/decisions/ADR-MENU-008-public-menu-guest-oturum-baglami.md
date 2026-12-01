# ADR-MENU-008 — Public menü: restoranın QR guest-oturum doğrulamasından alınması (altyapı)

- **Durum:** Kabul edildi ve uygulandı. QR'ın Menu'ye özel iç ucu ve Menu servis kimliği sözleşmesi PR #65 ile (26 Kasım 2026), QR hız sınırları (K7) ve misafir yollarının açılması PR #71 ile (27 Kasım 2026 UTC) `dev`'e girdi. Menu'da **gerçek QR HTTP istemcisi** (`QrGuestSessionVerifier`) ve servis JWT imzalayıcısı var; ENV ve Docker Compose bağlantısı tamam. Geçerli anahtar ve yapılandırma varsa gerçek doğrulayıcı kullanılır; anahtar tanımlı değilse bağlantı **kapalıdır** (fail-closed, her müşteri isteği 404). D-09'un resmi (hoca) onayı ve ortak ortam/tarayıcı E2E'si açık
- **Tarih:** 2026-11-25 (ilk karar), 2026-11-27 (gerçek QR istemcisi), 2026-12-01 (PR #55 incelemesi: anahtar koşulu ve belge güncellemesi)
- **Sahip:** Menu (Merve); doğrulayıcı QR (Alper), servis kimliği Auth (Kerem)
- **İlgili kod:** `GuestToken`, `GuestSessionVerification`, `GuestSessionVerifier`, `PublicGuestScopeInterceptor`, `GuestSessionRestaurantScopeResolver`, `NotConnectedGuestSessionVerifier`, `PublicGuestCookie`, `VerifiedGuestScope`, `PublicMenuWebConfiguration`, `QrGuestSessionVerifier`, `QrRequestSigner`, `QrGuestSessionVerifiers`, `QrGuestVerifierConfiguration`
- **Talep:** [qr-request-01](../menu-service/requests/qr-request-01.md) (QR'dan beklenen kararlar orada)

## Bağlam (karar anındaki durum, 25 Kasım 2026)

> Bu bölüm kararın yazıldığı günü anlatır. Sonrasında değişenler: Menu servis kimliği ve Menu'ye özel iç uç PR #65 ile geldi, müşteri yolları PR #71 ile açıldı, Menu'da gerçek istemci eklendi. Güncel durum: "MENU-INT-04 güncellemesi" ve "PR #55 incelemesi" bölümleri.

[ADR-MENU-001](ADR-MENU-001-musteri-menusu-guven-modeli.md) müşteri menüsünün restoranını `PublicRestaurantScopeResolver` portuna bıraktı ve üretimde fail-closed (404) yaptı. Restoranı güvenilir biçimde QR bilir; ama QR'ın müşteri yolları kapalıdır, iç guest doğrulama ucu yalnız Order'ın servis kimliğini kabul eder ve Menu için tanımlı bir servis kimliği yoktur. Alper önerilen sözleşmeyi henüz onaylamadı. Bu ADR, **karardan bağımsız** olarak yazılabilen Menu altyapısını kaydeder; QR çağrısını, servis kimliğini ve QR'sız menüyü uydurmaz.

## Karar

1. **Doğrulama transaction'dan önce, web katmanında.** `PublicGuestScopeInterceptor`, yalnız `/api/v1/menu/public/**` için controller'dan önce guest kimliğini `GuestSessionVerifier`'a sorar ve sonucu istek özniteliğine yazar. Menü okuması `REPEATABLE READ` transaction içinde çalışır; QR'a ağ çağrısı orada yapılırsa yavaş bir QR veritabanı bağlantısını tutardı. Çözümleyici yalnız bellekteki sonucu okur, G/Ç yapmaz. Mevcut servis ve controller imzaları değişmedi.
2. **Üç sonuç, dördüncüsü yok.** `Verified(restaurantId)`: güvenilir kaynak onayladı (sıfır UUID olamaz). `Rejected`: kaynak açıkça reddetti. `Unavailable`: karar verilemedi (ulaşılamıyor, zaman aşımı, Menu'nun kimliği reddedildi, hız sınırı, bozuk yanıt). Doğrulayıcı istisna fırlatırsa veya `null` dönerse `Unavailable` sayılır: hata asla başarı ya da ret sayılmaz.
3. **Restoranı yalnız doğrulanmış sonuç belirler.** Üretim çözümleyicisi (`GuestSessionRestaurantScopeResolver`) bir referansı yalnız şu iki koşul birlikte sağlanırsa güvenilir sayar: isteğin guest kimliği doğrulanmış **ve** URL'deki referans o restoranın kanonik UUID'si. URL, başlık, sorgu, gövde, `Authorization`, başka çerezler ve çerezdeki değer restoran kimliği sayılmaz. Doğrulanmış restoranın dışındaki bir restoranı URL ile seçmek, doğrulanmamış restoranla aynı 404'tür.
4. **Çerez.** Yalnız `restofy_guest` adlı **tek** ve 43 karakterlik URL-safe çerez kimlik sayılır (ADR-QR-002 K3). Hiç, biçimsiz veya aynı isimli iki çerez "kimlik yok" demektir ve QR'a sorulmaz. Kimlik (`GuestToken`) metne çevrilince kendini gizler; yanıta, URL'ye, loga ve istisna metnine girmez.
5. **QR'a gereksiz soru yok.** Kimlik yoksa veya URL referansı kanonik UUID değilse (hiçbir zaman doğrulanmış restoranla eşleşemez) QR'a sorulmaz.
6. **HTTP eşlemesi.** `Verified` + eşleşen URL: menü (200). `Rejected`, kimlik yok, eşleşmeyen veya biçimsiz referans: ADR-MENU-001'deki aynı 404. `Unavailable`: `503`, sabit metin, `no-store`, **hiçbir menü verisi ve önbellek yok**; 404 ile karıştırılmaz.
7. **Anahtar yoksa varsayılan kapalı; gerçek istemci yalnız anahtar tanımlıysa devreye girer.** `MENU_QR_CALLER_PRIVATE_KEY` boşken `NotConnectedGuestSessionVerifier` her kimliği `Rejected` yapar: hiçbir şey doğrulanmaz ve eski `DenyAll` çözümleyicinin davranışı (her müşteri isteği 404) sürer. `PublicGuestSessionProductionWiringTests` bunun bekçisidir: iyi biçimli çerez ve restoranın gerçek UUID'siyle bile 404. Anahtar doluysa `QrGuestSessionVerifier` birincil doğrulayıcıdır.
8. **Güvenlik zinciri değişmedi.** `MenuSecurityConfiguration` (müşteri zinciri yalnız `GET`) ve yönetim uçları olduğu gibidir; interceptor yönetim uçlarına uygulanmaz ve guest çerezi yönetim yetkisi vermez.

## Seçenekler

| Seçenek | Artı | Eksi | Sonuç |
|---|---|---|---|
| Çözümleyici içinde QR çağrısı | Port imzası aynı kalır | QR çağrısı sırasında DB bağlantısı tutulur; yavaş QR havuzu tüketir | Seçilmedi |
| Port imzasını (`resolve(ref, token)`) değiştirmek | Açık | Tüm servis imzaları ve servisleri doğrudan çağıran birkaç test sınıfı değişir | Seçilmedi |
| **Web katmanında doğrulama + istek özniteliği** | Imzalar değişmez; G/Ç transaction dışında; çözümleyici saf | Gizli bir istek bağlamı vardır (tek yerde, bu ADR'de belgeli) | **Seçildi** |

## Yapılmayanlar ve sınırlar (gizlenmiyor)

> İlk iki madde ve "Önbellek ve yeniden deneme" maddesi **karar anındaki durumdur (25 Kasım)**; güncel karşılıkları köşeli parantez içinde.

- **Karar anında QR'a gerçek HTTP istemcisi yoktu;** önerilen uç bir taslaktı ve servis kimliği olmadan çağrı yazılmadı. [Güncel: QR sözleşmesi PR #65 ile verildi, gerçek istemci 27 Kasım'da eklendi.]
- **`restofy_guest` adı QR kodundan alındı;** karar anında bir tüketici servisin bu çerezi okuması ADR-QR-002 §3'te açık soruydu. [Güncel: Alper 26 Kasım 2026'da karar verdi: Menu çerezi yalnız QR'ın Menu'ye özel iç ucuna sormak için kullanır, loglamaz, saklamaz, önbelleğe almaz. Çerezin değeri tek başına hiçbir yetkiye dönüşmez.]
- **URL referansı = restoran UUID'si** kuralı Menu'nun geçici kuralıdır. Restoran kaydı (Admin) gelirse ve slug kullanılırsa yeniden değerlendirilir.
- **QR'sız menü etkinleştirilmedi** (talep, madde 6).
- **Önbellek ve yeniden deneme yok.** [Güncel: QR rehberiyle uyumlu karar olarak kaldı.]
- Restoranın açık/kapalı durumu (Admin) okunamaz; müşteri menüsü bunu yansıtmaz.
- `MenuSecurityConfiguration` ve README'ye dokunulmadı (MENU-INT-01 dalıyla çakışmamak için). README'deki "fail-closed port" anlatımı, anahtar tanımlı değilken hâlâ doğrudur.

## MENU-INT-04 durumu (25 Kasım 2026, karar anındaki durum)

> Tarihsel kayıt. "Bekliyor" satırları sonradan tamamlandı; güncel tablo için aşağıdaki "PR #55 incelemesi" bölümüne bakın.

**KISMİ (25 Kasım).** Menu tarafı hazır ve testliydi; gerçek doğrulama QR kararlarına ve servis kimliğine bağlıydı.

| Parça | Durum |
|---|---|
| Menu: restoran bağlamı çözümleme altyapısı, port, hata ayrımı, fail-closed varsayılan | Tamam, testli |
| QR'a gerçek istemci | 25 Kasım: bekliyordu (QR sözleşmesi + D-09). Güncel: **uygulandı** (27 Kasım) |
| Müşteri endpoint'lerinin gerçek restoranla çalışması | 25 Kasım: bekliyordu. Güncel: anahtar ve yapılandırma tanımlıysa **çalışır** (gerçek QR ile yerelde doğrulandı); tanımlı değilse 404 |
| Çerezin Gateway'den Menu'ya taşınması, ortak ortamda uçtan uca deneme | Doğrulanmadı |

## MENU-INT-04 güncellemesi (27 Kasım 2026): gerçek QR istemcisi

QR tarafı PR #65 ile `dev`'e girdi (Alper; Auth tarafından "itirazım yok", D-09'un son kararı hocada). Menu tarafında
`GuestSessionVerifier` portuna gerçek HTTP istemcisi bağlandı. Önceki karar maddeleri (üç sonuç, web katmanında doğrulama,
restoranı yalnız doğrulanmış sonucun belirlemesi, 404/503 ayrımı) **değişmedi**; yalnız doğrulayıcının gerçeği değişti.

| Konu | Karar |
|---|---|
| Uç | `POST /api/v1/internal/qr/menu/guest-sessions/validate`, gövde `{"guestToken":"<43 karakter>"}` (QR sözleşmesi, `docs/qr/entegrasyon-rehberi.md`) |
| Kimlik | Menu'nun **kendi** RSA anahtarıyla `Authorization: Service <JWT>`: RS256 + `kid`, `iss=restofy-menu`, `sub=menu-service`, `aud=["restofy-qr"]`, `token_type=service`, `scope=qr:menu-guest-validate`, UUID `jti`, `iat==nbf`, ömür ≤ 30 sn, `method`/`target`/`body_sha256`. **`restaurant_id` claim'i yoktur** (QR taşıyan token'ı 403 ile reddeder). `iat` saat farkına karşı 5 sn geriye alınır |
| Gönderilmeyenler | `Cookie`, `Origin`, `Content-Encoding`, istemci başlıkları, restoran. İstek yalnız bu iki başlık ve JSON gövdeyle gider |
| Sonuç eşlemesi | `200` + `state=ACTIVE` + gerçek restoran kimliği: `Verified`. `404` **ve** `code=GUEST_SESSION_UNAVAILABLE` (`application/problem+json`): `Rejected`. Başka her şey `Unavailable` (503): `400/401/403/429/5xx`, kodsuz `404`, yönlendirme (izlenmez), zaman aşımı, bağlantı hatası, bozuk/büyük/yanlış türde gövde. Yeniden deneme ve önbellek yok |
| Kanal | HTTPS kaynağı; düz HTTP yalnız `localhost`/`127.0.0.1`/`[::1]` (guest token gövdede gider). Yol, sorgu, kullanıcı bilgisi, parça yok |
| Zaman aşımı | Bağlantı 2 sn, okuma 3 sn (yapılandırma özelliği, ENV değil) |
| Açma | `MENU_QR_CALLER_PRIVATE_KEY` boşsa bağlantı **kapalı** (her müşteri isteği 404, eski davranış). Doluysa `QR_SERVICE_URL`, `MENU_QR_CALLER_KEY_ID` ve anahtar geçerli olmalı, değilse uygulama **başlangıçta durur**; hata ayar adını söyler, değeri asla göstermez |
| Sırlar | Guest token ve imzalı kimlik hiçbir log satırına, istisna metnine, yanıta veya URL'ye girmez; hata yalnız sınıf adıyla loglanır |

**ENV ve Compose (Alper'in PR #55 tespiti üzerine tamamlandı):** `MENU_QR_CALLER_KEY_ID` ve `MENU_QR_CALLER_PRIVATE_KEY`
(Base64 PKCS#8 RSA ≥ 2048 bit) `.env.example`'da değersiz belgelendi ve `docker-compose.yml`'de yalnız `menu-service` bloğuna aktarıldı
(`${...:-}`; boş = bağlantı kapalı). `QR_SERVICE_URL` zaten paylaşılan çalışma zamanı ortamında olduğu için yeniden eklenmedi. QR'a
eşleşen **açık** anahtar `QR_MENU_CALLER_PUBLIC_KEYS` ile verilir (`.env.example`'da mevcut). Özel anahtar yalnız ignore edilen yerel
profil dosyasında (`.env.dev`) durur; hiçbir izlenen dosyada, log'da veya yanıtta yer almaz.

**Dikkat (karar bekliyor):** Compose'un varsayılan `QR_SERVICE_URL=http://qr-service:8080` düz HTTP'dir. Menu, guest token gövdede gittiği için
anahtar tanımlıyken **HTTPS kaynağı ister** (düz HTTP yalnız `localhost`; Order'ın `order-qr` kuralıyla aynı). Bu yüzden Compose ağında
bağlantıyı açmak için QR önünde TLS ve HTTPS bir `QR_SERVICE_URL` gerekir; aksi halde anahtar tanımlandığında `menu-service` başlangıçta
durur (hata ayar adını söyler). Bu kural gevşetilmedi.

### Doğrulama kapsamı (abartılmadan)

| Seviye | Ne yapıldı |
|---|---|
| Birim ve sözleşme testleri | İmzalayıcı, istemci (her yanıt ve hata yolu), yapılandırma, log sızıntısı; QR'ın `MenuCallerFilter` kurallarını kaynak koddan yeniden uygulayan **sözleşme sunucusuna** karşı. Bunlar **E2E değildir** |
| Tam zincir testi | Çerez, interceptor, gerçek HTTP istemci, çözümleyici, PostgreSQL menü okuması; QR yerine aynı sözleşme sunucusu |
| **Gerçek iki servis** | QR (`dev`, `qr-order-inbound` profili) ve Menu iki ayrı süreç olarak, atılabilir PostgreSQL ve üretilmiş test anahtarlarıyla yerelde çalıştırıldı; curl ile 26 çağrı (geçerli oturum, iki restoran izolasyonu, kapalı/bitmiş/süresi dolmuş/bilinmeyen oturum, sahte başlık ve parametre, QR kesintisi ve dönüşü, QR'ın tanımadığı anahtar, bağlantı kapalıyken varsayılan). Süreçler ve anahtarlar silindi |
| Yapılmayan | Tarayıcı, Gateway ve Compose üzerinden ortak ortamda uçtan uca akış (QR misafir yolları PR #71 ile açıldı, ama bu akış henüz denenmedi); QR'ın Order'a sorduğu sınır durumu (Order bağlı değilken 503 gözlendi) |

## PR #55 incelemesi (1 Aralık 2026): güncel durum ve düzeltmeler

| Parça | Durum |
|---|---|
| Gerçek QR HTTP istemcisi ve servis JWT imzalayıcısı | **Uygulandı** (`QrGuestSessionVerifier`, `QrRequestSigner`) |
| Restoranın yalnız QR guest doğrulamasından alınması | **Uygulandı** (`GuestSessionRestaurantScopeResolver`, karar 3) |
| ENV ve Docker Compose | **Tamam**: `MENU_QR_CALLER_KEY_ID`, `MENU_QR_CALLER_PRIVATE_KEY` (yalnız `menu-service`); `QR_SERVICE_URL` paylaşılan ortamdan |
| Anahtar yokken davranış | **Fail-closed**: `NotConnectedGuestSessionVerifier`, her müşteri isteği 404 |
| Hız sınırı (K7, PR #71) | Müşteri yollarını kapsar; **iç servis uçlarını kapsamaz**. Menu'nün kullandığı iç doğrulama ucu mevcut sözleşmede **429 üretmez**. Menu yine de 404 dışındaki her yanıtı (olası bir 429 dahil) 503 sayar |
| Gerçek QR ile yerel iki servis testi | **Yapıldı** (yukarıdaki "Doğrulama kapsamı") |
| Ortak ortam, Gateway ve tarayıcı E2E | **Yapılmadı** |
| D-09 resmi (hoca) onayı | **Bekliyor** |

**Anahtar koşulu düzeltmesi (Alper'in tespiti).** Bağlantıyı açan koşul eskiden `@ConditionalOnExpression("'${restofy.menu.qr.caller-private-key:}' != ''")` idi: özel anahtar SpEL ifadesinin içine metin olarak giriyordu. Değerde tek tırnak olunca ifade ayrıştırılamıyor, `SpelParseException`/`ParseException` mesajında anahtar açıkça görünüyordu; tırnak ifadeyi kapatıp başka SpEL kodu da çalıştırabilirdi. Koşul artık `QrGuestVerifierConfiguration.PrivateKeyConfigured` adlı bir Spring `Condition`'dır ve `Environment.getProperty` ile yalnız değerin boş olup olmadığına bakar; değer hiçbir ifadeye girmez. Geçersiz, zayıf, tırnaklı veya ortasında tırnak olan anahtar, uygulamayı başlangıçta yalnız ayar adını söyleyen bir hatayla durdurur (testli). Anahtar doğrulama kuralları (Base64 PKCS#8 RSA, en az 2048 bit) değişmedi.
