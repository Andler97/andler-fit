-- Healthy tips (board pillar 7, P3: "Scheduled tips, for example sauna, hydration, sleep and recovery"; Andler
-- Checklist: "Tips push with random advice" fed by "-Advice database").
--
-- public.tips is the advice database: public read, written only by migrations (rows come from docs/tips/tips.json
-- through docs/tips/build-tips-seed.mjs; a tip that leaves the list is hidden with is_public = false, not deleted).
-- The app schedules the tips as local notifications on the phone (works offline and in Expo Go); a server push
-- fan-out (push_tokens, Expo Push) can read the same table later.
--
-- A user's choice lives on profiles: tips are off until they switch them on, and arrive once a day at tips_time
-- (the phone's local time).

create table public.tips (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category text not null check (category in ('hydration', 'sleep', 'recovery', 'sauna')),
  title text not null check (char_length(title) between 3 and 40),
  body text not null check (char_length(body) between 10 and 160),
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_tips_updated before update on public.tips
  for each row execute function public.set_updated_at();
alter table public.tips enable row level security;
create policy tips_select_public on public.tips for select using (is_public);

alter table public.profiles
  add column tips_enabled boolean not null default false,
  add column tips_time time not null default '10:00';
