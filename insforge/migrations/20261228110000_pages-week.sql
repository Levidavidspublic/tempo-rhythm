-- Only the server supplies parsed blocks. Keep the date identifying the week
-- separate from the day assigned to new tasks by the ordinary page writer.
create function public.flow_pages(u uuid, op text, a jsonb, previous_body text, week_start date)
returns jsonb language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  n public.notes;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  result jsonb;
begin
  if u is null or op is distinct from 'create_week' or previous_body is distinct from ''
      or extract(isodow from week_start) is distinct from 1 then
    raise invalid_parameter_value;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 127));
  insert into public.notes(user_id,title,body,page_type,period_type,date,created_at,updated_at)
    values(u,a->>'title','','weekly','weekly',week_start,stamp,stamp)
    on conflict do nothing returning * into n;
  if not found then
    select * into n from public.notes where user_id=u and page_type='weekly'
      and date=week_start and deleted_at is null;
    if not found then return '{"error":"conflict"}'; end if;
    if n.body=a->>'body' and n.title=a->>'title' then
      return jsonb_build_object('saved',true,'noteId',n.id);
    end if;
    -- The handler can combine independent inserts and reparse offsets.
    return jsonb_build_object('noteId',n.id,'current',n.body,'title',n.title);
  end if;
  result := public.flow_pages(u,'save_tasks',a || jsonb_build_object('noteId',n.id),previous_body);
  if result->>'saved' is distinct from 'true' then raise exception 'weekly save failed'; end if;
  return result;
end $$;
revoke execute on function public.flow_pages(uuid,text,jsonb,text,date) from public, anon, authenticated;

-- A template run uses its attempt ID as the page ID. The original four
-- argument function still handles older clients without an attempt ID.
create function public.flow_pages(u uuid, op text, a jsonb, previous_body text, attempt_id uuid)
returns jsonb language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  result jsonb;
begin
  if u is null or op is distinct from 'from_template' or previous_body is distinct from ''
      or attempt_id is null then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 127));
  insert into public.notes(id,user_id,title,body,page_type,created_at,updated_at)
    values(attempt_id,u,a->>'title','','plain',stamp,stamp)
    on conflict (id) do nothing;
  if not found then
    if not exists (select from public.notes where id=attempt_id and user_id=u and deleted_at is null)
      then return '{"error":"missing"}'; end if;
    return jsonb_build_object('saved',true,'noteId',attempt_id);
  end if;
  result := public.flow_pages(u,'save_tasks',a || jsonb_build_object('noteId',attempt_id),previous_body);
  if result->>'saved' is distinct from 'true' then raise exception 'template save failed'; end if;
  return result;
end $$;
revoke execute on function public.flow_pages(uuid,text,jsonb,text,uuid) from public, anon, authenticated;
