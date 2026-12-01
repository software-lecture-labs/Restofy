# ADR-WAITER-002 — Misafir çağrıları için hız sınırı

**Durum:** Önerildi (varsayılan değerler ekip onayı bekliyor)
**Kapsam:** `backend/services/waiter-service`, `POST /api/v1/waiters/calls`

## Bağlam

QR (PR #11) incelemesinde, müşteriye açık uç noktalar açılmadan önce hız sınırı gerektiği belirtildi.
Waiter'ın müşteriye açık tek yazma ucu misafir çağrısıdır. Mevcut kurallar (misafir ve tür başına tek aktif
çağrı, idempotency anahtarı) bir çağrı çözüldükten sonra aynı misafirin sürekli yeni çağrı açmasını
engellemez; personeli bildirimle doldurabilir.

## Karar

Bir misafir oturumu, kayan bir pencere içinde en fazla `max-new-calls` **yeni** çağrı açabilir; aşıldığında
`429 Too Many Requests`, `code=CALL_RATE_LIMITED` ve `Retry-After` döner. Hiçbir şey yazılmaz.

- Varsayılan: pencere başına 6 çağrı, pencere 600 saniye. Değerler `restofy.calls.guest-rate-limit.*`
  özellikleridir; ortam değişkeni değildir.
- Sayım **veritabanındaki çağrı satırlarından** yapılır (`created_at`). Böylece birden fazla örnekte tutarlıdır
  ve saldırganın doldurabileceği bir bellek tablosu yoktur (Auth PR #2'deki `LoginRateLimiter` bulgusu).
- Sayılmayanlar: aynı Idempotency-Key ile tekrar (ilk yanıt döner) ve zaten aktif olan aynı türdeki çağrının
  geri verilmesi (200).
- Anahtar misafir oturumudur. IP veya istemci adresi kullanılmaz; güvenilir proxy başlığı kararı henüz yok.

## Sonuçlar

- Sayma ile ekleme, misafir oturumu başına bir transaction advisory kilidiyle serileştirilir
  (`pg_advisory_xact_lock`). Eşzamanlı istekler ve birden fazla örnek sınırı aşamaz; kilit transaction ile
  birlikte bırakılır.
- Sınır misafir oturumu başınadır. Çok sayıda oturum açan bir saldırgan QR'ın tarama sınırına tabidir; bu
  koruma QR tarafında ayrıca gereklidir.
- Varsayılan değerler ürün kararıdır; masa/hizmet yoğunluğuna göre ekip tarafından değiştirilebilir.

## Ek — Personel ve servis istek bütçeleri (WAITER rate limit genişletmesi)

Yukarıdaki misafir kuralı değişmeden kalır. Ek olarak her istek, yetkilendirmeden **sonra** ortak bir sayaç
deposundan geçer:

- Sabit pencere (varsayılan 60 sn), sayaçlar Waiter veritabanında `waiter_rate_limits` tablosunda (V106, V107).
  Tüm örnekler aynı satırı sayar; anahtar kapsamın SHA-256 özetidir, ham kimlik saklanmaz. Canlı kova sayısı
  **işlem ve restoran başına** sınırlıdır (`max-buckets-per-restaurant`, kova restoranın SHA-256 özetiyle
  etiketlenir): sınırı dolduran restoran yalnız kendi yeni kapsamlarını pencere sonuna kadar bekletir, başka
  restoranları etkilemez. Süresi dolan kovalar periyodik silinir. Depo kullanılamazsa istek geçirilmez:
  `503 RATE_LIMIT_UNAVAILABLE`.
- Bütçeler `restofy.rate-limit.*` özellikleridir (ortam değişkeni değildir): çağrı okuma/claim-resolve, liste ve
  detay okuma (garson başına), QR/Order'a giden okumalar (restoran başına, Order'ın kendi Waiter kotasının
  altında), komut durumu sorgusu, **yeni** kapatma/temizlik ve **yeni** servis edildi komutları.
- Aşımda `429`, `code=RATE_LIMITED` (misafir çağrısında `CALL_RATE_LIMITED`) ve `Retry-After` döner.
- Kalıcı kilitlenme olmaz: bilinen komutun aynı Idempotency-Key ile tekrarı ve durum sorgusu yeni komut
  bütçesinden düşmez; arka plan uzlaştırması HTTP'den geçmez.
- QR veya Order Waiter'a `429` dönerse istemciye `503 DEPENDENCY_RATE_LIMITED` ve bağımlı servisin
  `Retry-After` değeri (1–3600 sn, yoksa 5) iletilir. İlk denemede bağımlı servis hiçbir şey işlemediği için
  komut kaydı silinir ve aynı anahtar daha sonra baştan çalışır; sonucu bilinmeyen bir denemenin tekrarında komut
  `UNKNOWN` kalır.
- Waiter'da QR/Order bildirimlerini alan iç uç nokta henüz yoktur; servis kimliğine dayalı sınır o uç noktalar
  açıldığında ayrıca kararlaştırılmalıdır.
