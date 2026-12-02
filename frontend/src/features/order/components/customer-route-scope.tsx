"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { customerRoutes } from "../config/routes";

const RestaurantRef = createContext<string | null>(null);

export function CustomerRouteScope({ children }: Readonly<{ children: ReactNode }>) {
  const restaurantRef = useSearchParams().get("menu");
  return <RestaurantRef.Provider value={restaurantRef}>{children}</RestaurantRef.Provider>;
}

export function useCustomerRoutes() {
  return customerRoutes(useContext(RestaurantRef));
}
