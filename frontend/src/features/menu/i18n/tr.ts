/**
 * Customer menu texts, Turkish. They live with the feature because the shared message files belong to the platform;
 * `useMenuText` reads them directly, so no route has to merge them into the page's messages.
 */
export const tr = {
  entry: {
    title: "Menüyü aç",
    loading: "Masa oturumu açılıyor…",
    failed: "Menü açılamadı",
    invalid: "QR bağlantısı geçersiz veya artık kullanılamıyor. Masanızdaki güncel QR kodunu yeniden tarayın.",
    limited: "Çok fazla deneme yapıldı. Bir süre bekleyip QR kodunu yeniden tarayın.",
    unavailable: "Hizmet şu an kullanılamıyor. Bir süre sonra QR kodunu yeniden tarayın.",
    unknown: "Oturumun açılıp açılmadığı doğrulanamadı. İstek otomatik tekrarlanmadı. Bağlantınızı kontrol edin ve gerekirse masanızdaki QR kodunu yeniden tarayın.",
  },
  skipLink: "İçeriğe geç",
  header: {
    menu: "Menü",
    languageLabel: "Dil",
    languageTr: "Türkçe",
    languageEn: "English",
  },
  search: {
    label: "Menüde ara",
    placeholder: "Yemek veya içecek ara",
    clear: "Aramayı temizle",
  },
  categories: {
    label: "Kategoriler",
    all: "Tümü",
    subLabel: "Alt kategoriler",
    allInCategory: "Tüm {name}",
  },
  sort: {
    label: "Sırala",
    nameAsc: "Ada göre (A-Z)",
    priceAsc: "Fiyat: düşükten yükseğe",
    priceDesc: "Fiyat: yüksekten düşüğe",
  },
  list: {
    count: "{count, plural, one {# ürün} other {# ürün}}",
    loadMore: "Daha fazla göster",
    loadingMore: "Yükleniyor…",
    loadMoreFailed: "Daha fazla ürün yüklenemedi. Lütfen tekrar deneyin.",
    productsLabel: "Ürünler",
  },
  price: {
    vatIncluded: "KDV dahil",
    vatExcluded: "KDV hariç",
  },
  availability: {
    available: "Mevcut",
    outOfStock: "Tükendi",
    temporarilyClosed: "Geçici olarak kapalı",
    unavailable: "Şu an sipariş verilemiyor",
  },
  detail: {
    back: "Menüye dön",
    description: "Açıklama",
    ingredients: "İçindekiler",
    includedIngredients: "Ürünle birlikte gelenler",
    removable: "Çıkarılabilir",
    fixed: "Çıkarılamaz",
    extras: "Ekstra seçenekler",
    extraMax: "En fazla {max} adet",
    extraNoCharge: "Ek ücret yok",
    nutrition: "Ürün bilgileri",
    calories: "Kalori",
    caloriesValue: "{value} kcal",
    weight: "Gramaj",
    weightValue: "{value} g",
    prepTime: "Tahmini hazırlanma",
    prepTimeValue: "{value} dk",
    rating: "Değerlendirme",
    ratingValue: "Ortalama {value}",
    ratingCount: "{count, plural, one {# değerlendirme} other {# değerlendirme}}",
    notRated: "Henüz değerlendirme yok",
  },
  states: {
    categoriesFailed: "Kategoriler yüklenemedi",
    categoriesFailedText: "Ürünleri incelemeye devam edebilirsiniz. Kategorileri yeniden yüklemeyi deneyin.",
    retryCategories: "Kategorileri tekrar yükle",
    loading: "Menü yükleniyor",
    retry: "Tekrar dene",
    backToMenu: "Menüye dön",
    empty: {
      title: "Menü henüz hazır değil",
      text: "Bu restoran şu anda menüde ürün göstermiyor. Lütfen biraz sonra tekrar bakın veya garsonumuza sorun.",
    },
    categoryUnavailable: {
      title: "Bu kategori artık gösterilmiyor",
      text: "Seçtiğiniz kategori kapatılmış veya değişmiş olabilir. Filtreleri temizleyip menünün tamamını görebilirsiniz.",
    },
    noResults: {
      title: "Sonuç bulunamadı",
      text: "Aramanıza veya seçtiğiniz kategoriye uyan ürün yok. Filtreleri temizleyip tekrar deneyin.",
      clear: "Filtreleri temizle",
    },
    errors: {
      session: {
        title: "Menüye ulaşılamıyor",
        text: "QR oturumunuz bulunamadı veya süresi dolmuş olabilir. Masanızdaki QR kodu yeniden okutarak menüyü açın.",
      },
      unverified: {
        title: "Restoran şu an doğrulanamıyor",
        text: "Güvenlik kontrolü geçici olarak yapılamadı. Menü gösterilmedi. Biraz sonra tekrar deneyin.",
      },
      tooManyRequests: {
        title: "Çok fazla istek gönderildi",
        text: "Lütfen birkaç saniye bekleyip tekrar deneyin.",
      },
      invalidLink: {
        title: "Bu bağlantı geçerli değil",
        text: "Menü bağlantısı hatalı görünüyor. Masanızdaki QR kodu yeniden okutun.",
      },
      offline: {
        title: "Bağlantı kurulamadı",
        text: "İnternet bağlantınızı kontrol edip tekrar deneyin.",
      },
      unknown: {
        title: "Menü şu an açılamıyor",
        text: "Beklenmeyen bir sorun oluştu. Lütfen tekrar deneyin.",
      },
    },
    productNotFound: {
      title: "Ürün bulunamadı",
      text: "Bu ürün menüde yok, artık gösterilmiyor veya QR oturumunuz sona ermiş olabilir. Menüye dönüp başka bir ürün seçebilir ya da QR kodu yeniden okutabilirsiniz.",
    },
  },
} as const;
