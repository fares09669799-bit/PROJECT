import type { PermissionCode } from './auth';

export type AppLocale = 'ar' | 'en';
export type TextDirection = 'rtl' | 'ltr';
export type ThemeMode = 'light' | 'system';

export type ShellNavSectionId =
  | 'access-overview'
  | 'bakeries-branches'
  | 'users-rbac'
  | 'products-pricing'
  | 'devices-provisioning';

export interface ShellNavItem {
  id: ShellNavSectionId;
  labelAr: string;
  labelEn: string;
  phaseBadge: string;
  requiredPermissions?: readonly PermissionCode[];
}
