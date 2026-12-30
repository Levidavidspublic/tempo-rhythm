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
-- scrypt with its own salt, made on the server. Never sent to a browser.
create table public.agent_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  
  password_hash text not null check (password_hash ~ '^scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$'),
  switched_on boolean not null default true,
  limit_usd numeric(10,4) not null default 5 check (limit_usd between 0 and 5),
  seen_at bigint,
  created_at bigint not null,
  updated_at bigint not null
);

-- 'again' is the same sign-in, used after 30 minutes of quiet.
-- What the account had spent that day when the visit began.
create table public.agent_visits (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references public.agent_accounts(user_id) on delete cascade,
  
  kind text not null check (kind in ('sign-in','again')),
  session_hash text not null check (session_hash ~ '^[0-9a-f]{64}$'),
  is_open boolean not null default true,
  device text not null check (length(device) between 1 and 80),
  
  spent_usd numeric(10,4) not null default 0,
  started_at bigint not null,
  seen_at bigint not null
);
create index agent_visits_owner on public.agent_visits(user_id,started_at desc);
create index agent_visits_session on public.agent_visits(session_hash) where is_open;

-- The InsForge tokens an open session showed to Tempo's own door. Row security lets an agent account's token read data
-- only when it is one of these, so a token from an emailed code, or from before a sign-out, reads nothing.
-- The token's own id, its jti. Never the token.
create table public.agent_tokens (
  user_id uuid not null references public.agent_accounts(user_id) on delete cascade,
  session_hash text not null check (session_hash ~ '^[0-9a-f]{64}$'),
  
  token_key text not null check (length(token_key) between 8 and 200),
  expires_at bigint not null,
  primary key (user_id,token_key,session_hash)
);

-- One row for each app and day. Whoever sets money aside holds it, so two calls at one moment take turns.
create table public.ai_budget_days (
  app text not null check (length(app) between 1 and 40),
  day date not null,
  primary key (app,day)
);

-- Money set aside while a model call runs, for everyone. It counts for the site's day, and for an agent account's own
-- day too. A call that never comes back keeps its share until the day ends.
create table public.ai_holds (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  app text not null,
  user_id uuid references auth.users(id) on delete set null,
  visit_id uuid references public.agent_visits(id) on delete set null,
  day date not null,
  usd numeric(10,4) not null check (usd >= 0),
  created_at bigint not null,
  closed_at bigint
);
create index ai_holds_site on public.ai_holds(app,day) where closed_at is null;
create index ai_holds_user on public.ai_holds(user_id,day) where closed_at is null;
create index if not exists ai_usage_user_day on public.ai_usage(user_id,day);

-- Which visit of an agent account a model call belongs to. Null for everyone else, and for work in the background.
alter table public.ai_usage add column visit_id uuid references public.agent_visits(id) on delete set null;
create index ai_usage_visit on public.ai_usage(visit_id) where visit_id is not null;

alter table public.access_emails enable row level security;
alter table public.access_attempts enable row level security;
alter table public.agent_accounts enable row level security;
alter table public.agent_visits enable row level security;
alter table public.agent_tokens enable row level security;
alter table public.ai_budget_days enable row level security;
alter table public.ai_holds enable row level security;
revoke all on public.access_emails, public.access_attempts, public.agent_accounts, public.agent_visits,
  public.agent_tokens, public.ai_budget_days, public.ai_holds from public, anon, authenticated;
