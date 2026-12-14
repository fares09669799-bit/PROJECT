import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.types';
import { getSupabasePublicConfig } from './config';

let cachedClient: SupabaseClient<Database> | null = null;

/**
 * Safe Supabase client boundary using public URL + publishable key ONLY.
 * Service-role keys are strictly forbidden in frontend code.
 * Returns null when .env.local is not configured.
 */
export function getSupabaseClient(): SupabaseClient<Database> | null {
  const config = getSupabasePublicConfig();
  if (!config.isConfigured || !config.url || !config.publishableKey) {
    return null;
  }

  if (!cachedClient) {
    cachedClient = createClient<Database>(config.url, config.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }

  return cachedClient;
}
