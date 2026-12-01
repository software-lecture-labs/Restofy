/**
 * The pages of the admin panel, in the order of the navigation. To add one: add it here, add its texts under
 * admin.sections in both message files, and create src/app/admin/<key>/page.tsx.
 */
export const adminSections = [
  { key: "tables", href: "/admin/tables", icon: ["M3 6h18v3.5H3z", "M6 9.5V19", "M18 9.5V19"] },
  {
    key: "kitchen",
    href: "/admin/kitchen",
    icon: ["M7 13.3A4 4 0 0 1 8 5.5 4.5 4.5 0 0 1 16 5a4 4 0 0 1 1 8.3V19H7z", "M7 16h10"],
  },
  { key: "waiter", href: "/admin/waiter", icon: ["M3 18h18", "M5 18a7 7 0 0 1 14 0", "M12 11V8", "M10 8h4"] },
  {
    key: "menu",
    href: "/admin/menu",
    icon: ["M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z", "M9 9h6", "M9 13h6"],
  },
] as const;

export type AdminSectionKey = (typeof adminSections)[number]["key"];

/** Whether the path is the section itself or a page below it. */
export function isSectionPath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
