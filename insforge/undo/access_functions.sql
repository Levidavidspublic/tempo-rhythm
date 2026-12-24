-- Undo for 20261224170100_access-functions.sql. Puts back ai_budget of
-- 20261221010000_tempo-ai-usage.sql and account_is_active of 20261127030000_tempo-approval-gate.sql.
-- An agent account must not outlive its limit, so every one is switched off first.
update public.account_gate set is_active = false where legacy_convex_id like 'agent:%';
create or replace function public.account_is_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.account_gate
    where user_id = auth.uid()
      and deleted_at is null
      and coalesce(is_active, true)
      and approval_status = 'approved'
  );
$$;
create or replace function public.ai_budget(op text,a jsonb) returns jsonb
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
drop function public.flow_access(uuid,text,jsonb);
drop function public.access_people();
drop function public.access_agent_reset(uuid);
drop function public.access_agent_seed(uuid);
drop function public.access_agent_visit(uuid,text,text,text);
drop function public.access_agent_close(uuid);
drop function public.access_agent_fits(public.agent_accounts,numeric);
drop function public.access_agent_spent(uuid);
drop trigger access_agent_refused on public.connections;
drop trigger access_agent_refused on public.oauth_pending;
drop trigger access_agent_refused on public.mcp_tokens;
drop trigger access_agent_refused on public.ai_keys;
drop function public.access_agent_refused();
drop trigger access_gate_guard on public.account_gate;
drop function public.access_gate_guard();
drop function public.access_agent_current(uuid,text);
drop function public.access_agent_token(uuid);
drop function public.access_token_key(jsonb);
drop function public.access_is_agent(uuid);
drop function public.access_ms();
