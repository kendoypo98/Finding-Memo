import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY; // public by design; row level security protects the data

export const configured = !!(url && key);
export const supabase = configured ? createClient(url, key) : null;

/** A separate client that keeps no session: used to create someone else's account without logging the admin out. */
export function isolatedClient() {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'freever-new-account' } });
}
