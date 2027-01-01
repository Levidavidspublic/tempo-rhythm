drop function public.flow_apply_week(uuid,jsonb,jsonb,jsonb);
drop function public.pending_coach_card(uuid,text,jsonb);

-- Keep the identity of the inserted assistant message through both save paths.
do $$
declare
  edit record;
  body text;
begin
  for edit in
    select * from (values
      ('public.chat_thread_history(uuid,text,jsonb)'::regprocedure,
       $old$now_ms+1,now_ms+1) returning id into answer_id;$old$,
       $new$now_ms+1,now_ms+1);$new$),
      ('public.chat_thread_history(uuid,text,jsonb)'::regprocedure,
       $old$return jsonb_build_object('id',cid,'message_id',answer_id);$old$,
       $new$return jsonb_build_object('id',cid);$new$),
      ('public.chat_thread_history(uuid,text,jsonb)'::regprocedure,
       $old$ cid uuid;
 answer_id uuid;$old$,
       $new$ cid uuid;$new$),
      ('public.chat_thread(uuid,text,jsonb)'::regprocedure,
       $old$'question',question.id,'answer',answer.content,'message_id',answer.id$old$,
       $new$'question',question.id,'answer',answer.content$new$),
      ('public.chat_extras(uuid,text,jsonb)'::regprocedure,
       $old$and id=(a->>'message_id')::uuid;$old$,
       $new$order by created_at desc,id desc limit 1;$new$)
    ) as edits(fn, original, replacement)
  loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %', edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
