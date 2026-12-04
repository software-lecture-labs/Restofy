import type { ReactNode } from "react";
import { LightOnly } from "./light-only";

// Force light before the first paint and let LightOnly restore the visitor's preference on navigation.
const LIGHT_BEFORE_PAINT =
  'var d=document.documentElement,t=d.dataset.theme;if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches)){window.__restofyOriginalTheme=t||"";d.dataset.theme="light";}';

export function LightOnlyLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <script>{LIGHT_BEFORE_PAINT}</script>
      <LightOnly />
      {children}
    </>
  );
}
