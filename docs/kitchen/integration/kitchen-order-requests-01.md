# Kitchen → Order entegrasyonu: Order'dan beklenenler (01)

- **Güncelleme:** 1 Aralık 2026 (ilk sürüm: 27 Kasım 2026, Order PR #47 `00bb2aa` incelendikten sonra)
- **Talep eden:** Kitchen (KITCHEN-INT-03)
- **İlgili:** Order sorumlusu `@HmzT270`

İki talep de [PR #47](https://github.com/software-lecture-labs/Restofy/pull/47)'de karşılandı ve #47 `dev`'e birleşti. Yeni bir Order talebi yok. Kitchen tarafı ve ortam hazırlığı [entegrasyon rehberinde](../entegrasyon-rehberi.md) (§11, §12).

| No | Talep | Durum | Kanıt |
|---|---|---|---|
| KO3-01 | Kitchen'ın imzasının Order'da doğrulanması | Karşılandı (`dev`) | Kitchen'ın imzası `dev`'deki Order'ın `KitchenServiceIdentityVerifier` ve `ServiceAuthenticationFilter` sınıflarından geçti; imzasız ve sahte imzalı istekler `401` aldı (gerçek iki servis, rehber §12.9) |
| KO3-02 | Order'ın onay isteğinin (`OrderCancellationRequested`) Kitchen'a gönderilmesi | Karşılandı (`dev`) | Order'ın istek, kesin iptal ve ret olayları Kitchen'ın alıcısından geçti; Kitchen'ın cevabı Order'da isteği sonuçlandırdı (gerçek iki servis, rehber §12.9) |

Bu denemeler geçici bir ortamda, iki servis arasında gerçek HTTPS ile yapıldı. Ortak ortam hazırlığı (anahtar ve `kid` değişimi, HTTPS, saat eşitlemesi) rehberin §12.10'undadır ve kod değişikliği istemez.

**Not (talep değil):** Kitchen, `READY` bir siparişin kesin iptalini ve kısmi iptali uygulamaz (D-02). Bu olaylar Order'da `FAILED` olur ve aynı siparişin sonraki teslimlerini bekletir. Bu, D-02 kararlaşana kadar bilinçli bir uzlaştırma noktasıdır.
