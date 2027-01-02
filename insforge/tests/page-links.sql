begin;
do $$
declare
  u uuid := gen_random_uuid();
  parent uuid := gen_random_uuid();
  child uuid := gen_random_uuid();
  p jsonb := '{"title":"Original","body":"Read"}';
begin
  insert into auth.users(id,email) values(u,'pages-links@example.invalid');
  insert into public.notes(id,user_id,title,body,created_at,updated_at)
    values(parent,u,'Earlier','[Later](/notes/'||child||'#next)',1,1);
  perform public.flow_proposal_page(u,'save',child,p);
  assert exists(select from public.note_links where from_note=parent and to_note=child and heading='next');
  update public.notes set title='Renamed' where id=child;
  begin
    perform public.flow_proposal_page(u,'undo',child,p);
    raise exception 'Undo accepted a changed title';
  exception when serialization_failure then null;
  end;
  assert exists(select from public.notes where id=child and deleted_at is null);
end $$;
rollback;
