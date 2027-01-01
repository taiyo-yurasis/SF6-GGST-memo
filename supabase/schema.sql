-- FG Lab (SF6 / GGST 統合トレーニングメモ) Supabase schema
-- Supabase ダッシュボードの SQL Editor にそのまま貼り付けて実行してください。

create table if not exists public.fglab_user_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.fglab_user_states enable row level security;

drop policy if exists "Users can read own state" on public.fglab_user_states;
create policy "Users can read own state"
  on public.fglab_user_states for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own state" on public.fglab_user_states;
create policy "Users can insert own state"
  on public.fglab_user_states for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own state" on public.fglab_user_states;
create policy "Users can update own state"
  on public.fglab_user_states for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
