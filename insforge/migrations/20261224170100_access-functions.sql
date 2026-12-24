-- The access area's rules. Undo: insforge/undo/access_functions.sql. Server only.
-- u is the owner the server read from the session. With the zero id the server speaks for itself.
create function public.access_ms() returns bigint
language sql volatile set search_path = pg_catalog, pg_temp as $$
  select floor(extract(epoch from clock_timestamp())*1000)::bigint
$$;

create function public.access_is_agent(u uuid) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select exists(select from public.agent_accounts where user_id=u)
$$;

-- The one thing that tells a token from every other: its own id. A token without one is nobody's here. The moment it was
-- issued is not enough, because two sessions can begin in the same second.
create function public.access_token_key(claims jsonb) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when length(claims->>'jti') between 8 and 200 and claims->>'exp' ~ '^[0-9]{1,12}$' then claims->>'jti' end
$$;

-- True when the caller's own token came through an open password session.
create function public.access_agent_token(u uuid) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select exists(select from public.agent_tokens t join public.agent_visits v
      on v.user_id=t.user_id and v.session_hash=t.session_hash and v.is_open
    where t.user_id=u and t.token_key=public.access_token_key(nullif(current_setting('request.jwt.claims',true),'')::jsonb))
$$;

-- Every row rule asks this function. For everyone but an agent account it answers as in 20261127030000.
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
  ) and (not public.access_is_agent(auth.uid()) or public.access_agent_token(auth.uid()));
$$;

-- The visit a session is on now.
create function public.access_agent_current(u uuid, session text) returns uuid
language sql stable set search_path = pg_catalog, pg_temp as $$
  select id from public.agent_visits where user_id=u and session_hash=session and is_open order by started_at desc,id limit 1
$$;

-- A declined email is out from the first moment of its account, whatever list it is on.
create function public.access_gate_guard() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if exists(select from public.access_emails where email=lower(new.email) and state='declined') then
      new.approval_status := 'revoked';
      new.approval_updated_by := 'declined-email';
    end if;
  elsif public.access_is_agent(new.user_id) and (new.role = 'admin'
      or new.legacy_convex_id is distinct from 'agent:'||new.user_id) then
    -- The agent account is never an admin, and the proxy knows it by its mark.
    raise insufficient_privilege;
  end if;
  return new;
end $$;
create trigger access_gate_guard before insert or update on public.account_gate
  for each row execute function public.access_gate_guard();

-- The agent account adds no keys and connects no real apps, on any road.
create function public.access_agent_refused() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if public.access_is_agent(new.user_id) then raise insufficient_privilege; end if;
  return new;
end $$;
create trigger access_agent_refused before insert or update on public.ai_keys
  for each row execute function public.access_agent_refused();
create trigger access_agent_refused before insert or update on public.mcp_tokens
  for each row execute function public.access_agent_refused();
create trigger access_agent_refused before insert or update on public.oauth_pending
  for each row execute function public.access_agent_refused();
create trigger access_agent_refused before insert or update on public.connections
  for each row execute function public.access_agent_refused();

-- Spent and set aside today, in UTC like the site's own limit.
create function public.access_agent_spent(u uuid) returns numeric
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce((select sum(cost_usd) from public.ai_usage
      where user_id=u and day=(clock_timestamp() at time zone 'utc')::date and not byok),0)
    + coalesce((select sum(usd) from public.ai_holds
      where user_id=u and day=(clock_timestamp() at time zone 'utc')::date and closed_at is null),0)
$$;

