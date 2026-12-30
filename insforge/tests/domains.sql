-- Domain names, filings and graph labels belong to one active account.
begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  choices_a jsonb := '{"domains":[{"name":"Studio","id":"one","paused":false,"color":"Indigo"}],"assigned":{"task:sample":"one"}}';
begin
  insert into auth.users(id,email) values (a,a||'@example.invalid'),(b,b||'@example.invalid');
  update public.account_gate set approval_status='approved' where user_id in (a,b);
  insert into public.rooms(user_id,title,created_at,updated_at)
    values (a,'Loom',now(),now()),(b,'Kites',now(),now());

  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  insert into public.life_domains(revision,choices) values (1,choices_a);
  assert (select choices from public.life_domains) = choices_a;
  assert public.domain_labels(a)->0->>'title' = 'Loom';

  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  assert not exists (select from public.life_domains);
  update public.life_domains set revision=2 where user_id=a;
  assert not found;
  insert into public.life_domains(revision,choices) values (1,'{"domains":[],"assigned":{}}');
  assert jsonb_array_length(public.domain_labels(b)) = 1;
  assert public.domain_labels(b)->0->>'title' = 'Kites';
  begin
    perform public.domain_labels(a);
    raise exception 'Another account could read graph labels';
  exception when insufficient_privilege then null;
  end;

  reset role;
  update public.account_gate set is_active=false where user_id=b;
  set local role authenticated;
  assert not exists (select from public.life_domains);
  begin
    perform public.domain_labels(b);
    raise exception 'Inactive account could read graph labels';
  exception when insufficient_privilege then null;
  end;

  reset role;
  delete from auth.users where id=a;
  assert exists (select from public.life_domains where user_id=b);
  assert not exists (select from public.life_domains where user_id=a),
    'Domain names and filings survived account deletion';
end $$;
rollback;
