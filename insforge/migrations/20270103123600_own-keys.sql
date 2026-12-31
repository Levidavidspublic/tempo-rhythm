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

-- Use the same transaction-local stamp as answer_write for inline saves.
alter function public.chat_thread(uuid,text,jsonb) rename to chat_before_receipts;
create function public.chat_thread(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  previous text;
  result jsonb;
  saved public.messages;
  inline boolean:=op in ('save','finish') and jsonb_typeof(a->'answer_source'->'receipt')='object';
begin
  if inline then
    previous:=current_setting('tempo.answer_source',true);
    perform set_config('tempo.answer_source',(a->'answer_source')::text,true);
  end if;
  result:=public.chat_before_receipts(u,op,a);
  if inline then perform set_config('tempo.answer_source',coalesce(previous,''),true); end if;
  if op in ('begin','finish') and result->>'answer' is not null and (inline or a->>'receipts'='true') then
    select * into strict saved from public.messages where user_id=u and role='assistant'
      and conversation_id=(result->>'id')::uuid and coach_turn=(a->>'turn')::uuid and deleted_at is null;
    if saved.answer_source ? 'receipt' then
      result:=jsonb_set(result,'{meta,receipt}',saved.answer_source->'receipt');
    end if;
    if op='finish' and result->>'replayed'='false' and a->>'extras'='true' then
      update public.messages set sources=a->'sources',artifact=a->'artifact'
        where id=saved.id and user_id=u;
      result:=result || jsonb_build_object('answerId',saved.id);
    end if;
  end if;
  return result;
end $$;
revoke execute on function public.chat_thread(uuid,text,jsonb) from public,anon,authenticated;

-- Preserve the personal provider map and add built-in receipts to the source map.
alter function public.answer_settings(uuid,text,jsonb) rename to settings_before_receipts;
create function public.answer_settings(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  result jsonb:=public.settings_before_receipts(u,op,a);
  extra jsonb;
begin
  if op='history' then
    select jsonb_object_agg(m.id,m.answer_source) into extra from
      (select id,answer_source from public.messages where user_id=u and conversation_id=(a->>'id')::uuid
       and deleted_at is null and role='assistant' and not byok and answer_source ? 'receipt'
       order by created_at desc,id desc limit 200) m;
    if extra is not null then result:=jsonb_set(result,'{sources}',(result->'sources') || extra); end if;
  end if;
  return result;
end $$;
revoke execute on function public.answer_settings(uuid,text,jsonb) from public,anon,authenticated;
