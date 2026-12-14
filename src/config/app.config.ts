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
  phaseLabel: 'Phase 2 — الأساس المعماري',
} as const;

export const SHELL_NAV_ITEMS: readonly ShellNavItem[] = [
  {
    id: 'foundation-overview',
    labelAr: 'نظرة عامة على الأساس',
    labelEn: 'Foundation Overview',
    phaseBadge: 'Phase 2',
  },
  {
    id: 'regional-settings',
    labelAr: 'التوقيت والعملة والاتجاه',
    labelEn: 'Locale, Timezone & SDG',
    phaseBadge: 'RTL / SDG',
  },
  {
    id: 'offline-boundaries',
    labelAr: 'حدود البنية المنقطعة',
    labelEn: 'Offline & PWA Boundaries',
    phaseBadge: 'IndexedDB',
  },
  {
    id: 'supabase-boundary',
    labelAr: 'جاهزية اتصال Supabase',
    labelEn: 'Supabase Boundary',
    phaseBadge: 'Config Only',
  },
];
