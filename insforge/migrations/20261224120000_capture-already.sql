-- Empty their head a second time: split also reads this owner's open tasks, so the server can say
-- "You already have this" without asking the model. Additive only.
-- Undo: insforge/undo/capture_already.sql
-- The function of 20261223120100_capture-undo.sql with open tasks on the split read.
create or replace function public.flow_capture(u uuid, op text, a jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  t public.tasks%rowtype;
begin
  if u is null then raise insufficient_privilege; end if;
  if op = 'split' then
    return jsonb_build_object(
      'timeZone',(select time_zone from public.user_preferences where user_id=u and deleted_at is null),
      'projects',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'title',x.title) order by x.updated_at desc),'[]')
        from (select id,title,updated_at from public.notes where user_id=u and page_type='project' and deleted_at is null
          order by updated_at desc limit 50) x),
      'openTasks',(select coalesce(jsonb_agg(jsonb_build_object(
          'id',x.id,'title',x.title,'status',x.status,'doOn',x.do_on,'dueAt',x.due_at) order by x.updated_at desc),'[]')
        from (select id,title,status,do_on,due_at,updated_at from public.tasks
          where user_id=u and deleted_at is null and status in ('todo','in_progress')
          order by updated_at desc limit 200) x));
  elsif op = 'break_down' then
    select * into t from public.tasks where user_id=u and id=(a->>'taskId')::uuid and deleted_at is null;
    if not found then return jsonb_build_object('error','missing'); end if;
    return jsonb_build_object('title',t.title,'description',t.description,
      'checklist',case when jsonb_typeof(t.checklist)='array' then t.checklist else '[]' end);
  elsif op = 'undoable' then
    if jsonb_typeof(a) is distinct from 'object' or coalesce(jsonb_typeof(a->'id'),'null') not in ('null','string')
      then return jsonb_build_object('error','validation'); end if;
    -- No row limit here: a card can be undone until its time is over, however many newer cards there are.
    -- As in flow_proposal's list, an id left out means no filter, and null means only cards without an id.
    return jsonb_build_object('proposals',(
      select coalesce(jsonb_agg(public.flow_proposal_json(f) order by f.created_at,f.id),'[]')
        from public.flow_proposals f where f.user_id=u and f.from_area='capture' and f.status='accepted'
          and f.undo_until > floor(extract(epoch from clock_timestamp())*1000)
          and (not a ? 'id' or f.from_id is not distinct from a->>'id')));
  end if;
  return jsonb_build_object('error','validation');
exception
  when invalid_text_representation then return jsonb_build_object('error','validation');
end $$;
