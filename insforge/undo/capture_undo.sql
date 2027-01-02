-- Undo for 20261223120100_capture-undo.sql: the function of 20261223120000_capture-tasks.sql again.
-- Run it before insforge/undo/capture_tasks.sql. No data changes.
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
          order by updated_at desc limit 50) x));
  elsif op = 'break_down' then
    select * into t from public.tasks where user_id=u and id=(a->>'taskId')::uuid and deleted_at is null;
    if not found then return jsonb_build_object('error','missing'); end if;
    return jsonb_build_object('title',t.title,'description',t.description,
      'checklist',case when jsonb_typeof(t.checklist)='array' then t.checklist else '[]' end);
  end if;
  return jsonb_build_object('error','validation');
exception
  when invalid_text_representation then return jsonb_build_object('error','validation');
end $$;
