import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { supabase } from './supabase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

let memoryHistory = null;

function ensureHistoryFile() {
  const dir = path.dirname(HISTORY_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(HISTORY_FILE)) {
    fs.writeFileSync(HISTORY_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
}

function writeLocalCache(list) {
  try {
    ensureHistoryFile();
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Storage] Gagal menulis cache history lokal:', err.message);
  }
}

async function requireSupabase(result, actionLabel) {
  if (!supabase) return;
  const { error } = await result;
  if (error) {
    const message = `[Supabase] Gagal ${actionLabel}: ${error.message}`;
    console.error(message);
    const err = new Error(`Gagal menyimpan ke database cloud: ${error.message}`);
    err.statusCode = 503;
    throw err;
  }
}

export async function syncHistoryFromSupabase() {
  if (!supabase) return;
  try {
    const { data, error } = await supabase
      .from('game_history')
      .select('*')
      .order('played_at', { ascending: false });

    if (error) {
      console.error('[Supabase] Gagal mengambil history dari cloud:', error.message);
      return;
    }

    if (data) {
      memoryHistory = data.map((row) => ({
        id: row.id,
        quizId: row.quiz_id,
        quizTitle: row.quiz_title,
        playedAt: row.played_at,
        totalQuestions: row.total_questions,
        totalPlayers: row.total_players,
        winnerCount: row.winner_count || 10,
        podium: row.podium || [],
        leaderboard: row.leaderboard || []
      }));
      writeLocalCache(memoryHistory);
      console.log(`[Supabase] Synced ${data.length} game history records from cloud.`);
    }
  } catch (err) {
    console.error('[Supabase] Error syncing history:', err);
  }
}

export function getAllHistory() {
  if (memoryHistory) {
    return memoryHistory;
  }
  ensureHistoryFile();
  try {
    const data = fs.readFileSync(HISTORY_FILE, 'utf-8');
    memoryHistory = JSON.parse(data);
    return memoryHistory;
  } catch (err) {
    console.error('Error reading history file:', err);
    memoryHistory = [];
    return [];
  }
}

export async function saveHistoryItem(item) {
  const history = [...getAllHistory()];
  history.unshift(item);

  if (supabase) {
    await requireSupabase(
      supabase.from('game_history').insert({
        id: item.id,
        quiz_id: item.quizId,
        quiz_title: item.quizTitle,
        played_at: item.playedAt || new Date().toISOString(),
        total_questions: item.totalQuestions,
        total_players: item.totalPlayers,
        winner_count: item.winnerCount || 10,
        podium: item.podium,
        leaderboard: item.leaderboard
      }),
      `menyimpan history "${item.quizTitle}"`
    );
    console.log('[Supabase] Saved game history to cloud for:', item.quizTitle);
  }

  memoryHistory = history;
  writeLocalCache(history);
  return item;
}

export async function deleteHistoryItem(id) {
  const history = getAllHistory().filter((h) => h.id !== id);

  if (supabase) {
    await requireSupabase(
      supabase.from('game_history').delete().eq('id', id),
      `menghapus history ${id}`
    );
    console.log('[Supabase] Deleted history record from cloud:', id);
  }

  memoryHistory = history;
  writeLocalCache(history);
  return true;
}

export async function clearAllHistory() {
  if (supabase) {
    await requireSupabase(
      supabase.from('game_history').delete().neq('id', 'dummy_never_match'),
      'menghapus semua history'
    );
    console.log('[Supabase] Cleared all history in cloud.');
  }

  memoryHistory = [];
  writeLocalCache([]);
  return true;
}
