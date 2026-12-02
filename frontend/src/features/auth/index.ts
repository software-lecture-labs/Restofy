/** Public entry point of the auth feature. Other code imports from here, never from the inner folders. */
export { LoginScreen } from "./components/login-screen";
export { PasswordResetScreen } from "./components/password-reset-screen";
export { StaffActivity } from "./components/staff-activity";
export { StaffGate, useStaffRole } from "./components/staff-gate";
export { StaffAccountDialog } from "./components/staff-account-dialog";
export { StaffHome } from "./components/staff-home";
export { withStaffSession } from "./api/renewal";
export { useSignOut } from "./hooks/use-sign-out";
export { staffRoles, type StaffRole } from "./config/staff-roles";
