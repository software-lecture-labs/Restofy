/** The role names are the Auth service's StaffRole values. */
export const staffRoles = ["ADMIN", "WAITER", "KITCHEN"] as const;
export type StaffRole = (typeof staffRoles)[number];

/** Where each role starts after the sign-in. Only a choice of screen: the backend decides what a role may do. */
export const staffStartPaths: Readonly<Record<StaffRole, string>> = {
  ADMIN: "/admin/tables",
  WAITER: "/admin/waiter",
  KITCHEN: "/admin/kitchen",
};

export const defaultStaffRole: StaffRole = "ADMIN";

export function isStaffRole(value: unknown): value is StaffRole {
  return (staffRoles as readonly unknown[]).includes(value);
}
