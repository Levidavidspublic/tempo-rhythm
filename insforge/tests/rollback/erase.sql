delete from auth.users where email='erased@example.invalid';
do $$
begin
  assert not exists(select from auth.users where email='erased@example.invalid');
  assert not exists(select from public.sources where user_id not in (select id from auth.users));
  assert not exists(select from public.source_chunks where user_id not in (select id from auth.users));
  assert not exists(select from public.source_links where user_id not in (select id from auth.users));
end $$;
