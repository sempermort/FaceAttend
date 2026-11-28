import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  SUPABASE_CONFIGURED
} from '../config/supabase.js';
let client;
export async function getSupabase() {
  if (!SUPABASE_CONFIGURED) return null;
  if (!client) {
    const {
      createClient
    } = await import('https://esm.sh/@supabase/supabase-js@2');
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return client;
}