-- Change only the locked candidate set. Older clients omit visibleIds.
do $$
declare
  body text := pg_get_functiondef('public.flow_today(uuid,text,jsonb)'::regprocedure);
  original text := $old$and do_on<d
          and status in ('todo','in_progress') for update$old$;
  replacement text := $new$and do_on<d
          and (not (a ? 'visibleIds') or id in (
            select value::uuid from jsonb_array_elements_text(a->'visibleIds')
          ))
          and status in ('todo','in_progress') for update$new$;
begin
  if length(body)-length(replace(body,original,'')) <> length(original) then
    raise exception 'Unexpected Start fresh definition';
  end if;
  execute replace(body,original,replacement);
end $$;
