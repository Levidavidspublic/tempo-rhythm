-- No row means the original daily policy. All regions use this same primary.
create table public.ai_period (
  singleton boolean primary key default true check(singleton),
  starts_at timestamptz not null,
  ends_at timestamptz not null check(ends_at > starts_at),
  total_cents integer not null check(total_cents >= 0),
  notices integer[] not null default '{}'
);
alter table public.ai_period enable row level security;
revoke all on public.ai_period from public,anon,authenticated;

-- Keep the attribution even if the account is removed. NULL charge = still held.
alter table public.ai_holds
  add column period_start timestamptz,
  add column feature text,
  add column charge numeric;
create index ai_holds_period on public.ai_holds(period_start) where period_start is not null;

-- Optional personal ceilings. A null ceiling leaves that window uncapped.
create table public.ai_own_limits (
  user_id uuid primary key references public.account_gate(user_id) on delete cascade,
  day_cents integer check(day_cents>=0),
  month_cents integer check(month_cents>=0)
);
alter table public.ai_own_limits enable row level security;
revoke all on public.ai_own_limits from public,anon,authenticated;

-- Personal estimates can be smaller than the daily ledger's rounding unit.
-- A pending row counts at its maximum even if the connection disappears.
alter table public.ai_usage
  alter column cost_usd type numeric,
  alter column cost_usd drop not null,
  add column own_state text check(own_state in ('held','settled','released'));
update public.ai_usage set cost_usd=null,price_known=false where byok and cost_usd=0;
alter table public.ai_usage add constraint ai_usage_cost_kind check (
  case when byok then (cost_usd is null and not price_known) or (cost_usd is not null and cost_usd>0 and price_known)
       else cost_usd is not null end
);

