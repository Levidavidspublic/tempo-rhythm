-- A seal needs its original owner even after the account has gone.
do $$ begin
  if to_regclass('public.executor_retired_undo') is not null then
    alter table public.executor_retired_undo rename to executor_retired;
  end if;
end $$;
create table if not exists public.executor_retired (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  sealed text not null,
  created_at timestamptz not null default clock_timestamp(),
  next_try timestamptz not null default clock_timestamp(),
  tries integer not null default 0
);
alter table public.executor_retired enable row level security;
revoke all on public.executor_retired from public,anon,authenticated;

-- Account removal also works when the preliminary disconnect did not run.
create function public.executor_removed() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  insert into public.executor_retired(user_id,sealed) values(old.user_id,old.access_token_cipher);
  return old;
end $$;
revoke all on function public.executor_removed() from public,anon,authenticated;
create trigger executor_removed after delete on public.connection_secrets
  for each row when (old.access_token_cipher is not null) execute function public.executor_removed();

-- These migrations install no database scheduler. The minute tick (POST /api/flow/tick)
-- calls cleanExecutor when the routes arrive. Each claim also removes expired rows.
-- Server maintenance only. A claim schedules its own retry if the worker stops.
create function public.executor_cleanup(op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare stamp timestamptz := clock_timestamp(); batch jsonb; expired integer;
begin
  -- Keep issued grants even when admission changes before the owner can save.
  -- Allow time for catalog validation. Once claimed, a grant cannot become live.
  if op='stage' then
    insert into public.executor_retired(id,user_id,sealed,next_try)
      values((a->>'staged')::uuid,(a->>'user')::uuid,a->>'sealed',stamp+interval '2 minutes');
    return '{}';
  end if;
  if op='finish' then
    delete from public.executor_retired where id in (select value::uuid from jsonb_array_elements_text(a->'ids'));
    return '{}';
  end if;
  if op is distinct from 'claim' then raise invalid_parameter_value; end if;
  delete from public.executor_retired where created_at <= stamp-interval '24 hours';
  get diagnostics expired = row_count;
  with due as (
    select id from public.executor_retired where next_try<=stamp
    order by (id=(a->>'first')::uuid) desc,next_try,id limit 3 for update skip locked
  ), claimed as (
    update public.executor_retired r set tries=tries+1,next_try=stamp+interval '5 minutes'
    from due where r.id=due.id returning r.*
  )
  select jsonb_agg(jsonb_build_object('id',r.id,'user',r.user_id,'sealed',r.sealed,
    'current',s.access_token_cipher) order by (r.id=(a->>'first')::uuid) desc,r.next_try,r.id) into batch
    from claimed r left join public.connections c on c.user_id=r.user_id and c.deleted_at is null
      and c.provider='executor' and c.status in ('connected','needs_reauth','unavailable')
    left join public.connection_secrets s on s.connection_id=c.id and s.user_id=r.user_id and s.deleted_at is null;
  return jsonb_build_object('expired',expired,'rows',coalesce(batch,'[]'));
end $$;
revoke all on function public.executor_cleanup(text,jsonb) from public,anon,authenticated;

-- Only project_admin can execute. No callback can restore a disconnected generation.
create function public.connect_executor(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 stamp bigint:=floor(extract(epoch from clock_timestamp())*1000);
 retired uuid;
 p public.oauth_pending; c public.connections; client public.oauth_clients; s public.connection_secrets;
begin
 perform from public.account_gate where user_id=u for update;
 if not public.connect_allowed(u) then
   if op is distinct from 'disconnect' or not exists(
     select from public.account_gate g join auth.users person on person.id=g.user_id
     where g.user_id=u and person.email_verified and g.approval_status in ('pending','revoked')
       and (coalesce(g.is_active,true) or g.approval_status='revoked') and g.deleted_at is null and coalesce(g.legacy_convex_id,'') not like 'agent:%'
   ) then raise insufficient_privilege; end if;
   -- Agent accounts arrive in a later migration.
   if to_regclass('public.agent_accounts') is not null then
     if exists(select from public.agent_accounts where user_id=u) then raise insufficient_privilege; end if;
   end if;
 end if;
 if op='client' then
   select * into client from public.oauth_clients where issuer=a->>'issuer' and redirect_uri=a->>'redirect'
     and deleted_at is null and token_endpoint=a->>'endpoint';
   return jsonb_build_object('client',client.client_secret_cipher);
 elsif op='start' then
   insert into public.oauth_clients(issuer,redirect_uri,client_id,client_secret_cipher,key_version,
     token_endpoint_auth_method,authorization_endpoint,token_endpoint,code_challenge_s256,created_at,updated_at)
   values(a->>'issuer',a->>'redirect',a->>'clientId',a->>'client',1,a->>'method',a->>'authorize',a->>'endpoint',true,stamp,stamp)
   on conflict(issuer,redirect_uri) where deleted_at is null do update set updated_at=stamp
   where oauth_clients.client_id=excluded.client_id and oauth_clients.token_endpoint=excluded.token_endpoint
   returning * into strict client;
   update public.oauth_pending set deleted_at=stamp,code_verifier_cipher=null where user_id=u and deleted_at is null;
   insert into public.oauth_pending(user_id,provider,state_hash,code_verifier_cipher,key_version,issuer,
     resource,redirect_uri,client_row_id,return_to,expires_at,created_at,updated_at)
   values(u,'executor',a->>'hash',a->>'pending',1,client.issuer,a->>'resource',client.redirect_uri,
     client.id,'settings',stamp+600000,stamp,stamp);
   return '{}';
 elsif op in ('consume','commit') then
   select * into strict p from public.oauth_pending where user_id=u and state_hash=a->>'hash'
     and deleted_at is null and expires_at>stamp for update;
   if op='consume' and p.used_at is null then
     update public.oauth_pending set used_at=stamp,code_verifier_cipher=null where id=p.id;
     return jsonb_build_object('pending',p.code_verifier_cipher);
   end if;
   if op<>'commit' or p.used_at is null then raise insufficient_privilege; end if;
   update public.oauth_pending set deleted_at=stamp where id=p.id;
 end if;
 if op in ('commit','refresh') then
   delete from public.executor_retired where id=(a->>'staged')::uuid and user_id=u
     and sealed=a->>'sealed' and tries=0;
   if not found then raise no_data_found; end if;
 end if;
 select * into c from public.connections where user_id=u and provider='executor' and deleted_at is null
   and status in ('connected','needs_reauth','unavailable') for update;
 select * into s from public.connection_secrets where user_id=u and connection_id=c.id and deleted_at is null;
 if op='disconnect' or op='commit' then
   -- Queue every seal we clear, including connections already winding down.
   -- Give the usable one priority in the immediate cleanup batch.
   if s.access_token_cipher is not null then retired := gen_random_uuid(); end if;
   insert into public.executor_retired(id,user_id,sealed)
     select case when id=s.id then retired else gen_random_uuid() end,u,access_token_cipher
     from public.connection_secrets where user_id=u and deleted_at is null and access_token_cipher is not null;
   update public.connection_secrets set access_token_cipher=null,refresh_token_cipher=null,deleted_at=stamp,
     updated_at=stamp where user_id=u and deleted_at is null;
   update public.connections set status='disconnected',deleted_at=stamp,updated_at=stamp
     where user_id=u and provider='executor' and deleted_at is null;
   if op='disconnect' then
     update public.oauth_pending set deleted_at=stamp,code_verifier_cipher=null where user_id=u and deleted_at is null;
     return jsonb_build_object('retired',retired);
   end if;
   insert into public.connections(id,user_id,provider,status,mcp_url,issuer,client_row_id,connected_at,created_at,updated_at)
     values((a->>'id')::uuid,u,'executor','connected',p.resource,p.issuer,p.client_row_id,stamp,stamp,stamp);
   insert into public.connection_secrets(user_id,connection_id,key_version,access_token_cipher,created_at,updated_at)
     values(u,(a->>'id')::uuid,1,a->>'sealed',stamp,stamp);
   return jsonb_build_object('retired',retired);
 elsif op='read' then
   if c.status is distinct from 'connected' and a->>'confirm' is distinct from 'true' then raise no_data_found; end if;
   return jsonb_build_object('sealed',s.access_token_cipher,'id',c.id);
 elsif op='refresh' then
   update public.connection_secrets set access_token_cipher=a->>'sealed',updated_at=stamp
     where id=s.id and connection_id=(a->>'id')::uuid and access_token_cipher=a->>'before';
   if not found then raise no_data_found; end if;
   update public.connections set status='connected',updated_at=stamp where id=c.id and status='needs_reauth';
 elsif op='reauth' then
   -- A late refusal of an older grant leaves the one saved since then connected.
   update public.connections set status='needs_reauth',updated_at=stamp where id=c.id and id=(a->>'id')::uuid
     and s.access_token_cipher=a->>'before';
 else raise invalid_parameter_value;
 end if;
 return '{}';
end $$;
revoke execute on function public.connect_executor(uuid,text,jsonb) from public,anon,authenticated;
