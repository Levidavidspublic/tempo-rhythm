begin;
set local role project_admin;
do $$
declare
  address constant text := 'fern@example.test';
begin
  assert current_user = 'project_admin';
  insert into public.waitlist_signups(email,source,approved) values(address,'coming-soon',false);
  insert into public.waitlist_signups(email,source,approved) values(address,'coming-soon',false)
    on conflict (email) do nothing;
  assert (select count(*) from public.waitlist_signups where email=address and not approved)=1;
end $$;
rollback;
