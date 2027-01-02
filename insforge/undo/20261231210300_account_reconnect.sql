-- Restore the pre-reconnect operations before removing their extra state.
create or replace function public.connected_accounts(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare g public.tempo_account_grants%rowtype;
begin
  perform from public.account_gate where user_id=u for update;
  if not public.connect_allowed(u) then
    -- A revoked person can still remove management access without reading the grant.
    if op='signout_status' then
      return jsonb_build_object('id',(select id from public.tempo_account_grants where user_id=u));
    end if;
    if op not in ('disconnect','prepare','approve') then raise insufficient_privilege; end if;
  end if;
  if op='client' then return '{}'; end if;
  if op='start' then
    insert into public.tempo_account_grants(user_id,pending,state_hash,expires)
      values(u,a->>'pending',a->>'hash',now()+interval '10 minutes')
      on conflict(user_id) do update set pending=excluded.pending,state_hash=excluded.state_hash,expires=excluded.expires;
    return '{}';
  end if;
  select * into g from public.tempo_account_grants where user_id=u for update;
  if op='signout_status' then return jsonb_build_object('id',g.id); end if;
  if op='read' then return jsonb_build_object('id',g.id,'sealed',g.access_token_cipher,'used',g.used,'imports',g.imports); end if;
  if op='disconnect' then
    if g.id is null or g.id is distinct from (a->>'id')::uuid then raise invalid_parameter_value; end if;
    delete from public.tempo_account_grants where user_id=u;
    return '{}';
  end if;
  if not found then raise invalid_parameter_value; end if;
  if op in ('consume','commit') then
    if g.state_hash is null or g.state_hash is distinct from a->>'hash' or g.expires<=now() then raise invalid_parameter_value; end if;
    if op='consume' and g.pending is not null then
      update public.tempo_account_grants set pending=null where user_id=u;
      return jsonb_build_object('pending',g.pending);
    elsif op='commit' and g.pending is null then
      if nullif(a->>'subject','') is null then raise invalid_parameter_value; end if;
      if g.access_token_cipher is not null then
        insert into public.executor_retired(user_id,sealed) values(u,g.access_token_cipher);
      end if;
      update public.tempo_account_grants set subject=a->>'subject',access_token_cipher=a->>'sealed',id=(a->>'id')::uuid,
        state_hash=null,approval=null,used='{}',imports='{}' where user_id=u;
      return '{}';
    end if;
    raise invalid_parameter_value;
  end if;
  if g.id is null or g.id is distinct from (a->>'id')::uuid then raise invalid_parameter_value; end if;
  if op='refresh' and g.access_token_cipher=a->>'before' then
    update public.tempo_account_grants set access_token_cipher=a->>'sealed' where user_id=u;
  elsif op='reauth' and g.access_token_cipher=a->>'before' then
    delete from public.tempo_account_grants where user_id=u;
  elsif op='prepare' then
    update public.tempo_account_grants set approval=a->>'digest',deadline=now()+interval '2 minutes' where user_id=u;
  elsif op='approve' and g.approval=a->>'digest' and g.deadline>now() then
    update public.tempo_account_grants set approval=null where user_id=u;
  elsif op='import' and not (g.imports ? (a->>'url')) then
    update public.tempo_account_grants set imports=jsonb_set(imports,array[a->>'url'],a->'entry') where user_id=u;
  elsif op='forget' then
    update public.tempo_account_grants set imports=imports-(a->>'url') where user_id=u;
  elsif op='used' then
    update public.tempo_account_grants set used=jsonb_set(used,array[a->>'account'],to_jsonb(now())) where user_id=u;
  else raise invalid_parameter_value;
  end if;
  return '{}';
end $$;
revoke execute on function public.connected_accounts(uuid,text,jsonb) from public,anon,authenticated;

create or replace function public.executor_cleanup(op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare stamp timestamptz := clock_timestamp(); batch jsonb;
begin
  if op='finish' then
    delete from public.executor_retired where id in (select value::uuid from jsonb_array_elements_text(a->'ids'));
    return '{}';
  end if;
  if op is distinct from 'claim' then raise invalid_parameter_value; end if;
  -- Account deletion still has a 24-hour limit. For an existing person a token stays queued until its end is confirmed:
  -- the next undo steps refuse to remove the last worker as long as something waits.
  delete from public.executor_retired r where created_at <= stamp-interval '24 hours'
    and not exists(select from auth.users person where person.id=r.user_id);
  with due as (
    select id from public.executor_retired where next_try<=stamp
    order by (id=(a->>'first')::uuid) desc,next_try,id limit 3 for update skip locked
  ), claimed as (
    update public.executor_retired r set tries=tries+1,next_try=stamp+interval '5 minutes'
    from due where r.id=due.id returning r.*
  )
  select jsonb_agg(jsonb_build_object('id',r.id,'user',r.user_id,'sealed',r.sealed,
    'current',s.access_token_cipher)) into batch
    from claimed r left join public.connections c on c.user_id=r.user_id and c.deleted_at is null
      and c.provider='executor' and c.status in ('connected','needs_reauth','unavailable')
    left join public.connection_secrets s on s.connection_id=c.id and s.user_id=r.user_id and s.deleted_at is null;
  return jsonb_build_object('rows',coalesce(batch,'[]'));
end $$;
revoke all on function public.executor_cleanup(text,jsonb) from public,anon,authenticated;

-- Seals stay in executor_retired for the original worker. The empty name tells note-tasks.sql, when it is applied
-- again, that it follows a rollback and has to give waiting work back to the retry worker.
drop table public.account_retries;
create table if not exists public.account_retries_undo (retired uuid primary key);
alter table public.account_retries_undo enable row level security;
revoke all on public.account_retries_undo from public,anon,authenticated;
alter table public.tempo_account_grants drop column previous_subject;
