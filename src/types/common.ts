export type AppLocale = 'ar' | 'en';
export type TextDirection = 'rtl' | 'ltr';
export type ThemeMode = 'light' | 'system';

export type ShellNavSectionId =
  | 'foundation-overview'
  | 'regional-settings'
  | 'offline-boundaries'
  | 'supabase-boundary';

export interface ShellNavItem {
  id: ShellNavSectionId;
  labelAr: string;
  labelEn: string;
  phaseBadge: string;
}
