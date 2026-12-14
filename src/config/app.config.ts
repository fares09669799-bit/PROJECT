import type { ShellNavItem } from '../types/common';
import { envConfig } from './env';

export const APP_CONFIG = {
  appName: envConfig.appName,
  productNameAr: 'العيش البلدي',
  saleUnitName: 'loaf' as const,
  currency: envConfig.currency,
  timezone: envConfig.timezone,
  defaultLocale: envConfig.defaultLocale,
  defaultDirection: envConfig.defaultDirection,
  phaseLabel: 'المرحلة 6 — لوحة المالك والتحويلات والتقارير المركزية',
} as const;

export const SHELL_NAV_ITEMS: readonly ShellNavItem[] = [
  {
    id: 'owner-dashboard',
    group: 'executive',
    labelAr: 'لوحة التحكم المركزية',
    labelEn: 'Central Dashboard',
    requiredPermissions: ['dashboard:consolidated', 'dashboard:branch'],
  },
  {
    id: 'reports-center',
    group: 'executive',
    labelAr: 'التقارير والتصدير (15)',
    labelEn: 'Reports & Export',
    requiredPermissions: ['report:consolidated', 'report:branch'],
  },
  {
    id: 'pos-terminal',
    group: 'operations',
    labelAr: 'نقطة البيع POS',
    labelEn: 'Fast POS',
    requiredPermissions: ['pos:sell'],
  },
  {
    id: 'cash-shifts',
    group: 'operations',
    labelAr: 'الصندوق والورديات',
    labelEn: 'Cash & Shifts',
    requiredPermissions: ['pos:sell', 'shift:approve', 'dashboard:branch'],
  },
  {
    id: 'sync-center',
    group: 'operations',
    labelAr: 'المزامنة والتعارضات',
    labelEn: 'Sync & Conflicts',
    requiredPermissions: ['pos:sell', 'sync:resolve', 'shift:approve', 'dashboard:branch'],
  },
  {
    id: 'stock-transfers',
    group: 'operations',
    labelAr: 'التحويلات بين الفروع',
    labelEn: 'Branch Transfers',
    requiredPermissions: ['transfer:manage', 'transfer:receive'],
  },
  {
    id: 'suppliers-purchases',
    group: 'operations',
    labelAr: 'الموردون والمشتريات',
    labelEn: 'Suppliers & Purchases',
    requiredPermissions: ['supplier:manage', 'purchase:create', 'purchase:approve'],
  },
  {
    id: 'inventory-ledgers',
    group: 'operations',
    labelAr: 'المخزون والدفاتر',
    labelEn: 'Inventory & Ledgers',
    requiredPermissions: ['inventory:read', 'inventory:adjust'],
  },
  {
    id: 'recipes-production',
    group: 'operations',
    labelAr: 'الوصفات والإنتاج',
    labelEn: 'Recipes & Production',
    requiredPermissions: ['production:manage'],
  },
  {
    id: 'expenses-payroll',
    group: 'operations',
    labelAr: 'المصروفات والأجور',
    labelEn: 'Expenses & Payroll',
    requiredPermissions: ['expense:manage'],
  },
  {
    id: 'access-overview',
    group: 'organization',
    labelAr: 'الهوية والصلاحيات',
    labelEn: 'Access Overview',
  },
  {
    id: 'bakeries-branches',
    group: 'organization',
    labelAr: 'المخابز والفروع',
    labelEn: 'Bakeries & Branches',
    requiredPermissions: ['org:manage', 'dashboard:consolidated', 'dashboard:branch'],
  },
  {
    id: 'users-rbac',
    group: 'organization',
    labelAr: 'المستخدمون والصلاحيات',
    labelEn: 'Staff & RBAC',
    requiredPermissions: ['user:manage', 'dashboard:consolidated'],
  },
  {
    id: 'products-pricing',
    group: 'organization',
    labelAr: 'العيش البلدي والأسعار',
    labelEn: 'Bread & Pricing',
  },
  {
    id: 'devices-provisioning',
    group: 'organization',
    labelAr: 'تهيئة الأجهزة وPIN',
    labelEn: 'Devices & PIN',
    requiredPermissions: ['device:provision', 'pos:sell'],
  },
];
