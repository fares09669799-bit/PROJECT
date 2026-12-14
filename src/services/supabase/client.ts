import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig } from './config';

let cachedClient: SupabaseClient | null = null;

/**
 * Safe Supabase client boundary using public URL + publishable/anon key ONLY.
 * Service-role keys are strictly forbidden in frontend code.
 * Returns null when .env.local is not configured yet (Phase 2 foundation mode).
 */
export function getSupabaseClient(): SupabaseClient | null {
  const config = getSupabasePublicConfig();
  if (!config.isConfigured || !config.url || !config.publishableKey) {
    return null;
  }

  if (!cachedClient) {
    cachedClient = createClient(config.url, config.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }

  return cachedClient;
}
