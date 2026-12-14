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
  phaseLabel: 'Phase 3 — الهوية والصلاحيات وإدارة الهيكل',
} as const;

export const SHELL_NAV_ITEMS: readonly ShellNavItem[] = [
  {
    id: 'access-overview',
    labelAr: 'الهوية والصلاحيات',
    labelEn: 'Access Overview',
    phaseBadge: 'RBAC',
  },
  {
    id: 'bakeries-branches',
    labelAr: 'المخابز والفروع',
    labelEn: 'Bakeries & Branches',
    phaseBadge: 'Org',
    requiredPermissions: ['org:manage', 'dashboard:consolidated', 'dashboard:branch'],
  },
  {
    id: 'users-rbac',
    labelAr: 'المستخدمون والصلاحيات',
    labelEn: 'Staff & RBAC',
    phaseBadge: 'Edge Fn',
    requiredPermissions: ['user:manage', 'dashboard:consolidated'],
  },
  {
    id: 'products-pricing',
    labelAr: 'العيش البلدي والأسعار',
    labelEn: 'Bread & Pricing',
    phaseBadge: 'SDG',
  },
  {
    id: 'devices-provisioning',
    labelAr: 'تهيئة الأجهزة وOffline PIN',
    labelEn: 'Devices & PIN',
    phaseBadge: 'PWA',
    requiredPermissions: ['device:provision', 'pos:sell'],
  },
];
