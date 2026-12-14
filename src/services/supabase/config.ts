import { envConfig } from '../../config/env';

export interface SupabasePublicConfig {
  url: string | null;
  publishableKey: string | null;
  isConfigured: boolean;
}

export function getSupabasePublicConfig(): SupabasePublicConfig {
  return {
    url: envConfig.supabaseUrl,
    publishableKey: envConfig.supabasePublishableKey,
    isConfigured: envConfig.isSupabaseConfigured,
  };
}
