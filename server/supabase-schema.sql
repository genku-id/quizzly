-- Schema Supabase untuk Quizzly (persistent storage)
-- Jalankan di Supabase SQL Editor.

create table if not exists public.quizzes (
  id text primary key,
  title text not null,
  description text default '',
  created_at timestamptz default now(),
  questions jsonb not null default '[]'::jsonb
);

create table if not exists public.game_history (
  id text primary key,
  quiz_id text,
  quiz_title text,
  played_at timestamptz default now(),
  total_questions integer default 0,
  total_players integer default 0,
  winner_count integer default 3,
  podium jsonb not null default '[]'::jsonb,
  leaderboard jsonb not null default '[]'::jsonb
);

-- Judul aplikasi di topbar (dapat diedit admin lewat pensil kecil di Kuis)
create table if not exists public.app_settings (
  id text primary key,
  title text not null default 'Kuis',
  subtitle text not null default 'PAT 2026',
  updated_at timestamptz default now()
);

-- Opsi A (paling aman untuk server-only): gunakan service role key di env Render
--   SUPABASE_URL=...
--   SUPABASE_KEY=<service_role_key>
-- Service role bypass RLS, jadi tidak perlu policy publik.

-- Opsi B (jika memakai anon/publishable key): aktifkan RLS + policy di bawah.
-- PERINGATAN: ini membuka akses tulis/baca ke publik (cocok hanya untuk demo/internal).
alter table public.quizzes enable row level security;
alter table public.game_history enable row level security;

drop policy if exists "quizzes public read" on public.quizzes;
drop policy if exists "quizzes public write" on public.quizzes;
drop policy if exists "quizzes public update" on public.quizzes;
drop policy if exists "quizzes public delete" on public.quizzes;
create policy "quizzes public read" on public.quizzes for select using (true);
create policy "quizzes public write" on public.quizzes for insert with check (true);
create policy "quizzes public update" on public.quizzes for update using (true) with check (true);
create policy "quizzes public delete" on public.quizzes for delete using (true);

drop policy if exists "history public read" on public.game_history;
drop policy if exists "history public write" on public.game_history;
drop policy if exists "history public delete" on public.game_history;
create policy "history public read" on public.game_history for select using (true);
create policy "history public write" on public.game_history for insert with check (true);
create policy "history public delete" on public.game_history for delete using (true);

alter table public.app_settings enable row level security;
drop policy if exists "settings public read" on public.app_settings;
drop policy if exists "settings public write" on public.app_settings;
create policy "settings public read" on public.app_settings for select using (true);
create policy "settings public write" on public.app_settings for insert with check (true);
drop policy if exists "settings public update" on public.app_settings;
create policy "settings public update" on public.app_settings for update using (true) with check (true);