-- The usage ledger of 20261221010000_tempo-ai-usage.sql, with money set aside before each call.
-- reserve: a = {app?, user_id, usd, cap, session?}. One step for both limits: cap for the site, and an agent account's
--          own. Both rows are locked, always the site's first. {ok:false} when it does not fit in either.
-- release: a = {hold}. The call cost nothing, so the money is free again.
-- record:  as before. With a hold, the real cost takes its place, on the day that made room for it. With an estimate
--          (the fake model, which has no real cost) the check and the row are one step, and an agent account is charged
--          the estimate.
create or replace function public.ai_budget(op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare today date := (clock_timestamp() at time zone 'utc')::date;
 site text := coalesce(a->>'app','tempo');
 own boolean := coalesce((a->>'byok')::boolean,false);
 who uuid := nullif(a->>'user_id','')::uuid;
 cost numeric := case when own then 0 else greatest(coalesce((a->>'cost_usd')::numeric,0),0) end;
 want numeric;
 g public.agent_accounts;
 h public.ai_holds;
 visit uuid;
 fits boolean;
begin
 if op='reserve' then
   want := ceil((a->>'usd')::numeric*10000)/10000;
   if want is null or want < 0 or a->>'cap' is null then return jsonb_build_object('ok',false); end if;
   insert into public.ai_budget_days(app,day) values(site,today) on conflict do nothing;
   perform from public.ai_budget_days where app=site and day=today for update;
   select * into g from public.agent_accounts where user_id=who for update;
   if found then visit := public.access_agent_current(who,a->>'session'); end if;
   -- One statement, after both locks: what is spent and what is set aside are seen at the same moment.
   select coalesce((select sum(cost_usd) from public.ai_usage where app=site and day=today and not byok and provider<>'fake'),0)
       + coalesce((select sum(usd) from public.ai_holds where app=site and day=today and closed_at is null),0)
       + want <= (a->>'cap')::numeric
     and (g.user_id is null or (g.switched_on and public.access_agent_spent(who) + want <= g.limit_usd)) into fits;
   if fits is not true then return jsonb_build_object('ok',false); end if;
   insert into public.ai_holds(app,user_id,visit_id,day,usd,created_at) values(site,who,visit,today,want,public.access_ms())
     returning * into h;
   return jsonb_build_object('ok',true,'hold',h.id);
 elsif op='release' then
   update public.ai_holds set closed_at=public.access_ms() where id=(a->>'hold')::uuid and closed_at is null;
   return jsonb_build_object('ok',true);
 elsif op='record' then
   if a ? 'estimate' and not own then
     select * into g from public.agent_accounts where user_id=who for update;
     if found then
       cost := greatest(ceil((a->>'estimate')::numeric*10000)/10000,0.0001);
       if cost is null or not g.switched_on or public.access_agent_spent(who) + cost > g.limit_usd then
         return jsonb_build_object('ok',false); end if;
       visit := public.access_agent_current(who,a->>'session');
     end if;
   end if;
   -- The visit that set the money aside pays, whichever device was busy since.
   if a->>'hold' is not null then
     update public.ai_holds set closed_at=public.access_ms() where id=(a->>'hold')::uuid and user_id is not distinct from who
       and closed_at is null returning * into h;
     if found then
       visit := h.visit_id;
       today := h.day;
     end if;
   end if;
   insert into public.ai_usage(user_id,app,day,provider,model,tokens_in,tokens_out,cost_usd,byok,price_known,visit_id)
   values(who,site,today,a->>'provider',a->>'model',
     greatest(coalesce((a->>'tokens_in')::integer,0),0),greatest(coalesce((a->>'tokens_out')::integer,0),0),
     cost,own,coalesce((a->>'price_known')::boolean,true),visit);
   return jsonb_build_object('ok',true);
 elsif op='spent_today' then
   -- The fake model costs nothing, so its made-up charges never use up the site's day.
   return jsonb_build_object('usd',coalesce((select sum(cost_usd) from public.ai_usage
     where app=site and day=today and not byok and provider<>'fake'),0));
 end if;
 raise invalid_parameter_value;
end $$;

-- Signs an agent account out everywhere. Its sessions close for good, and with them their tokens. The gate closes too.
create function public.access_agent_close(u uuid) returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare stamp bigint := public.access_ms();
begin
  update public.agent_visits set is_open=false where user_id=u and is_open;
  delete from public.agent_tokens where user_id=u;
  update public.account_gate set is_active=false,updated_at=greatest(updated_at+1,stamp) where user_id=u;
end $$;

-- A new visit, and what the admins are told: the line and the browsers to tell.
create function public.access_agent_visit(u uuid, what text, session text, tool text) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v public.agent_visits; stamp bigint := public.access_ms();
begin
  insert into public.agent_visits(user_id,kind,session_hash,device,spent_usd,started_at,seen_at)
    values(u,what,session,coalesce(nullif(btrim(left(tool,80)),''),'Unknown device'),public.access_agent_spent(u),stamp,stamp)
    returning * into v;
  return jsonb_build_object('id',v.id,'targets',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'endpoint',p.endpoint,'keys',p.keys) order by p.created_at,p.id),'[]')
    from public.push_subscriptions p
    join public.outreach_settings s on s.user_id=p.user_id and s.browser_on
    join public.account_gate g on g.user_id=p.user_id and g.role='admin' and g.approval_status='approved'
      and coalesce(g.is_active,true) and g.deleted_at is null
    where p.deleted_at is null));
