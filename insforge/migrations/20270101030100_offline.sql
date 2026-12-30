-- Only the approved server session supplies u. No draft text in receipts.
create table public.offline_receipts (
  user_id uuid references auth.users(id) on delete cascade,
  token uuid,
  undo_digest bytea,
  primary key(user_id,token)
);
alter table public.offline_receipts enable row level security;
revoke all on public.offline_receipts from public,anon,authenticated;

create function public.flow_offline(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  item uuid := (a->>'id')::uuid;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  t public.tasks;
  words text := a->>'words';
  state text := a->>'status';
  token_id uuid := (a->>'token')::uuid;
begin
  if u is null then raise insufficient_privilege; end if;
  if op='read' then
    return jsonb_build_object('owner',u,'rows',coalesce((
      select jsonb_agg(r order by changed desc) from (
        select id, title words, 'task' kind, status, do_on as "day", updated_at changed
          from public.tasks where user_id=u and deleted_at is null and status <> 'cancelled'
          and repeat_cfg_id is null
        union all
        select id,body,page_type,null,date,updated_at from public.notes
          where user_id=u and deleted_at is null and page_type in ('journal','brain-dump')
        union all
        select id,duration_ms::text,'focus',null,null,started_at_ms from public.focus_blocks
          where user_id=u and deleted_at is null
      ) r
    ),'[]'));
  end if;
  if op is null or op not in ('save','restore','copy') or (a->>'owner')::uuid is distinct from u
    or token_id is null or item is null or coalesce(length(trim(words)),0) not between 1 and 20000
    then return '{"error":"validation"}'; end if;

  -- Concurrent retries wait here. Exceptions roll back the receipt and the write together.
  insert into public.offline_receipts(user_id,token) values(u,token_id) on conflict do nothing;
  if not found then return '{"saved":true}'; end if;
  -- Only the server selects these operations. Bind undo to the exact
  -- transition on this owner's task. A copy must match a live locked row.
  if op='restore' and (a->>'kind' is distinct from 'task' or not (a ? 'before')
      or not exists(select from public.offline_receipts
        where user_id=u and token=(a->>'undoOf')::uuid and undo_digest=sha256(convert_to(
          jsonb_build_array(item,words,state,a#>>'{before,words}',a#>>'{before,status}')::text,'UTF8'))))
    or op='copy' and (a->>'kind' is distinct from 'task' or a ? 'before'
      or not exists(select from public.tasks where user_id=u and id=(a->>'copyFrom')::uuid
        and title=words and status=state and deleted_at is null and repeat_cfg_id is null
        and status <> 'cancelled' for update)) then
    delete from public.offline_receipts where user_id=u and token=token_id;
    return '{"error":"validation"}';
  end if;
  case a->>'kind'
    when 'task' then
      if length(words)>500 or coalesce(state,'') not in ('todo','in_progress','done') then
        raise invalid_parameter_value;
      end if;
      if a ? 'before' then
        select * into t from public.tasks where user_id=u and id=item and deleted_at is null
          and repeat_cfg_id is null and status <> 'cancelled' for update;
        if not found or (t.title,t.status) is distinct from
            (a#>>'{before,words}',a#>>'{before,status}') then
          delete from public.offline_receipts where user_id=u and token=token_id;
          return jsonb_build_object('conflict',case when t.id is not null then
            jsonb_build_object('words',t.title,'status',t.status) end);
        end if;
        if t.title <> words then
          update public.offline_receipts set undo_digest=sha256(convert_to(
            jsonb_build_array(item,t.title,t.status,words,state)::text,'UTF8'))
            where user_id=u and token=token_id;
        end if;
        -- The two-edits remember_words trigger records the displaced title.
        update public.tasks set title=words,status=state,updated_at=greatest(stamp,t.updated_at+1),
          completed_at=case when state='done' then coalesce(t.completed_at,stamp) end
          where user_id=u and id=item;
      else
        insert into public.tasks(id,user_id,title,status,priority,do_on,completed_at,created_at,updated_at)
          values(item,u,words,state,'medium',(a->>'day')::date,case when state='done' then stamp end,stamp,stamp);
      end if;
    when 'journal','brain-dump' then
      insert into public.notes(id,user_id,title,body,date,page_type,created_at,updated_at)
        values(item,u,case when a->>'kind'='brain-dump' then 'Offline capture' else a->>'day' end,
          words,(a->>'day')::date,a->>'kind',stamp,stamp);
    when 'focus' then
      insert into public.focus_blocks(id,user_id,started_at_ms,duration_ms,created_at,updated_at)
        values(item,u,(a->>'changed')::bigint,words::bigint,stamp,stamp);
    else raise invalid_parameter_value;
  end case;
  return '{"saved":true}';
end $$;
revoke execute on function public.flow_offline(uuid,text,jsonb) from public,anon,authenticated;