alter function public.ai_budget(text,jsonb) rename to ai_daily_budget;
create function public.ai_budget(op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  who uuid := nullif(a->>'user_id','')::uuid;
  limits public.ai_own_limits;
  utc_day date;
  day_used numeric;
  month_used numeric;
  reservation uuid;
  p public.ai_period;
  h public.ai_holds;
  at_time timestamptz;
  cap numeric;
  cost numeric;
  spent numeric;
  held numeric;
  expired_before bigint;
  features jsonb;
  result jsonb := '{}';
  alerts jsonb := '[]';
  level integer;
  stopped boolean := false;
begin
  -- Personal calls never take the site lock or enter the site's holds.
  if op='reserve_own' then
    if who is null then return '{"ok":false}'; end if;
    insert into public.ai_own_limits(user_id) values(who) on conflict do nothing;
    select * into strict limits from public.ai_own_limits where user_id=who for update;
    utc_day := (clock_timestamp() at time zone 'UTC')::date;
    cost := (a->>'maximum')::numeric;
    if cost<=0 then cost := null; end if;
    if limits.day_cents is not null or limits.month_cents is not null then
      if cost is null then return '{"ok":false}'; end if;
      select coalesce(sum(cost_usd) filter(where day=utc_day),0),coalesce(sum(cost_usd),0)
        into day_used,month_used from public.ai_usage
        where user_id=who and byok and own_state in ('held','settled')
          and day between date_trunc('month',utc_day::timestamp)::date and utc_day;
      if day_used+cost>limits.day_cents/100.0 or month_used+cost>limits.month_cents/100.0 then
        return '{"ok":false}';
      end if;
    end if;
    insert into public.ai_usage(user_id,app,day,provider,model,byok,price_known,cost_usd,own_state)
      values(who,coalesce(a->>'app','tempo'),utc_day,a->>'provider',a->>'model',true,cost is not null,cost,'held')
      returning id into reservation;
    return jsonb_build_object('ok',true,'hold',reservation);
  elsif op='release_own' then
    update public.ai_usage set own_state='released',cost_usd=null,price_known=false
      where id=(a->>'hold')::uuid and byok and own_state='held'
        and created_at>clock_timestamp()-interval '15 minutes';
    return jsonb_build_object('ok',found);
  elsif op='record' and (a->>'byok')::boolean then
    cost := (a->>'own_estimate_usd')::numeric;
    if cost<=0 then cost := null; end if;
    if a->>'hold' is null then
      -- Older servers have no personal reservation. Preserve their counts.
      if exists(select from public.ai_own_limits where user_id=who
        and (day_cents is not null or month_cents is not null)) then return '{"ok":false}'; end if;
      cost := coalesce(cost,(a->>'exact_usd')::numeric);
      insert into public.ai_usage(user_id,app,provider,model,tokens_in,tokens_out,byok,price_known,cost_usd,own_state)
        values(who,coalesce(a->>'app','tempo'),a->>'provider',a->>'model',coalesce((a->>'tokens_in')::int,0),
          coalesce((a->>'tokens_out')::int,0),true,cost is not null,cost,'settled');
    else
      update public.ai_usage set own_state='settled',cost_usd=coalesce(cost,cost_usd),
        tokens_in=coalesce((a->>'tokens_in')::int,0),tokens_out=coalesce((a->>'tokens_out')::int,0)
        where id=(a->>'hold')::uuid and user_id=who and byok and own_state='held'
          and created_at>clock_timestamp()-interval '15 minutes';
    end if;
    return jsonb_build_object('ok',found);
  end if;
  if op not in ('reserve','record','release','summary','enabled') then
    return public.ai_daily_budget(op,a);
  end if;
  select * into p from public.ai_period for update;
  if op='enabled' then return jsonb_build_object('enabled',found); end if;
  if not found then
    if op='summary' then return '{}'; end if;
    return public.ai_daily_budget(op,a);
  end if;

  -- Sample after the lock. A timeout is at most ten minutes; after fifteen
  -- even a late release cannot reclaim an unanswered reservation.
  at_time := clock_timestamp();
  expired_before := floor(extract(epoch from at_time)*1000)-900000;
  cap := p.total_cents/100.0;
  if op in ('record','release') then
    if a->>'hold' is null then
      if op='record' and a->>'provider'='fake' then
        return public.ai_daily_budget(op,a);
      end if;
      return '{"ok":false}';
    end if;
    select * into h from public.ai_holds where id=(a->>'hold')::uuid for update;
    if not found or h.closed_at is not null or h.created_at<=expired_before then
      return '{"ok":false}';
    end if;
    if op='record' and (h.user_id is distinct from nullif(a->>'user_id','')::uuid
      or coalesce((a->>'byok')::boolean,false)) then return '{"ok":false}'; end if;
    cost := case when op='release' then 0 else coalesce((a->>'exact_usd')::numeric,h.usd) end;
    if cost<=0 and op='record' then cost := h.usd; end if;
    result := public.ai_daily_budget(op,a || jsonb_build_object('cost_usd',cost));
    update public.ai_holds set charge=cost where id=h.id;
  end if;

  -- Expiration is a time-based classification, including on an idle site.
  -- Open holds still count in full for the agent's daily check.
  select coalesce(sum(s),0),coalesce(sum(r),0),
    coalesce(jsonb_object_agg(feature,jsonb_build_object('spent',s,'reserved',r)),'{}')
  into spent,held,features from (
    select feature,
      sum(coalesce(charge,case when created_at<=expired_before then usd else 0 end)) s,
      sum(case when charge is null and created_at>expired_before then usd else 0 end) r
    from public.ai_holds where period_start=p.starts_at group by feature
  ) totals;
  stopped := at_time>=p.ends_at or spent>=cap;
  if op='reserve' then
    cost := ceil((a->>'maximum')::numeric*10000)/10000;
    if stopped or at_time<p.starts_at or cost is null or cost<=0 or spent+held+cost>cap then
      result := '{"ok":false,"period":true}';
      stopped := stopped or (at_time>=p.starts_at and cost>0 and spent+held+cost>cap);
    else
      -- Keep the visit, account switch and agent limit. Replace the daily site ceiling.
      result := public.ai_daily_budget(op,a || jsonb_build_object('cap',1e15,'usd',cost));
      -- The daily helper can wait behind a visit or account change.
      if result->>'ok'='true' and clock_timestamp()>=p.ends_at then
        perform public.ai_daily_budget('release',result);
        result := '{"ok":false,"period":true}';
        stopped := true;
      elsif result->>'ok'='true' then
        update public.ai_holds set period_start=p.starts_at,feature=coalesce(a->>'feature','coach')
          where id=(result->>'hold')::uuid;
      end if;
    end if;
  end if;
  foreach level in array array[50,80,100] loop
    if not level=any(p.notices) and
      ((level<100 and cap>0 and spent*100>=cap*level) or (level=100 and stopped)) then
      p.notices := array_append(p.notices,level);
      update public.ai_period set notices=p.notices;
      alerts := alerts || jsonb_build_object('id',gen_random_uuid(),'targets',(
        select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'endpoint',b.endpoint,'keys',b.keys)),'[]')
        from public.push_subscriptions b
        join public.outreach_settings s on s.user_id=b.user_id and s.browser_on
        join public.account_gate g on g.user_id=b.user_id and g.role='admin' and g.approval_status='approved'
          and coalesce(g.is_active,true) and g.deleted_at is null
        where b.deleted_at is null));
    end if;
  end loop;
  if op='summary' then
    result := jsonb_build_object('budget',jsonb_build_object('spent',spent,'reserved',held,
      'left',greatest(cap-spent-held,0),'features',features,'end',p.ends_at,'notices',p.notices));
  end if;
  return result || jsonb_build_object('alerts',alerts);
end $$;
revoke execute on function public.ai_budget(text,jsonb) from public,anon,authenticated;
