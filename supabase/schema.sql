-- PyStep の進み具合。RLS を有効にしてポリシーを作らないので、直接は読み書きできない（Edge Function だけが使う）
create table if not exists public.pystep_progress (
  user_key   text primary key,
  username   text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.pystep_progress enable row level security;
revoke all on public.pystep_progress from anon, authenticated;
