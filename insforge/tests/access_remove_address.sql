begin;
set local role project_admin;
do $$
declare
  boss uuid := gen_random_uuid();
  address text := 'poppy@example.test';
  args jsonb := jsonb_build_object('email',address,'confirmed',true);
begin
  assert current_user = 'project_admin';
  insert into auth.users(id,email,email_verified) values(boss,'fern@example.test',true);
  update public.account_gate set approval_status='approved',role='admin' where user_id=boss;
  insert into public.waitlist_signups(email,source) values(address,'coming-soon'),('lily@example.test','coming-soon');
  perform public.flow_access(boss,'approve',jsonb_build_object('email',address));
  assert exists(select from public.access_emails where email=address);
  assert public.flow_access(boss,'remove_address',args)='{"removed":true}'::jsonb;
  assert not exists(select from public.access_emails where email=address);
  assert not exists(select from public.waitlist_signups where email=address);
  assert exists(select from public.waitlist_signups where email='lily@example.test');
  assert exists(select from auth.users where id=boss);
end $$;
rollback;
