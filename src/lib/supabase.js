import { createClient } from '@supabase/supabase-js';

/**
 * A setting from the environment. People often paste the whole ".env" line ("VITE_X=value") into a hosting
 * dashboard, or wrap the value in quotes: strip both so the value still works.
 */
export function envValue(value, name) {
  const prefix = new RegExp(`^${name}\\s*=\\s*`);
  return String(value ?? '').trim().replace(prefix, '').replace(/^["'`]+|["'`]+$/g, '').trim();
}

const url = envValue(import.meta.env.VITE_SUPABASE_URL, 'VITE_SUPABASE_URL');
const key = envValue(import.meta.env.VITE_SUPABASE_ANON_KEY, 'VITE_SUPABASE_ANON_KEY'); // public by design; row level security protects the data

// A wrong address must never blank the whole page: without a working client the app shows "not connected" instead.
function connect() {
  if (!url || !key) return null;
  try { return createClient(url, key); } catch { return null; }
}
export const supabase = connect();
export const configured = !!supabase;

/** A separate client that keeps no session: used to create someone else's account without logging the admin out. */
export function isolatedClient() {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'freever-new-account' } });
}
