-- Tempo AI usage ledger and daily budget (Tempo Flow TRD §3.1, §4.2). Additive only.
-- Undo: insforge/undo/tempo_ai_usage.sql
create table public.ai_usage (
 id uuid primary key default gen_random_uuid(),
 user_id uuid references auth.users(id) on delete set null,
 app text not null default 'tempo' check(length(app) between 1 and 40),
 day date not null default (clock_timestamp() at time zone 'utc')::date,
 provider text not null check(length(provider) between 1 and 60),
 model text not null check(length(model) between 1 and 200),
 tokens_in integer not null default 0 check(tokens_in >= 0),
 tokens_out integer not null default 0 check(tokens_out >= 0),
 cost_usd numeric(10,4) not null default 0 check(cost_usd >= 0),
 byok boolean not null default false,
 price_known boolean not null default true,
 created_at timestamptz not null default clock_timestamp()
);
create index ai_usage_app_day on public.ai_usage(app,day);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from public,anon,authenticated;

-- record: one row per model call. BYOK rows always cost 0 to Amit.
-- spent_today: built-in spend for one app today (UTC day), BYOK excluded.
create function public.ai_budget(op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare today date := (clock_timestamp() at time zone 'utc')::date;
 own boolean := coalesce((a->>'byok')::boolean,false);
begin
 if op='record' then
   insert into public.ai_usage(user_id,app,provider,model,tokens_in,tokens_out,cost_usd,byok,price_known)
   values(nullif(a->>'user_id','')::uuid,coalesce(a->>'app','tempo'),a->>'provider',a->>'model',
     greatest(coalesce((a->>'tokens_in')::integer,0),0),greatest(coalesce((a->>'tokens_out')::integer,0),0),
     case when own then 0 else greatest(coalesce((a->>'cost_usd')::numeric,0),0) end,
     own,coalesce((a->>'price_known')::boolean,true));
   return jsonb_build_object('ok',true);
 elsif op='spent_today' then
   return jsonb_build_object('usd',coalesce((select sum(cost_usd) from public.ai_usage
     where app=coalesce(a->>'app','tempo') and day=today and not byok),0));
 end if;
 raise invalid_parameter_value;
end $$;
revoke execute on function public.ai_budget(text,jsonb) from public,anon,authenticated;
