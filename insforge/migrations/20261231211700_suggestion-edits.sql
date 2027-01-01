-- Undo: insforge/undo/suggestion_edits.sql
-- The proposal is already locked on accept. Only a retry can reuse the saved answer.
-- Each newly saved row starts with equal timestamps. Lock it before comparing them.
do $$
declare
  edit record;
  body text;
begin
  for edit in
    select 'public.flow_proposal(uuid,text,jsonb)'::regprocedure as fn,
      $old$if p.status = 'accepted' then
      return jsonb_build_object('proposal',public.flow_proposal_json(p),'savedId',p.saved_id);$old$ as original,
      $new$if p.status = 'accepted' then
      if coalesce(jsonb_typeof(a->'payload'),'null') <> 'null' and a->'payload' is distinct from p.payload
        then raise serialization_failure; end if;
      return jsonb_build_object('proposal',public.flow_proposal_json(p),'savedId',p.saved_id);$new$ as replacement
    union all
    select format('public.flow_proposal_%s(uuid,text,uuid,jsonb)',kind)::regprocedure,
      format($old$if op = 'undo' then
    update public.%I set deleted_at=stamp,updated_at=greatest(updated_at+1,stamp)$old$,tbl),
      format($new$if op = 'undo' then
    if (select updated_at is distinct from created_at from public.%1$I
          where user_id=u and id=k and deleted_at is null for update)
      then raise serialization_failure; end if;
    update public.%1$I set deleted_at=stamp,updated_at=greatest(updated_at+1,stamp)$new$,tbl)
    from (values ('task','tasks'),('event','calendar_events'),('block','time_blocks')) kinds(kind,tbl)
  loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %', edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
