-- Send one item to a connected crew agent. The result waits as a proposal.
-- Undo: insforge/undo/sendtask.sql

create table public.part_sendtask (
  user_id uuid not null references auth.users(id) on delete cascade,
  tap uuid not null,
  kind text not null check (kind in ('task','page','goal')),
  item uuid not null,
  crew uuid,
  starting boolean not null default true,
  primary key (user_id, tap)
);
alter table public.part_sendtask enable row level security;
revoke all on public.part_sendtask from public, anon, authenticated;

create function public.part_sendtask(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare
  k text := a->>'kind';
  item uuid := (a->>'id')::uuid;
  tap_id uuid := (a->>'tap')::uuid;
  title text;
  words text;
  description text;
  seen text;
  row public.part_sendtask;
begin
  if u is null then raise insufficient_privilege; end if;
  perform 1 from public.account_gate g join auth.users person on person.id = g.user_id
    where g.user_id = u and g.approval_status = 'approved' and g.is_active is not false
    and g.deleted_at is null and person.email_verified and coalesce(g.legacy_convex_id, '') not like 'agent:%';
  if not found then return '{"error":"approval"}'; end if;

  if op = 'read' then
    if k = 'task' then
      select t.title, coalesce(t.description, ''), t.updated_at::text
        into title, words, seen from public.tasks t
        where t.user_id = u and t.id = item and t.deleted_at is null;
    elsif k = 'page' then
      select n.title, n.body, n.updated_at::text
        into title, words, seen from public.notes n
        where n.user_id = u and n.id = item and n.deleted_at is null;
    elsif k = 'goal' then
      select g.title, coalesce(g.description, ''), coalesce(g.description, ''), g.updated_at::text
        into title, words, description, seen from public.goals g
        where g.user_id = u and g.id = item and g.deleted_at is null;
    else
      return '{"error":"validation"}';
    end if;
    if title is null then return '{"gone":true}'; end if;
    return jsonb_build_object('title', title, 'words', words, 'description', coalesce(description, words), 'seen', seen);
  end if;

  if op = 'held' then
    select * into row from public.part_sendtask s where s.user_id = u and s.tap = tap_id;
    if not found then return '{}'; end if;
    return jsonb_build_object('crew', row.crew, 'kind', row.kind, 'id', row.item);
  end if;

  if op = 'claim' then
    if k not in ('task', 'page', 'goal') or item is null or tap_id is null then return '{"error":"validation"}'; end if;
    insert into public.part_sendtask(user_id, tap, kind, item, starting) values (u, tap_id, k, item, false)
      on conflict do nothing
      returning * into row;
    if found then return jsonb_build_object('mine', true); end if;
    select * into row from public.part_sendtask s where s.user_id = u and s.tap = tap_id for update;
    if not found then return '{"error":"unavailable"}'; end if;
    if row.kind is distinct from k or row.item is distinct from item then return '{"error":"conflict"}'; end if;
    if row.crew is not null then return jsonb_build_object('crew', row.crew, 'mine', false); end if;
    return jsonb_build_object('mine', false);
  end if;

  if op = 'bind' then
    update public.part_sendtask set crew = (a->>'crew')::uuid, starting = false
      where public.part_sendtask.user_id = u and public.part_sendtask.tap = tap_id and public.part_sendtask.crew is null;
    if not found then return '{"error":"conflict"}'; end if;
    return '{}';
  end if;

  if op = 'drop' then
    delete from public.part_sendtask s where s.user_id = u and s.tap = tap_id and s.crew is null;
    return '{}';
  end if;

  return '{"error":"validation"}';
exception
  when invalid_text_representation then return '{"error":"validation"}';
end $$;
revoke all on function public.part_sendtask(uuid, text, jsonb) from public, anon, authenticated;

-- After a full undo the check can have another name, because the set-aside table still holds the first one.
do $$
declare rule name;
begin
  select conname into strict rule from pg_constraint where conrelid = 'public.flow_proposals'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%kind%' and pg_get_constraintdef(oid) like '%memory%';
  execute format('alter table public.flow_proposals drop constraint %I', rule);
end $$;
alter table public.flow_proposals add constraint flow_proposals_kind_check
  check (kind in ('task', 'event', 'block', 'page', 'memory', 'goal'));

create function public.flow_proposal_goal(u uuid, op text, k uuid, p jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  goal uuid := public.flow_proposal_text(p, 'goalId', 36)::uuid;
  g public.goals%rowtype;
begin
  if p - array['goalId', 'beforeTitle', 'beforeDescription', 'title', 'description', 'seen'] <> '{}'
    or public.flow_proposal_text(p, 'goalId', 36, true) is null
    or public.flow_proposal_text(p, 'beforeTitle', 500, true) is null
    or public.flow_proposal_text(p, 'beforeDescription', 20000) is null
    or public.flow_proposal_text(p, 'title', 500, true) is null
    or public.flow_proposal_text(p, 'description', 20000) is null
    or public.flow_proposal_text(p, 'seen', 20, true) is null
    then raise invalid_parameter_value; end if;
  if op = 'check' then return k; end if;
  select * into g from public.goals where user_id = u and id = goal and deleted_at is null for update;
  if not found then raise no_data_found; end if;
  if op = 'undo' then
    if g.title is distinct from btrim(p->>'title') or coalesce(g.description, '') is distinct from p->>'description'
      then raise serialization_failure; end if;
    update public.goals set title = p->>'beforeTitle', description = nullif(p->>'beforeDescription', ''),
      updated_at = greatest(updated_at + 1, stamp) where user_id = u and id = goal;
    return goal;
  end if;
  if g.updated_at::text is distinct from p->>'seen'
    or g.title is distinct from p->>'beforeTitle'
    or coalesce(g.description, '') is distinct from p->>'beforeDescription'
    then raise serialization_failure; end if;
  update public.goals set title = btrim(p->>'title'), description = p->>'description',
    updated_at = greatest(updated_at + 1, stamp) where user_id = u and id = goal;
  return goal;
end $$;
revoke all on function public.flow_proposal_goal(uuid, text, uuid, jsonb) from public, anon, authenticated;

do $$
declare src text;
begin
  src := pg_get_functiondef('public.flow_proposal_kind(text,uuid,text,uuid,jsonb)'::regprocedure);
  if position('when ''memory'' then return public.flow_proposal_memory' in src) = 0 then
    raise exception 'proposal kind dispatch moved';
  end if;
  src := replace(src,
    'when ''memory'' then return public.flow_proposal_memory(u,op,k,p);',
    'when ''memory'' then return public.flow_proposal_memory(u,op,k,p); when ''goal'' then return public.flow_proposal_goal(u,op,k,p);');
  execute src;

  src := pg_get_functiondef('public.flow_proposal_task(uuid,text,uuid,jsonb)'::regprocedure);
  if position('''doOn'',''dueOn'',''taskId''] <> ''{}''' in src) = 0 then
    raise exception 'task proposal keys moved';
  end if;
  src := replace(src, '''doOn'',''dueOn'',''taskId''] <> ''{}''', '''doOn'',''dueOn'',''taskId'',''seen''] <> ''{}''');
  if position('array[''taskId'',''title'',''checklist''] <> ''{}''' in src) = 0 then
    raise exception 'task proposal keys moved';
  end if;
  src := replace(src, 'array[''taskId'',''title'',''checklist''] <> ''{}''', 'array[''taskId'',''title'',''checklist'',''seen''] <> ''{}''');
  src := replace(src,
    'if btrim(t.title) <> btrim(p->>''title'') then raise serialization_failure; end if;',
    'if btrim(t.title) <> btrim(p->>''title'') or (p ? ''seen'' and t.updated_at::text is distinct from p->>''seen'') then raise serialization_failure; end if;');
  execute src;

  -- Stop all stands around flow_proposal, so the decision itself is in the function below it.
  src := pg_get_functiondef('public.proposal_before_stop_all(uuid,text,jsonb)'::regprocedure);
  if position('a #> ''{payload,before}'' is distinct from p.payload->''before''' in src) = 0 then
    raise exception 'proposal accept guard moved';
  end if;
  src := replace(src,
    'or a #> ''{payload,before}'' is distinct from p.payload->''before''',
    'or a #> ''{payload,before}'' is distinct from p.payload->''before'' or a #> ''{payload,goalId}'' is distinct from p.payload->''goalId'' or a #> ''{payload,beforeTitle}'' is distinct from p.payload->''beforeTitle'' or a #> ''{payload,beforeDescription}'' is distinct from p.payload->''beforeDescription'' or a #> ''{payload,taskId}'' is distinct from p.payload->''taskId'' or a #> ''{payload,seen}'' is distinct from p.payload->''seen''');
  execute src;
end $$;
