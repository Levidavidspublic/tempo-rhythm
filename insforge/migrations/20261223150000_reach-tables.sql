-- Reach: when the coach may speak first, what it said, and which browsers to tell
-- (docs/contracts/tempo-wave.md sections 4 and 6). Additive only. Undo: insforge/undo/reach_tables.sql
-- Null until the person's browser says where they are. Without it the coach stays silent.
-- Skips since the last answer. From two on, every other message is held back.
create table public.outreach_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  
  timezone text,
  morning_at time not null default '08:30',
  evening_at time not null default '20:30',
  quiet_from time not null default '22:00',
  quiet_to time not null default '07:00',
  max_per_day smallint not null default 5 check (max_per_day between 1 and 5),
  browser_on boolean not null default false,
  paused_until bigint,
  
  skips integer not null default 0 check (skips >= 0),
  hold_next boolean not null default true,
  created_at bigint not null,
  updated_at bigint not null
);

-- Held back by the slower pace. It keeps its key, so it never goes out later.
create table public.coach_outreach (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('morning','start','evening','job')),
  due_at bigint not null,
  sent_at bigint,
  body text not null check (length(body) between 1 and 1000 and body ~ '[^[:space:]]'),
  target_id uuid,
  state text not null default 'waiting' check (state in ('waiting','sent','opened','snoozed','skipped')),
  
  held boolean not null default false,
  once_key text not null check (length(once_key) between 1 and 200),
  created_at bigint not null,
  updated_at bigint not null,
  check ((state = 'waiting') = (sent_at is null)),
  check (not held or state = 'waiting')
);
create unique index coach_outreach_once on public.coach_outreach(user_id, once_key);
create index coach_outreach_owner on public.coach_outreach(user_id, sent_at desc);

create table public.push_subscriptions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null check (length(endpoint) <= 2048 and endpoint ~ '^https://[^[:space:]]+$'),
  keys jsonb not null check (jsonb_typeof(keys) = 'object'),
  created_at bigint not null,
  deleted_at bigint
);
-- One browser belongs to one person at a time.
create unique index push_subscriptions_live on public.push_subscriptions(endpoint) where deleted_at is null;
create index push_subscriptions_owner on public.push_subscriptions(user_id) where deleted_at is null;

alter table public.outreach_settings enable row level security;
alter table public.coach_outreach enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.outreach_settings, public.coach_outreach, public.push_subscriptions
  from public, anon, authenticated;
