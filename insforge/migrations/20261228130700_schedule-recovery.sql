-- Preserve the existing function owners, privileges and unrelated operations.
-- Undo: insforge/undo/schedule_recovery.sql
do $$
declare
  edit record;
  body text;
begin
  for edit in select * from (values
    ('public.flow_today(uuid,text,jsonb)'::regprocedure,
      $old$lo := extract(epoch from (d::timestamp at time zone zone))*1000;
    hi := extract(epoch from ((last_day+1)::timestamp at time zone zone))*1000;$old$,
      $new$lo := public.task_due_at(null,d,zone);
    hi := public.task_due_at(null,last_day+1,zone);$new$),
    ('public.flow_today(uuid,text,jsonb)'::regprocedure,
      $old$or (card#>>'{payload,endsAtMs}')::bigint>hi then$old$,
      $new$or (card#>>'{payload,endsAtMs}')::bigint>hi
        or exists (select from jsonb_array_elements(events||blocks) x
          where x->>'status' is distinct from 'skipped'
            and (x->>'startsAtMs')::bigint < (card#>>'{payload,endsAtMs}')::bigint+300000
            and coalesce((x->>'endsAtMs')::bigint,(x->>'startsAtMs')::bigint+1800000)
              +coalesce((x->>'bufferMinutes')::integer,0)*60000 > (card#>>'{payload,startsAtMs}')::bigint)
        then$new$),
    ('public.flow_today(uuid,text,jsonb)'::regprocedure,
      $old$cursor_minute := minute+((duration+4)/5)*5+5;$old$,
      $new$-- Check subsequent choices against the actual end across clock jumps.
            blocks := blocks || jsonb_build_object('startsAtMs',s,'endsAtMs',e,'bufferMinutes',5);
            cursor_minute := minute+((duration+4)/5)*5+5;$new$)
  ) edits(fn,original,replacement) loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %',edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
