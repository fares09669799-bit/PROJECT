import type { AppLocale, TextDirection } from './common';

export interface AppEnvironmentConfig {
  appName: string;
  defaultLocale: AppLocale;
  defaultDirection: TextDirection;
  timezone: 'Africa/Khartoum';
  currency: 'SDG';
  supabaseUrl: string | null;
  supabasePublishableKey: string | null;
  isSupabaseConfigured: boolean;
}
