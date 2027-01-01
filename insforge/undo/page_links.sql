-- Preserve the existing function owners, privileges and unrelated operations.
do $$
declare
  edit record;
  body text;
begin
  for edit in select * from (values
    ('public.pages_index_links()'::regprocedure,
      $old$delete from public.note_links where from_note=new.id;
  if tg_op='INSERT' then
    -- A page imported earlier may point to this ID before it exists.
    insert into public.note_links
      select n.id,new.id,l.heading from public.notes n
      cross join lateral public.pages_targets(new.user_id,n.body) l
      where n.user_id=new.user_id and n.deleted_at is null and n.id<>new.id
        and n.body ilike '%'||new.id::text||'%' and l.target=new.id
      on conflict do nothing;
  end if;$old$,
      $new$delete from public.note_links where from_note=new.id;$new$),
    ('public.flow_proposal_page(uuid,text,uuid,jsonb)'::regprocedure,
      $old$if n.body is distinct from p->>'body' or n.title is distinct from btrim(p->>'title') then$old$,
      $new$if n.body is distinct from p->>'body' then$new$)
  ) edits(fn,original,replacement) loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %',edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
