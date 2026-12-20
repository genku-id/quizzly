import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://aidadxoqoxzvvxiqjyfp.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_ADMc4g3d-CjEEf-NKNAIjA_uXI_6PvV';

let supabaseClient = null;

try {
  if (SUPABASE_URL && SUPABASE_KEY) {
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY);
    const usingEnv = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_KEY);
    console.log('[Supabase] Initialized client for:', SUPABASE_URL, usingEnv ? '(from env)' : '(built-in default key)');
    if (!usingEnv) {
      console.warn('[Supabase] Menggunakan key bawaan. Untuk production, set SUPABASE_URL dan SUPABASE_KEY (service role) di environment Render.');
    }
  } else {
    console.warn('[Supabase] SUPABASE_URL/SUPABASE_KEY tidak diset. Data hanya akan tersimpan di disk lokal (hilang saat restart Render).');
  }
} catch (err) {
  console.error('[Supabase] Initialization error:', err);
}

export const supabase = supabaseClient;
