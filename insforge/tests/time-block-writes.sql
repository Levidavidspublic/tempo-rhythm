begin;
update public.account_gate set approval_status = 'approved' where user_id in (:'owner_id', :'other_id');
insert into public.day_plans(id,user_id,local_date,status,created_at,updated_at)
values ('51600000-0000-4000-8000-000000000001', :'owner_id', '2026-12-05', 'draft', 1, 1);
insert into public.tasks(id,user_id,title,status,priority,created_at,updated_at)
values ('51600000-0000-4000-8000-000000000002', :'other_id', 'Foreign task', 'todo', 'low', 1, 1);

set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub', :'owner_id', 'role','authenticated')::text, true);
do $$
declare
  id1 uuid := '51600000-0000-4000-8000-000000000010';
  id2 uuid := '51600000-0000-4000-8000-000000000011';
  version1 bigint;
  version2 bigint;
begin
  perform public.write_time_block('create',id1,null,'2026-12-05',' Work ',480,30,1000,1801000,'focus');
  perform public.write_time_block('create',id1,null,'2026-12-05','Work',480,30,1000,1801000,'focus');
  select updated_at into strict version1 from public.time_blocks where id=id1 and title='Work'
    and day_plan_id='51600000-0000-4000-8000-000000000001';
  begin
    perform public.write_time_block('create',id2,null,'2026-12-05','Work',480,30,1000,1801000,'task',null,
      '51600000-0000-4000-8000-000000000002');
    raise exception 'Accepted a foreign task';
  exception when no_data_found then null; end;
  begin
    perform public.write_time_block('create',id2,null,'2026-12-05','Work',480,4,1000,1801000,'focus');
    raise exception 'Accepted invalid duration';
  exception when invalid_parameter_value then null; end;
  perform public.write_time_block('edit',id1,version1,null,'Revised',490,30,601000,2401000,'focus');
  perform public.write_time_block('edit',id1,version1,null,'Revised',490,30,601000,2401000,'focus');
  begin
    perform public.write_time_block('status',id1,version1,p_status=>'done');
    raise exception 'Stale write succeeded';
  exception when serialization_failure then null; end;
  select updated_at into strict version2 from public.time_blocks where id=id1 and title='Revised' and updated_at>version1;
  perform public.write_time_block('status',id1,version2,p_status=>'done');
  perform public.write_time_block('status',id1,version2,p_status=>'done');
  select updated_at into strict version2 from public.time_blocks where id=id1 and status='done';
  perform public.write_time_block('status',id1,version2,p_status=>'planned');
  select updated_at into strict version2 from public.time_blocks where id=id1 and status='planned';
  perform public.write_time_block('remove',id1,version2);
  perform public.write_time_block('remove',id1,version2);
  begin
    perform public.write_time_block('status',id1,version2,p_status=>'done');
    raise exception 'Modified a removed block';
  exception when no_data_found then null; end;
end;
$$;
select set_config('request.jwt.claims', jsonb_build_object('sub', :'other_id','role','authenticated')::text, true);
do $$
begin
  perform public.write_time_block('remove','51600000-0000-4000-8000-000000000010',1);
  raise exception 'Foreign remove succeeded';
exception when no_data_found then null;
end;
$$;
reset role;
update public.account_gate set approval_status = 'pending' where user_id=:'other_id';
set local role authenticated;
do $$
begin
  perform public.write_time_block('create','51600000-0000-4000-8000-000000000013',null,'2026-12-05','Work',480,30,1000,1801000,'focus');
  raise exception 'Unapproved create succeeded';
exception when insufficient_privilege then null;
end;
$$;
set local role anon;
do $$
begin
  perform public.write_time_block('remove','51600000-0000-4000-8000-000000000010',1);
  raise exception 'Anon could invoke function';
exception when insufficient_privilege then null;
end;
$$;
rollback;
