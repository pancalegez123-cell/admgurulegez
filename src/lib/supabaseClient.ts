import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedKeySignature = '';

export function getSupabaseClient(urlOverride?: string, anonKeyOverride?: string): SupabaseClient | null {
  const url = (urlOverride || import.meta.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (anonKeyOverride || import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (!url || !anonKey) return null;

  const signature = `${url}|${anonKey}`;
  if (!cachedClient || cachedKeySignature !== signature) {
    cachedClient = createClient(url, anonKey);
    cachedKeySignature = signature;
  }
  return cachedClient;
}
