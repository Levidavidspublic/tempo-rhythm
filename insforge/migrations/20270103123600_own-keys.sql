-- Keep the site's daily rounding, but count sub-cent calls at full precision for the plan.
alter table public.ai_usage add column plan_usd numeric check (plan_usd>=0);
alter table public.ai_usage alter column plan_usd set default nullif(current_setting('tempo.plan_usd',true),'')::numeric;

-- The existing function still owns site limits, notices, visits, settlement and personal holds.
alter function public.ai_budget(text,jsonb) rename to ai_site_budget;
create function public.ai_budget(op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  person uuid;
  prefs public.account_preferences;
  tier text;
  cents numeric;
  result jsonb;
  first_day date;
  next_month date;
  total numeric;
  previous text;
begin
  if op='record' and a->>'meter'='monthly' and not coalesce((a->>'byok')::boolean,false)
    and a->>'hold' is not null and (a->>'exact_usd')::numeric>0 then
    previous:=current_setting('tempo.plan_usd',true);
    perform set_config('tempo.plan_usd',a->>'exact_usd',true);
    result:=public.ai_site_budget(op,a);
    perform set_config('tempo.plan_usd',coalesce(previous,''),true);
    return result;
  end if;
  if op is distinct from 'reserve' or a->>'meter' is distinct from 'monthly' then
    return public.ai_site_budget(op,a);
  end if;
  person:=nullif(a->>'user_id','')::uuid;
  select * into prefs from public.account_preferences where user_id=person for update;
  if not found then return '{"ok":false,"period":true}'; end if;
  if a ? 'plans' then
    tier:=public.plans_op(person,'read',a->'plans')->>'access';
    if tier in ('essential','voice') then cents:=(a->'plans'->>tier)::numeric; end if;
  else
    cents:=case prefs.tier when 20 then prefs.included20 when 50 then prefs.included50 end;
  end if;
  if cents is null or cents<=0 then return '{"ok":false,"period":true}'; end if;
  begin
    result:=public.ai_site_budget(op,a);
    if result->>'ok'='true' then
      select date_trunc('month',day::timestamp)::date into strict first_day
        from public.ai_holds where id=(result->>'hold')::uuid and user_id=person;
      next_month:=first_day+interval '1 month';
      select coalesce((select sum(coalesce(plan_usd,cost_usd)) from public.ai_usage
          where user_id=person and day>=first_day and day<next_month and not byok and provider<>'fake'),0)
        + coalesce((select sum(usd) from public.ai_holds
          where user_id=person and day>=first_day and day<next_month and closed_at is null),0)
        into total;
      if total*100>cents then raise sqlstate 'PT001'; end if;
    end if;
  exception when sqlstate 'PT001' then
    return '{"ok":false,"period":true}';
  end;
  return result;
end $$;
revoke execute on function public.ai_budget(text,jsonb) from public,anon,authenticated;
