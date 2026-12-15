import type { PermissionCode } from './auth';

export type AppLocale = 'ar' | 'en';
export type TextDirection = 'rtl' | 'ltr';
export type ThemeMode = 'light' | 'dark' | 'system';

export type ShellNavSectionId =
  | 'owner-dashboard'
  | 'reports-center'
  | 'pos-terminal'
  | 'cash-shifts'
  | 'sync-center'
  | 'stock-transfers'
  | 'suppliers-purchases'
  | 'inventory-ledgers'
  | 'recipes-production'
  | 'expenses-payroll'
  | 'access-overview'
  | 'bakeries-branches'
  | 'users-rbac'
  | 'products-pricing'
  | 'devices-provisioning';

export type ShellNavGroup = 'executive' | 'operations' | 'organization';

export interface ShellNavItem {
  id: ShellNavSectionId;
  group: ShellNavGroup;
  labelAr: string;
  labelEn: string;
  requiredPermissions?: readonly PermissionCode[];
}
