-- Undo: insforge/undo/week_apply.sql. Both functions leave existing rows intact.
create function public.pending_coach_card(u uuid, op text, a jsonb) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('proposal', (
    select public.flow_proposal_json(p) from public.flow_proposals p
    where p.user_id=u and p.id=(a->>'id')::uuid and p.status='pending' and p.from_area='coach'
  ))
$$;
revoke execute on function public.pending_coach_card(uuid,text,jsonb) from public, anon, authenticated;

-- One transaction, including the final calendar check. A lost reply can be retried by ID.
create function public.flow_apply_week(p_owner uuid, p_rows jsonb, p_range jsonb, p_before jsonb)
returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  item jsonb;
  after_range jsonb;
  prior_blocks jsonb;
begin
  if auth.uid() is null or auth.uid() is distinct from p_owner or not public.flow_ready()
    then raise insufficient_privilege; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 21
    then raise invalid_parameter_value; end if;
  if public.flow_today(p_owner,'range',p_range) is distinct from p_before then raise serialization_failure; end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    perform public.flow_write_time_block('create',(item->>'id')::uuid,null,(item->>'date')::date,
      item->>'title',(item->>'startMinute')::integer,(item->>'durationMinutes')::integer,
      (item->>'startsAtMs')::bigint,(item->>'endsAtMs')::bigint,'focus');
  end loop;
  after_range := public.flow_today(p_owner,'range',p_range);
  select coalesce(jsonb_agg(b order by n),'[]') into prior_blocks
    from jsonb_array_elements(after_range->'blocks') with ordinality as entries(b,n)
    where not exists (select 1 from jsonb_array_elements(p_rows) r where r->>'id'=b->>'id');
  if after_range->'events' is distinct from p_before->'events' or prior_blocks is distinct from p_before->'blocks'
    or jsonb_array_length(after_range->'blocks') <> jsonb_array_length(prior_blocks) + jsonb_array_length(p_rows)
    then raise serialization_failure; end if;
  return true;
end $$;
revoke execute on function public.flow_apply_week(uuid,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.flow_apply_week(uuid,jsonb,jsonb,jsonb) to authenticated;

-- Keep the identity of the inserted assistant message through both save paths.
do $$
declare
  edit record;
  body text;
begin
  for edit in
    select * from (values
      ('public.chat_thread_history(uuid,text,jsonb)'::regprocedure,
       $old$ cid uuid;$old$,
       $new$ cid uuid;
 answer_id uuid;$new$),
      ('public.chat_thread_history(uuid,text,jsonb)'::regprocedure,
       $old$now_ms+1,now_ms+1);$old$,
       $new$now_ms+1,now_ms+1) returning id into answer_id;$new$),
      ('public.chat_thread_history(uuid,text,jsonb)'::regprocedure,
       $old$return jsonb_build_object('id',cid);$old$,
       $new$return jsonb_build_object('id',cid,'message_id',answer_id);$new$),
      ('public.chat_thread(uuid,text,jsonb)'::regprocedure,
       $old$'question',question.id,'answer',answer.content$old$,
       $new$'question',question.id,'answer',answer.content,'message_id',answer.id$new$),
      ('public.chat_extras(uuid,text,jsonb)'::regprocedure,
       $old$order by created_at desc,id desc limit 1;$old$,
       $new$and id=(a->>'message_id')::uuid;$new$)
    ) as edits(fn, original, replacement)
  loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %', edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
