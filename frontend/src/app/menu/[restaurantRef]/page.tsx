import { Suspense } from "react";
import { MenuScreen, MenuShell } from "@/features/menu";

async function MenuPageContent({ params }: PageProps<"/menu/[restaurantRef]">) {
  const { restaurantRef } = await params;
  return (
    <MenuShell restaurantRef={restaurantRef}>
      {/* useSearchParams in the screen needs a boundary */}
      <Suspense>
        <MenuScreen restaurantRef={restaurantRef} />
      </Suspense>
    </MenuShell>
  );
}

export default function MenuPage(props: PageProps<"/menu/[restaurantRef]">) {
  return (
    <Suspense>
      <MenuPageContent {...props} />
    </Suspense>
  );
}
