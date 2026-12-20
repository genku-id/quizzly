import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://aidadxoqoxzvvxiqjyfp.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_ADMc4g3d-CjEEf-NKNAIjA_uXI_6PvV';
const SUPABASE_DISABLED = process.env.SUPABASE_DISABLED === '1' || process.env.STORAGE_MODE === 'local';

let supabaseClient = null;

try {
  if (SUPABASE_DISABLED) {
    console.warn('[Storage] SUPABASE_DISABLED/STORAGE_MODE=local aktif. Data disimpan di file lokal saja (AMAN hanya jika DATA_DIR menunjuk ke persistent disk).');
  } else if (SUPABASE_URL && SUPABASE_KEY) {
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY);
    const usingEnv = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_KEY);
    console.log('[Supabase] Initialized client for:', SUPABASE_URL, usingEnv ? '(from env)' : '(built-in default key)');
    if (!usingEnv) {
      console.warn('[Supabase] Menggunakan key bawaan. Untuk production, set SUPABASE_URL dan SUPABASE_KEY (service role) di environment Render.');
    }
  } else {
    console.warn('[Supabase] SUPABASE_URL/SUPABASE_KEY tidak diset. Data hanya akan tersimpan di disk lokal (hilang saat restart Render kecuali pakai persistent disk).');
  }
} catch (err) {
  console.error('[Supabase] Initialization error:', err);
}

export const supabase = supabaseClient;
