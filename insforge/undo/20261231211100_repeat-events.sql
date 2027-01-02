-- A series commits in one transaction. Each occurrence has a separate
-- identity so a decision on Tuesday does not cover Wednesday.
do $$
declare
  body text := pg_get_functiondef('public.flow_today(uuid,text,jsonb)'::regprocedure);
  edit record;
begin
  for edit in select * from (values
    ($old$  if op='repeat_events' then
    if jsonb_typeof(a->'events') is distinct from 'array' or jsonb_array_length(a->'events') not between 2 and 31
      or public.flow_proposal_text(a,'title',500,true) is null then raise invalid_parameter_value; end if;
    for card in select value from jsonb_array_elements(a->'events') loop
      key_id := (card->>'id')::uuid;
      s := public.flow_proposal_int(card,'startsAtMs');
      e := public.flow_proposal_int(card,'endsAtMs');
      if num_nulls(key_id,s)>0 or e<=s then raise invalid_parameter_value; end if;
      insert into public.calendar_events(id,user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
        values(key_id,u,a->>'title',s,e,stamp,stamp) on conflict(id) do nothing;
      if not found then raise serialization_failure; end if;
    end loop;
    return jsonb_build_object('events',a->'events');
  end if;
  if op='work_hours' then$old$,
     $new$  if op='work_hours' then$new$)
  ) edits(original,replacement) loop
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of flow_today';
    end if;
    body := replace(body,edit.original,edit.replacement);
  end loop;
  execute body;
end $$;
