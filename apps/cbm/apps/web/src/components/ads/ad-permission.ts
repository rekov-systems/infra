export type AdPermission = { pathname: string; enabled: boolean } | null;

/** Only trust an ad decision made for the route currently on screen. */
export function hasActiveAdPermission(permission: AdPermission, pathname: string) {
  return permission?.pathname === pathname && permission.enabled;
}
