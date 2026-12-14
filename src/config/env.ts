import type { AppEnvironmentConfig } from '../types/env';
import type { AppLocale, TextDirection } from '../types/common';

function normalizeLocale(value: string | undefined): AppLocale {
  return value === 'en' ? 'en' : 'ar';
}

function normalizeDirection(value: string | undefined, locale: AppLocale): TextDirection {
  if (value === 'ltr' || value === 'rtl') {
    return value;
  }
  return locale === 'en' ? 'ltr' : 'rtl';
}

function normalizeOptionalString(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

const defaultLocale = normalizeLocale(import.meta.env.VITE_DEFAULT_LOCALE);
const supabaseUrl = normalizeOptionalString(import.meta.env.VITE_SUPABASE_URL);
const supabasePublishableKey = normalizeOptionalString(
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);

export const envConfig: AppEnvironmentConfig = {
  appName: normalizeOptionalString(import.meta.env.VITE_APP_NAME) ?? 'BakeManager',
  defaultLocale,
  defaultDirection: normalizeDirection(import.meta.env.VITE_DEFAULT_DIRECTION, defaultLocale),
  timezone: 'Africa/Khartoum',
  currency: 'SDG',
  supabaseUrl,
  supabasePublishableKey,
  isSupabaseConfigured: Boolean(supabaseUrl && supabasePublishableKey),
};
