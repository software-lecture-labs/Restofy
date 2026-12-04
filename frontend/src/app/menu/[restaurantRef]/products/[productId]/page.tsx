import { Suspense } from "react";
import { MenuShell, ProductDetailScreen } from "@/features/menu";

async function ProductPageContent({ params }: Readonly<PageProps<"/menu/[restaurantRef]/products/[productId]">>) {
  const { restaurantRef, productId } = await params;
  return (
    <MenuShell restaurantRef={restaurantRef}>
      <ProductDetailScreen restaurantRef={restaurantRef} productId={productId} />
    </MenuShell>
  );
}

export default function ProductPage(props: Readonly<PageProps<"/menu/[restaurantRef]/products/[productId]">>) {
  return (
    <Suspense>
      <ProductPageContent {...props} />
    </Suspense>
  );
}
