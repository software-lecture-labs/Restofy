# Geçici müşteri ekranları (silinecek)

Bu klasör **kalıcı değildir**. Order ekranlarını (sepet, sipariş, iptal) gerçek servislerle uçtan uca denemek için gereken
iki şeyi barındırır; ikisi de başka ekiplerin işidir ve onlar bitirince silinir:

| Dosya | Gerçeği kimin yapacağı | Ne yapar |
| --- | --- | --- |
| `temporary-menu.tsx`, `menu-api.ts` | Menu (Merve) | Herkese açık menüden ürünleri listeler, her ürüne `AddToCartButton` koyar. Seçenek/malzeme yoktur. |
| `table-entry.tsx` | QR | QR bağlantısındaki `#token=…` parçasını okur, misafir oturumunu açar (`POST /api/v1/qr/table-sessions/open`). |

## Gerçek ekran geldiğinde

1. Bu klasörü ve `src/app/(customer)/table/page.tsx` ile `src/app/(customer)/table/menu/page.tsx` sayfalarını sil.
2. Gerçek menüde her ürün için `@/features/order` içindeki `AddToCartButton` bileşenini kullan (yalnız `productId`,
   adet ve isteğe bağlı `customization` gönderilir; fiyat ve ad sunucudan gelir).
3. Menü yolu farklıysa `src/features/order/config/routes.ts` içindeki `menu` değerini güncelle; sepet ve sipariş ekranlarındaki
   "menüye git" bağlantıları oradan okunur.
4. `messages/*.json` içindeki `tempMenu` ve `tableEntry` anahtarlarını sil.

Order ekranları (`CartScreen`, `OrdersScreen`, `OrderDetailScreen`, `CartLink`) bu klasöre bağımlı değildir.