end $$;

-- Made-up data for the agent account, saved the way an accepted proposal is.
create function public.access_agent_seed(u uuid) returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare made jsonb; item jsonb; saved jsonb;
begin
  made := public.flow_proposal(u,'propose',jsonb_build_object('from',jsonb_build_object('area','coach','id',null),'items',
    jsonb_build_array(
      jsonb_build_object('kind','task','title','Water the office plants','confidence',1,'why',null,
        'payload',jsonb_build_object('title','Water the office plants','priority','low')),
      jsonb_build_object('kind','task','title','Write the made-up report','confidence',1,'why',null,
        'payload',jsonb_build_object('title','Write the made-up report','priority','high','timeEstimate',30)),
      jsonb_build_object('kind','task','title','Book a pretend room','confidence',1,'why',null,
        'payload',jsonb_build_object('title','Book a pretend room','priority','medium')),
      jsonb_build_object('kind','page','title','Practice page','confidence',1,'why',null,
        'payload',jsonb_build_object('title','Practice page','body','Everything in this account is made up.','pageType','plain')))));
  if made ? 'error' then raise invalid_parameter_value; end if;
  for item in select value from jsonb_array_elements(made->'proposals') loop
    saved := public.flow_proposal(u,'accept',jsonb_build_object('id',item->>'id'));
    if saved ? 'error' then raise invalid_parameter_value; end if;
  end loop;
end $$;

-- Puts the made-up data back. The account is a test fixture, so rows that have no deleted_at are removed.
create function public.access_agent_reset(u uuid) returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare t record;
begin
  perform from public.agent_accounts where user_id=u for update;
  if not found then raise no_data_found; end if;
  for t in select c.table_name as name,c.data_type as kind,
      (select x.data_type from information_schema.columns x where x.table_schema='public'
        and x.table_name=c.table_name and x.column_name='updated_at') as stamped
      from information_schema.columns c
      join information_schema.tables b on b.table_schema='public' and b.table_name=c.table_name and b.table_type='BASE TABLE'
      where c.table_schema='public' and c.column_name='deleted_at'
        and c.table_name not in ('account_gate','user_preferences','push_subscriptions')
        and exists(select from information_schema.columns x where x.table_schema='public'
          and x.table_name=c.table_name and x.column_name='user_id' and x.data_type='uuid')
      order by c.table_name loop
    execute format('update public.%I set deleted_at=%s%s where user_id=$1 and deleted_at is null',t.name,
      case t.kind when 'bigint' then 'public.access_ms()' else 'clock_timestamp()' end,
      case t.stamped when 'bigint' then ',updated_at=greatest(updated_at+1,public.access_ms())'
        when 'timestamp with time zone' then ',updated_at=clock_timestamp()' else '' end) using u;
  end loop;
  delete from public.harness_runs where user_id=u;
  delete from public.coach_outreach where user_id=u;
  delete from public.today_fresh where user_id=u;
  delete from public.flow_proposals where user_id=u;
  perform public.access_agent_seed(u);
end $$;

-- One line of the admin's list. A person with an account, or an email that has none yet.
create function public.access_people() returns table(id uuid,email text,source text,state text,verified boolean,at bigint)
language sql stable set search_path = pg_catalog, pg_temp as $$
  select g.user_id,lower(x.email),'account',
      case when g.approval_status = 'approved' then 'approved' when g.approval_status = 'revoked' then 'declined'
        -- The email has its yes, and waits for its check.
        when not x.email_verified and exists(select from public.access_emails y where y.email=lower(x.email) and y.state='approved')
          then 'approved' else 'waiting' end,x.email_verified,g.created_at
    from public.account_gate g join auth.users x on x.id=g.user_id
    where g.deleted_at is null and g.role is distinct from 'admin' and not public.access_is_agent(g.user_id)
  union all
  select null,coalesce(e.email,w.email),case when w.email is null then 'added' else 'list' end,
      coalesce(e.state,'waiting'),false,coalesce(w.at,e.created_at)
    from public.access_emails e full join (select lower(email) as email,
        max(floor(extract(epoch from created_at)*1000))::bigint as at from public.waitlist_signups group by 1) w on w.email=e.email
    where not exists(select from auth.users x where lower(x.email)=coalesce(e.email,w.email))
$$;

