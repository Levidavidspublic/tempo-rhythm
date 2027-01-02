-- Separate API grant. MCP grants never confer account management authority.
create table public.tempo_account_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  subject text unique, id uuid, access_token_cipher text, pending text, state_hash text, expires timestamptz,
  imports jsonb not null default '{}', approval text, deadline timestamptz, used jsonb not null default '{}'
);
alter table public.tempo_account_grants enable row level security;
revoke all on public.tempo_account_grants from public,anon,authenticated;
create trigger retire_account_api after delete on public.tempo_account_grants
  for each row when (old.access_token_cipher is not null) execute function public.executor_removed();

create function public.connected_accounts(u uuid, op text, a jsonb) returns jsonb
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
