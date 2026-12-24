-- Access: who may come in, and the agent test account (docs/contracts/tempo-wave.md, wave2/tempo-access).
-- Additive only. Undo: insforge/undo/access_tables.sql. Only the server reads or writes these tables.

-- The admin's yes or no for an email. It counts once that email is verified by a sign-in code.
create table public.access_emails (
  email text primary key check (email = lower(email) and length(email) between 3 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  state text not null check (state in ('approved','declined')),
  decided_by uuid references auth.users(id) on delete set null,
  created_at bigint not null,
  updated_at bigint not null
);

-- Tries for each address and each email. The key is a keyed hash, so no address or email is kept here.
create table public.access_attempts (
  bucket text not null check (length(bucket) between 1 and 40),
  key text not null check (key ~ '^[0-9a-f]{64}$'),
  starts_at bigint not null,
  tries integer not null check (tries > 0),
  primary key (bucket,key)
);
create index access_attempts_old on public.access_attempts(starts_at);

-- An account an outside agent drives with an email and a password. An account is born as one and stays one.
create table public.agent_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- scrypt with its own salt, made on the server. Never sent to a browser.
  password_hash text not null check (password_hash ~ '^scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$'),
  switched_on boolean not null default true,
  limit_usd numeric(10,4) not null default 5 check (limit_usd between 0 and 5),
  seen_at bigint,
  created_at bigint not null,
  updated_at bigint not null
);

create table public.agent_visits (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references public.agent_accounts(user_id) on delete cascade,
  -- 'again' is the same sign-in, used after 30 minutes of quiet.
  kind text not null check (kind in ('sign-in','again')),
  session_hash text not null check (session_hash ~ '^[0-9a-f]{64}$'),
  is_open boolean not null default true,
  device text not null check (length(device) between 1 and 80),
  -- What the account had spent that day when the visit began.
  spent_usd numeric(10,4) not null default 0,
  started_at bigint not null,
  seen_at bigint not null
);
create index agent_visits_owner on public.agent_visits(user_id,started_at desc);
create index agent_visits_session on public.agent_visits(session_hash) where is_open;

-- Money set aside while a model call runs. A call that never comes back keeps its share until the day ends.
create table public.agent_holds (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references public.agent_accounts(user_id) on delete cascade,
  day date not null,
  usd numeric(10,4) not null check (usd > 0),
  created_at bigint not null,
  closed_at bigint
);
create index agent_holds_open on public.agent_holds(user_id,day) where closed_at is null;
create index if not exists ai_usage_user_day on public.ai_usage(user_id,day);

alter table public.access_emails enable row level security;
alter table public.access_attempts enable row level security;
alter table public.agent_accounts enable row level security;
alter table public.agent_visits enable row level security;
alter table public.agent_holds enable row level security;
revoke all on public.access_emails, public.access_attempts, public.agent_accounts, public.agent_visits,
  public.agent_holds from public, anon, authenticated;