create function public.flow_access(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := public.access_ms();
  me public.account_gate;
  g public.account_gate;
  agent public.agent_accounts;
  mail text;
  item jsonb;
  n integer;
  full_up boolean := false;
begin
  if u is null then raise insufficient_privilege; end if;
  if jsonb_typeof(a) is distinct from 'object' then return jsonb_build_object('error','validation'); end if;

  -- The server's own work. No account has this id.
  if u = '00000000-0000-0000-0000-000000000000' then
    if op = 'attempt' then
      -- a = {bucket, windowMs, keys: [{key, limit}]}. Every key is counted, also after a refusal.
      delete from public.access_attempts where starts_at < stamp - 86400000;
      for item in select value from jsonb_array_elements(a->'keys') order by value->>'key' loop
        insert into public.access_attempts as t(bucket,key,starts_at,tries) values(a->>'bucket',item->>'key',stamp,1)
          on conflict (bucket,key) do update set
            tries=case when t.starts_at <= stamp-(a->>'windowMs')::bigint then 1 else least(t.tries+1,1000000) end,
            starts_at=case when t.starts_at <= stamp-(a->>'windowMs')::bigint then stamp else t.starts_at end
          returning tries into n;
        full_up := full_up or n > (item->>'limit')::integer;
      end loop;
      return jsonb_build_object('ok',not full_up);
    elsif op = 'admit' then
      -- After a verified code. Only a waiting account with a pre-approved, verified email gets in.
      update public.account_gate t set approval_status='approved',approval_updated_by='pre-approved',
          approval_updated_at=stamp,updated_at=greatest(t.updated_at+1,stamp)
        from auth.users x join public.access_emails e on e.email=lower(x.email) and e.state='approved'
        where t.user_id=(a->>'id')::uuid and x.id=t.user_id and x.email_verified and t.approval_status='pending'
          and coalesce(t.is_active,true) and t.deleted_at is null;
      return jsonb_build_object('admitted',found);
    elsif op = 'agent_login' then
      return coalesce((select jsonb_build_object('id',t.user_id,'hash',t.password_hash)
        from public.agent_accounts t join auth.users x on x.id=t.user_id join public.account_gate q on q.user_id=t.user_id
        where lower(x.email)=lower(a->>'email') and t.switched_on and q.approval_status='approved' and q.deleted_at is null),'{}');
    elsif op = 'agent_leave' then
      -- An ordinary sign-out ends one session. The last one to go closes the gate.
      select t.* into agent from public.agent_accounts t join public.agent_visits v on v.user_id=t.user_id
        where v.session_hash=a->>'session' limit 1 for update of t;
      if found then
        update public.agent_visits set is_open=false where user_id=agent.user_id and session_hash=a->>'session' and is_open;
        delete from public.agent_tokens where user_id=agent.user_id and session_hash=a->>'session';
        if not exists(select from public.agent_visits where user_id=agent.user_id and is_open) then
          perform public.access_agent_close(agent.user_id);
        end if;
      end if;
      return jsonb_build_object('ok',true);
    elsif op in ('agent_open','agent_seen') then
      select * into agent from public.agent_accounts where user_id=(a->>'id')::uuid for update;
      if not found or not agent.switched_on then return jsonb_build_object('ok',false); end if;
      select * into g from public.account_gate where user_id=agent.user_id for update;
      if g.approval_status <> 'approved' or g.deleted_at is not null then return jsonb_build_object('ok',false); end if;
      if op = 'agent_open' then
        -- The password may have changed since it was checked.
        if a->>'hash' is distinct from agent.password_hash then return jsonb_build_object('ok',false); end if;
        update public.account_gate set is_active=true,updated_at=greatest(updated_at+1,stamp) where user_id=agent.user_id;
      elsif g.is_active is not true or not exists(select from public.agent_visits
          where user_id=agent.user_id and session_hash=a->>'session' and is_open) then
        return jsonb_build_object('ok',false);
      end if;
      update public.agent_accounts set seen_at=stamp,updated_at=stamp where user_id=agent.user_id;
      if op = 'agent_seen' then
        -- From here on this token may read the account's data. Tokens that have ended make room.
        delete from public.agent_tokens where expires_at < stamp;
        if public.access_token_key(a->'token') is not null then
          insert into public.agent_tokens(user_id,session_hash,token_key,expires_at)
            values(agent.user_id,a->>'session',public.access_token_key(a->'token'),(a#>>'{token,exp}')::bigint*1000)
            on conflict do nothing;
        end if;
        -- Each device has its own quiet.
        update public.agent_visits set seen_at=stamp where id=public.access_agent_current(agent.user_id,a->>'session')
          and seen_at > stamp-1800000;
        if found then return jsonb_build_object('ok',true); end if;
      end if;
      return jsonb_build_object('ok',true,'visit',public.access_agent_visit(agent.user_id,
        case op when 'agent_open' then 'sign-in' else 'again' end,a->>'session',a->>'device'));
    end if;
    raise invalid_parameter_value;
  end if;

  -- The row is held through the write, so an admin who loses the role at this moment does not get through.
  select * into me from public.account_gate where user_id=u for share;
  if not found or me.deleted_at is not null or not coalesce(me.is_active,true) or me.approval_status = 'revoked'
    or not exists(select from auth.users where id=u and email_verified) then return jsonb_build_object('error','approval'); end if;
  if op = 'me' then
    return jsonb_build_object('state',case me.approval_status when 'approved' then 'in' else 'waiting' end,
      'admin',me.approval_status='approved' and me.role is not distinct from 'admin');
  end if;
  if me.approval_status <> 'approved' then return jsonb_build_object('error','approval'); end if;
  if me.role is distinct from 'admin' or public.access_is_agent(u) then return jsonb_build_object('error','forbidden'); end if;

  if op = 'admin_list' then
    n := coalesce((a->>'limit')::integer,200);
    if n not between 1 and 5000 then raise invalid_parameter_value; end if;
    return jsonb_build_object('waiting',(select count(*) from public.access_people() p where p.state='waiting'),
      'more',(select count(*) from public.access_people()) > n,
      'people',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'email',p.email,'from',p.source,'state',p.state,'verified',p.verified,'at',p.at)
        order by p.at desc,p.email),'[]') from (select * from public.access_people() q order by q.at desc,q.email limit n) p));
  end if;

  if op in ('approve','decline','preapprove_email') then
    mail := lower(btrim(a->>'email'));
    if op <> 'preapprove_email' and a->>'id' is not null then
      select * into g from public.account_gate where user_id=(a->>'id')::uuid and deleted_at is null for update;
      if not found then return jsonb_build_object('error','missing'); end if;
    else
      if mail is null then raise invalid_parameter_value; end if;
      -- Someone may have signed up since the list was drawn.
      select t.* into g from public.account_gate t join auth.users x on x.id=t.user_id
        where lower(x.email)=mail and t.deleted_at is null for update of t;
    end if;
    if g.user_id is not null then
      if g.role is not distinct from 'admin' or public.access_is_agent(g.user_id) then return jsonb_build_object('error','forbidden'); end if;
      -- Adding an email never brings a declined person back. Approve on their own line does.
      if op = 'preapprove_email' and g.approval_status = 'revoked' then return jsonb_build_object('error','conflict'); end if;
      select lower(email) into mail from auth.users where id=g.user_id;
      -- A yes is about the email. An account whose email is not verified yet waits, and 'admit' lets it in at the check.
      update public.account_gate set approval_status=case when op='decline' then 'revoked'
          when exists(select from auth.users x where x.id=g.user_id and x.email_verified) then 'approved' else 'pending' end,
        approval_updated_by=u::text,approval_updated_at=stamp,updated_at=greatest(updated_at+1,stamp) where user_id=g.user_id;
    elsif op = 'preapprove_email' and exists(select from public.access_emails where email=mail and state='declined') then
      return jsonb_build_object('error','conflict');
    end if;
    insert into public.access_emails as e(email,state,decided_by,created_at,updated_at)
      values(mail,case op when 'decline' then 'declined' else 'approved' end,u,stamp,stamp)
      on conflict (email) do update set state=excluded.state,decided_by=u,updated_at=stamp;
    return jsonb_build_object('person',(select jsonb_build_object('id',p.id,'email',p.email,'from',p.source,'state',p.state,'verified',p.verified,'at',p.at)
      from public.access_people() p where p.email=mail limit 1));
  end if;

  if op = 'agent_visits' then
    return jsonb_build_object('agents',(select coalesce(jsonb_agg(jsonb_build_object('id',t.user_id,'email',x.email,
        'on',t.switched_on,'limitUsd',t.limit_usd,'spentTodayUsd',public.access_agent_spent(t.user_id),'seenAt',t.seen_at,
        'backgroundUsd',(select coalesce(sum(m.cost_usd),0) from public.ai_usage m where m.user_id=t.user_id and not m.byok
          and m.visit_id is null and m.day=(clock_timestamp() at time zone 'utc')::date),
        'signedIn',exists(select from public.agent_visits v where v.user_id=t.user_id and v.is_open)) order by t.created_at,t.user_id),'[]')
        from public.agent_accounts t join auth.users x on x.id=t.user_id),
      'visits',(select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'agentId',v.user_id,'email',v.email,'kind',v.kind,'device',v.device,
        'startedAt',v.started_at,'seenAt',v.seen_at,'spentTodayUsd',v.spent_usd,
'costUsd',(select coalesce(sum(m.cost_usd),0) from public.ai_usage m where m.visit_id=v.id and not m.byok))
        order by v.started_at desc,v.id),'[]')
        from (select w.*,x.email from public.agent_visits w join auth.users x on x.id=w.user_id
          order by w.started_at desc,w.id limit 50) v));
  end if;

  if op = 'agent_set_password' then
    -- The server made the hash, and made the account itself when it is a new one.
    -- The agent's own row first, like every other lock on it.
    perform from public.agent_accounts where user_id=(a->>'id')::uuid for update;
    select * into g from public.account_gate where user_id=(a->>'id')::uuid and deleted_at is null for update;
    if not found then return jsonb_build_object('error','missing'); end if;
    if public.access_is_agent(g.user_id) then
      update public.agent_accounts set password_hash=a->>'hash',updated_at=stamp where user_id=g.user_id;
      perform public.access_agent_close(g.user_id);
    else
      if (a->>'isNew')::boolean is not true then return jsonb_build_object('error','missing'); end if;
      -- Someone's own account never becomes an agent account.
      if g.role is not distinct from 'admin' or g.approval_status <> 'pending' or g.legacy_convex_id is not null
        or not exists(select from auth.users where id=g.user_id and email_verified)
        or exists(select from public.profiles where user_id=g.user_id and onboarded_at is not null)
        then return jsonb_build_object('error','conflict'); end if;
      update public.account_gate set approval_status='approved',approval_updated_by=u::text,approval_updated_at=stamp,
        legacy_convex_id='agent:'||g.user_id,is_active=false,updated_at=greatest(updated_at+1,stamp) where user_id=g.user_id;
      insert into public.agent_accounts(user_id,password_hash,created_at,updated_at) values(g.user_id,a->>'hash',stamp,stamp);
      perform public.access_agent_seed(g.user_id);
    end if;
    return jsonb_build_object('id',g.user_id);
  end if;

  if op in ('agent_sign_out_all','agent_switch','agent_reset_data') then
    select * into agent from public.agent_accounts where user_id=(a->>'id')::uuid for update;
    if not found then return jsonb_build_object('error','missing'); end if;
    if op = 'agent_reset_data' then
      perform public.access_agent_reset(agent.user_id);
    elsif op = 'agent_sign_out_all' then
      perform public.access_agent_close(agent.user_id);
    else
      if (a ? 'on' and jsonb_typeof(a->'on') <> 'boolean') or (a ? 'limitUsd' and jsonb_typeof(a->'limitUsd') <> 'number')
        or not (a ? 'on' or a ? 'limitUsd') then raise invalid_parameter_value; end if;
      update public.agent_accounts set switched_on=coalesce((a->>'on')::boolean,switched_on),
        limit_usd=coalesce((a->>'limitUsd')::numeric,limit_usd),updated_at=stamp where user_id=agent.user_id;
      if (a->>'on')::boolean is false then perform public.access_agent_close(agent.user_id); end if;
    end if;
    return jsonb_build_object('id',agent.user_id);
  end if;
  return jsonb_build_object('error','validation');
exception
  when invalid_parameter_value or check_violation or not_null_violation or invalid_text_representation
    or numeric_value_out_of_range then
    -- The server's own work fails aloud. A person gets our word for it.
    if u = '00000000-0000-0000-0000-000000000000' then raise; end if;
    return jsonb_build_object('error','validation');
end $$;

revoke execute on function
  public.access_ms(),
  public.access_is_agent(uuid),
  public.access_token_key(jsonb),
  public.access_agent_token(uuid),
  public.access_agent_current(uuid,text),
  public.access_gate_guard(),
  public.access_agent_refused(),
  public.access_agent_spent(uuid),
  public.access_agent_close(uuid),
  public.access_agent_visit(uuid,text,text,text),
  public.access_agent_seed(uuid),
  public.access_agent_reset(uuid),
  public.access_people(),
  public.flow_access(uuid,text,jsonb)
  from public, anon, authenticated;
