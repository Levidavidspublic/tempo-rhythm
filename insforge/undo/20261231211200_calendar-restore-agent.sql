drop trigger calendar_guard_update on public.calendar_events;
drop trigger calendar_guard on public.calendar_events;
create trigger calendar_guard after insert or update of starts_at_ms,ends_at_ms,start_date,end_date,deleted_at
  on public.calendar_events for each row execute function public.calendar_guard();

do $$
declare
  body text := pg_get_functiondef('public.connect_mcp(text,text,jsonb)'::regprocedure);
  edit record;
begin
  for edit in select * from (values
    ($old$   if op='calendar_create' then
     e.id := gen_random_uuid();
     if a ? 'keepBoth' then
       perform public.calendar_check(u,'event:'||e.id,(a->>'startsAtMs')::bigint,
         (a->>'startsAtMs')::bigint+1800000,a->'keepBoth');
     end if;
     insert into public.calendar_events(id,user_id,title,starts_at_ms,created_at,updated_at)
       values(e.id,u,a->>'title',(a->>'startsAtMs')::bigint,stamp,stamp) returning * into e;
   else
     if a ? 'keepBoth' and a ? 'startsAtMs' then
       select * into strict e from public.calendar_events where user_id=u and id=(a->>'eventId')::uuid
         and starts_at_ms is not null and deleted_at is null for update;
       if e.starts_at_ms<>(a->>'startsAtMs')::bigint then
         perform public.calendar_check(u,'event:'||e.id,(a->>'startsAtMs')::bigint,
           (a->>'startsAtMs')::bigint+coalesce(e.ends_at_ms-e.starts_at_ms,1800000),a->'keepBoth');
       end if;
     end if;
$old$,
     $new$   if op='calendar_create' then
     insert into public.calendar_events(user_id,title,starts_at_ms,created_at,updated_at)
       values(u,a->>'title',(a->>'startsAtMs')::bigint,stamp,stamp) returning * into e;
   else
$new$),
    ($old$ exception when sqlstate 'PT409' then return sqlerrm::jsonb;
 when no_data_found or data_exception or integrity_constraint_violation$old$,
     $new$ exception when no_data_found or data_exception or integrity_constraint_violation$new$)
  ) edits(original,replacement) loop
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of connect_mcp';
    end if;
    body := replace(body,edit.original,edit.replacement);
  end loop;
  execute body;
end $$;
