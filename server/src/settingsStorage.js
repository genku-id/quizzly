import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { supabase } from './supabase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

export const DEFAULT_APP_SETTINGS = {
  title: 'Kuis',
  subtitle: 'PAT 2026',
};

let memorySettings = null;

function sanitizeSettings(input) {
  const title = String(input?.title ?? '').trim().slice(0, 40);
  const subtitle = String(input?.subtitle ?? '').trim().slice(0, 40);
  return {
    title: title || DEFAULT_APP_SETTINGS.title,
    subtitle: subtitle || DEFAULT_APP_SETTINGS.subtitle,
  };
}

function ensureSettingsFile() {
  const dir = path.dirname(SETTINGS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(SETTINGS_FILE)) {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(DEFAULT_APP_SETTINGS, null, 2), 'utf-8');
  }
}

function writeLocalCache(settings) {
  try {
    ensureSettingsFile();
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Storage] Gagal menulis cache settings lokal:', err.message);
  }
}

function isMissingSettingsTable(error) {
  const message = String(error?.message || '');
  return /app_settings|schema cache|Could not find the table/i.test(message);
}

async function saveSettingsToSupabase(settings) {
  if (!supabase) return { persisted: false };

  const { error } = await supabase.from('app_settings').upsert({
    id: 'main',
    title: settings.title,
    subtitle: settings.subtitle,
    updated_at: new Date().toISOString(),
  });

  if (!error) {
    console.log('[Supabase] Saved app settings to cloud.');
    return { persisted: true };
  }

  if (isMissingSettingsTable(error)) {
    console.warn(
      '[Supabase] Tabel app_settings belum ada; judul hanya disimpan lokal. ' +
      'Jalankan blok app_settings di server/supabase-schema.sql agar persisten di cloud.'
    );
    return { persisted: false, tableMissing: true };
  }

  console.error(`[Supabase] Gagal menyimpan judul aplikasi: ${error.message}`);
  return { persisted: false, cloudError: error.message };
}

export async function syncSettingsFromSupabase() {
  if (!supabase) return;
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('*')
      .eq('id', 'main')
      .maybeSingle();

    if (error) {
      console.error('[Supabase] Gagal mengambil settings dari cloud:', error.message);
      return;
    }

    if (data) {
      memorySettings = sanitizeSettings({ title: data.title, subtitle: data.subtitle });
      writeLocalCache(memorySettings);
      console.log('[Supabase] Synced app settings from cloud.');
    }
  } catch (err) {
    console.error('[Supabase] Error syncing settings:', err);
  }
}

export function getAppSettings() {
  if (memorySettings) {
    return memorySettings;
  }
  try {
    ensureSettingsFile();
    const data = fs.readFileSync(SETTINGS_FILE, 'utf-8');
    memorySettings = sanitizeSettings(JSON.parse(data));
    return memorySettings;
  } catch (err) {
    console.warn('[Storage] Gagal membaca settings lokal, pakai default:', err.message);
    memorySettings = { ...DEFAULT_APP_SETTINGS };
    return memorySettings;
  }
}

export async function saveAppSettings(input) {
  const settings = sanitizeSettings(input);

  // Simpan lokal dulu: judul langsung tampil & persisten selama server berjalan,
  // walau tabel cloud app_settings belum dibuat.
  memorySettings = settings;
  writeLocalCache(settings);

  const cloud = await saveSettingsToSupabase(settings);
  if (cloud.tableMissing) {
    return {
      ...settings,
      persisted: false,
      warning: 'Judul tersimpan di server, tapi belum permanen di database cloud. Buat tabel app_settings di Supabase (server/supabase-schema.sql) agar tidak hilang saat server restart.',
    };
  }
  if (cloud.cloudError) {
    return {
      ...settings,
      persisted: false,
      warning: `Judul tersimpan di server, tapi gagal ke database cloud: ${cloud.cloudError}`,
    };
  }
  return { ...settings, persisted: cloud.persisted };
}
