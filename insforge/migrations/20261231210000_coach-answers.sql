-- Service-only. A retry reuses the question even when the first response never reached the browser.
alter table public.messages add column coach_turn uuid;
create unique index messages_coach_turn on public.messages(user_id,coach_turn,role) where coach_turn is not null;

alter function public.chat_thread(uuid,text,jsonb) rename to chat_thread_history;
create function public.chat_thread(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  token uuid := (a->>'turn')::uuid;
  cid uuid;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  question public.messages;
  answer public.messages;
  replayed boolean := false;
begin
  if op not in ('begin','finish') then
    return public.chat_thread_history(u,op,a);
  end if;
  if u is null or token is null then raise insufficient_privilege; end if;
  cid := (a->>'id')::uuid;
  perform pg_advisory_xact_lock(hashtextextended(u::text || token::text,0));
  select * into question from public.messages where user_id=u and coach_turn=token and role='user';
  if found then
    if question.deleted_at is not null or (cid is not null and cid <> question.conversation_id)
      or question.content is distinct from a->>'user' then raise invalid_parameter_value; end if;
    cid := question.conversation_id;
  end if;
  if cid is not null then
    perform 1 from public.conversations where id=cid and user_id=u and deleted_at is null for update;
    if not found then return jsonb_build_object('id',null); end if;
  end if;
  -- The turn lock covers both the lookup and insert. A competing finish
  -- waits for the winner and returns its row without replacing anything.
  select * into answer from public.messages
    where user_id=u and conversation_id=cid and coach_turn=token and role='assistant' and deleted_at is null;
  if op='begin' then
    if coalesce(length(a->>'user'),0) not between 1 and 8000 then raise invalid_parameter_value; end if;
    if cid is null then
      insert into public.conversations(user_id,title,technique,created_at,updated_at)
      values(u,left(a->>'title',80),'universal',stamp,stamp) returning id into cid;
    end if;
    if question.id is null then
      insert into public.messages(user_id,conversation_id,role,content,created_at,updated_at,coach_turn)
      values(u,cid,'user',a->>'user',stamp,stamp,token) returning * into question;
    end if;
  elsif op='finish' and answer.id is not null and question.id is not null then
    replayed := true;
  elsif op='finish' and question.id is not null then
    if coalesce(length(a->>'assistant'),0) not between 1 and 40000 then raise invalid_parameter_value; end if;
    stamp := greatest(stamp,question.created_at+1);
    insert into public.messages(user_id,conversation_id,role,content,model_used,intensity,provider,byok,created_at,updated_at,coach_turn)
    values(u,cid,'assistant',a->>'assistant',left(a->>'model',200),a->>'intensity',left(a->>'provider',60),
      coalesce((a->>'byok')::boolean,false),stamp,stamp,token) returning * into answer;
  else raise invalid_parameter_value;
  end if;
  update public.conversations set updated_at=greatest(updated_at,stamp),archived_at=null where user_id=u and id=cid;
  return jsonb_build_object('replayed',replayed,'id',cid,'question',question.id,'answer',answer.content,
    'meta',jsonb_build_object('model',answer.model_used,'intensity',answer.intensity,'byok',answer.byok));
end $$;
revoke execute on function public.chat_thread(uuid,text,jsonb) from public,anon,authenticated;

-- Receipts have no address, endpoint, content or other person's activity.
create table public.coach_receipts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_at bigint, push_at bigint
);
alter table public.coach_receipts enable row level security;
revoke all on public.coach_receipts from public,anon,authenticated;

create function public.coach_receipt(kind text, ref uuid) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  u uuid;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if kind='push' then
    select user_id into u from public.push_subscriptions where id=ref and deleted_at is null;
  elsif kind='email' then u := ref;
  else raise invalid_parameter_value;
  end if;
  if exists(select 1 from public.account_gate where user_id=u and role='admin' and approval_status='approved'
    and is_active is not false and deleted_at is null) and not public.access_is_agent(u) then
    insert into public.coach_receipts as r(user_id,email_at,push_at)
      values(u,case when kind='email' then stamp end,case when kind='push' then stamp end)
      on conflict(user_id) do update set email_at=greatest(r.email_at,excluded.email_at),push_at=greatest(r.push_at,excluded.push_at);
  end if;
  return '{}'::jsonb;
end $$;
revoke execute on function public.coach_receipt(text,uuid) from public,anon,authenticated;

-- One atomic counter across all instances and admins, reset at UTC midnight.
create table public.coach_probe (
  singleton boolean primary key default true check(singleton),
  day date not null, attempts integer not null check(attempts between 1 and 10),
  last_good timestamptz, last_ok boolean, probe_id uuid not null
);
alter table public.coach_probe enable row level security;
revoke all on public.coach_probe from public,anon,authenticated;
create function public.coach_check(u uuid, op text, probe uuid default null) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  today date := (now() at time zone 'UTC')::date;
  reserved uuid;
begin
  if not exists(select 1 from public.account_gate where user_id=u and role='admin' and approval_status='approved'
    and is_active is not false and deleted_at is null) or public.access_is_agent(u) then return jsonb_build_object('admin',false); end if;
  if op='reserve' then
    insert into public.coach_probe as p(day,attempts,last_ok,probe_id) values(today,1,false,gen_random_uuid())
      on conflict(singleton) do update set attempts=case when p.day=today then p.attempts+1 else 1 end,
        day=today,last_ok=false,probe_id=excluded.probe_id where p.day<>today or p.attempts<10
      returning probe_id into reserved;
    if not found then return jsonb_build_object('admin',true,'limited',true); end if;
  elsif op='good' then
    -- An older success cannot clear a newer failed or unfinished check.
    update public.coach_probe set last_good=now(),last_ok=true where singleton and probe_id=probe;
  elsif op is distinct from 'read' then raise invalid_parameter_value;
  end if;
  return jsonb_build_object('admin',true,'probe',reserved,'lastGood',(select last_good from public.coach_probe),
    'ok',(select last_ok from public.coach_probe),
    -- Only this admin's own history. Queued notifications are not delivery receipts.
    'email',(select email_at from public.coach_receipts where user_id=u),
    'push',(select push_at from public.coach_receipts where user_id=u),
    'voice',(select max(updated_at) from public.voice_leases where user_id=u and deleted_at is null and sentences>0),
    'reminder',(select max(sent_at) from public.coach_outreach where user_id=u and state in ('sent','opened','snoozed')),
    'connection',(select max(created_at) from public.connection_calls where user_id=u and deleted_at is null and outcome='ok' and kind='tool_call'));
end $$;
revoke execute on function public.coach_check(uuid,text,uuid) from public,anon,authenticated;
