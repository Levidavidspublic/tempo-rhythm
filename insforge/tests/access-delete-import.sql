-- Words that were brought over from the old app go with the account too, wherever the import still keeps them.
begin;
set local role project_admin;
do $$
declare
  first uuid := '00000000-0000-4000-8000-0000000005a1';
  later uuid := '00000000-0000-4000-8000-0000000005a2';
  one text;
  n integer := 0;
begin
  -- Ann and Bob are in a load that is done, and again in one that is still open.
  perform tempo_import.begin_staged_load(first);
  perform tempo_import.begin_staged_load(later);
  foreach one in array array['ann','bob'] loop
    n := n+1;
    insert into tempo_import.staged_users(load_id,email_lower,legacy_convex_id,gate,profile,staged_at)
      select l,one||'-import@example.invalid','import-'||one,
        '{"role":"user","is_active":true,"approval_status":"approved","created_at":10,"updated_at":11}',
        jsonb_build_object('name','Private '||one,'created_at',10,'updated_at',11),100 from unnest(array[first,later]) l;
    insert into tempo_import.staged_rows(load_id,target_table,id,legacy_convex_id,owner_email_lower,load_order,payload,staged_at)
      select l,'tasks',gen_random_uuid(),'import-task-'||one||l,one||'-import@example.invalid',n,
        jsonb_build_object('title','Private to '||one,'status','todo','priority','low','created_at',10,'updated_at',11),100
      from unnest(array[first,later]) l;
  end loop;
  perform tempo_import.finalize_staged_load(first,2,0,0,2);
end $$;
reset role;
insert into tempo_import.claim_conflicts values('00000000-0000-4000-8000-0000000005a2','ann-import@example.invalid','P0001',1),
  ('00000000-0000-4000-8000-0000000005a2','bob-import@example.invalid','P0001',1);
insert into auth.users(email,email_verified) values('ann-import@example.invalid',true),('bob-import@example.invalid',true),
  -- Someone who typed Bob's address in another way, and never proved it, takes nothing of his along.
  ('Bob-Import@example.invalid',false);

create function pg_temp.left_of(who text) returns text language sql volatile as $$
  select concat_ws(' ',
    (select count(*) from public.tasks where title='Private to '||who),
    (select count(*) from tempo_import.staged_rows where owner_email_lower=who||'-import@example.invalid'),
    (select count(*) from tempo_import.staged_users where email_lower=who||'-import@example.invalid'),
    (select count(*) from tempo_import.pending_verifications where email_lower=who||'-import@example.invalid'),
    (select count(*) from tempo_import.claim_conflicts where email_lower=who||'-import@example.invalid')) $$;
do $$ begin
  assert pg_temp.left_of('ann')='1 2 2 1 1', pg_temp.left_of('ann');
  assert pg_temp.left_of('bob')='1 2 2 1 1', pg_temp.left_of('bob');
end $$;
set local role project_admin;
delete from auth.users where email='Bob-Import@example.invalid';
delete from auth.users where email='ann-import@example.invalid';
reset role;
do $$ begin
  assert pg_temp.left_of('ann')='0 0 0 0 0', 'left of the person who went: '||pg_temp.left_of('ann');
  assert pg_temp.left_of('bob')='1 2 2 1 1', 'left of the other person: '||pg_temp.left_of('bob');
end $$;

-- Someone who gets that address later takes nothing of what Bob's account claimed.
update auth.users set email='bob-new@example.invalid' where email='bob-import@example.invalid';
insert into auth.users(email,email_verified) values('bob-import@example.invalid',true);
set local role project_admin;
delete from auth.users where email='bob-import@example.invalid';
reset role;
do $$ begin
  assert (select count(*) from tempo_import.staged_rows where load_id='00000000-0000-4000-8000-0000000005a1')=1, 'claimed words of someone else went';
end $$;

-- An address that changed after the import: the account that claimed the words still takes them along.
set local role project_admin;
delete from auth.users where email='bob-new@example.invalid';
reset role;
do $$ begin
  assert not exists(select from tempo_import.staged_rows where load_id='00000000-0000-4000-8000-0000000005a1')
    and not exists(select from tempo_import.staged_users where load_id='00000000-0000-4000-8000-0000000005a1'), 'claimed words stayed';
end $$;
rollback;
