-- Preserve per-person MCP settings across expired grants, never across identities.
-- The old subject is only a comparison value. It grants no access or active binding.
alter table public.tempo_account_grants add column previous_subject text;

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
  -- A failed grant save checks for an explicit null before retiring unused credentials.
  if op='read' and g.id is null then return '{"sealed":null}'; end if;
  if op='read' then return jsonb_build_object('id',g.id,'sealed',g.access_token_cipher,'used',g.used,'imports',g.imports); end if;
  if op='disconnect' then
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
        state_hash=null,expires=null,approval=null,deadline=null,previous_subject=null,
        used=case when coalesce(g.subject,g.previous_subject)=a->>'subject' then g.used else '{}'::jsonb end,
        imports=case when coalesce(g.subject,g.previous_subject)=a->>'subject' then g.imports else '{}'::jsonb end
        where user_id=u;
      return '{}';
    end if;
    raise invalid_parameter_value;
  end if;
  if g.id is null or g.id is distinct from (a->>'id')::uuid then raise invalid_parameter_value; end if;
  if op='refresh' and g.access_token_cipher=a->>'before' then
    update public.tempo_account_grants set access_token_cipher=a->>'sealed' where user_id=u;
  elsif op='reauth' and g.access_token_cipher=a->>'before' then
    -- Leave a concurrent OAuth start intact. A stale refusal cannot retire a renewed grant.
    insert into public.executor_retired(user_id,sealed) values(u,g.access_token_cipher);
    update public.tempo_account_grants set previous_subject=g.subject,subject=null,
      id=null,access_token_cipher=null,approval=null,deadline=null where user_id=u;
  elsif op='prepare' then
    update public.tempo_account_grants set approval=a->>'digest',deadline=now()+interval '2 minutes' where user_id=u;
  elsif op='approve' and g.approval=a->>'digest' and g.deadline>now() then
    update public.tempo_account_grants set approval=null where user_id=u;
  elsif op='import' and not (g.imports ? (a->>'url')) then
    update public.tempo_account_grants set imports=jsonb_set(imports,array[a->>'url'],a->'entry') where user_id=u;
  elsif op='forget' and g.imports ? (a->>'url') then
    update public.tempo_account_grants set imports=imports-(a->>'url'),
      used=used-(g.imports->(a->>'url')->>'app') where user_id=u;
  elsif op='used' then
    update public.tempo_account_grants set used=jsonb_set(used,array[a->>'account'],to_jsonb(now())) where user_id=u;
  else raise invalid_parameter_value;
  end if;
  return '{}';
end $$;
revoke execute on function public.connected_accounts(uuid,text,jsonb) from public,anon,authenticated;
