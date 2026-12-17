begin;
delete from public.profiles where user_id = :'owner_id';
update public.account_gate set approval_status = 'approved' where user_id = :'owner_id';
select set_config('request.jwt.claim.sub', :'owner_id', true);
set local role authenticated;
do $$
begin
  if public.flow_admitted() then raise exception 'unverified'; end if;
  begin
    perform public.flow_ensure_profile();
    raise exception 'unverified profile';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update auth.users set email_verified = true where id in (:'owner_id', :'other_id');
set local role authenticated;
do $$
declare
  parent_archive bigint;
  child_archive bigint;
begin
  if exists(select from public.profiles where user_id = auth.uid()) then raise exception 'profile exists'; end if;
  perform public.flow_ensure_profile();
  if public.flow_ready() then raise exception 'premature onboarding'; end if;
  update public.profiles set name = 'Owner', onboarded_at = 1 where user_id = auth.uid();
  perform public.flow_ensure_profile();
  if not public.flow_ready() then raise exception 'onboarding failed'; end if;
  insert into public.notes(user_id,title,body,created_at,updated_at) values(auth.uid(),'Page','',1,1);
  if (select body from public.notes where user_id = auth.uid()) is distinct from '' then
    raise exception 'blank body changed';
  end if;
  perform public.flow_add_plan('[{"id":"89100000-0000-4000-8000-000000000003","title":"Start","due_at":1}]');
  perform public.flow_save_linked('tasks', '89100000-0000-4000-8000-000000000004', false,
    '{"title":"Child","priority":"medium","status":"todo","parent_task_id":"89100000-0000-4000-8000-000000000003"}');
  perform public.flow_save_linked('tasks', '89100000-0000-4000-8000-000000000004', true,
    '{"title":"Updated"}');
  perform public.flow_save_linked('day_plans', '89100000-0000-4000-8000-000000000005', false,
    '{"local_date":"2026-03-08","status":"draft","timezone":"UTC","top_task_ids":["89100000-0000-4000-8000-000000000003"]}');
  insert into public.user_preferences(user_id,time_zone) values(auth.uid(),'America/New_York');
  perform public.flow_write_time_block('create',gen_random_uuid(),null,'2026-03-08','Spring',450,5,
    1772955000000,1772955300000,'task');
  child_archive := public.flow_archive('tasks','89100000-0000-4000-8000-000000000004',false);
  parent_archive := public.flow_archive('tasks','89100000-0000-4000-8000-000000000003',false);
  begin
    perform public.flow_archive('tasks','89100000-0000-4000-8000-000000000004',true,child_archive);
    raise exception 'restored with deleted parent';
  exception when no_data_found then null; end;
  begin
    perform public.flow_save_linked('day_plans','89100000-0000-4000-8000-000000000005',true,'{"status":"committed"}');
    raise exception 'committed with deleted task';
  exception when no_data_found then null; end;
  perform public.flow_archive('tasks','89100000-0000-4000-8000-000000000003',true,parent_archive);
  perform public.flow_archive('tasks','89100000-0000-4000-8000-000000000004',true,child_archive);
  insert into public.flow_items(id,user_id,kind,title,body,enabled)
    values(gen_random_uuid(),auth.uid(),'card','Question','Answer',true);
end $$;
reset role;
update public.profiles set onboarded_at = 1 where user_id = :'other_id';
select set_config('request.jwt.claim.sub', :'other_id', true);
set local role authenticated;
do $$
begin
  if public.flow_ready() then raise exception 'pending'; end if;
  begin
    perform public.flow_connection_status();
    raise exception 'pending read';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.account_gate set approval_status = 'approved' where user_id = :'other_id';
set local role authenticated;
do $$
begin
  if not public.flow_ready() or exists(select from public.flow_items) then raise exception 'owner isolation'; end if;
  update public.flow_items set enabled=false;
  if found then raise exception 'cross-owner edit'; end if;
  begin
    perform public.flow_archive('tasks','89100000-0000-4000-8000-000000000003',false);
    raise exception 'cross-owner archive';
  exception when no_data_found then null; end;
end $$;
reset role;
update public.account_gate set approval_status = 'revoked' where user_id = :'owner_id';
select set_config('request.jwt.claim.sub', :'owner_id', true);
set local role authenticated;
do $$
begin
  if public.flow_ready() or exists(select from public.flow_items) then raise exception 'revoked'; end if;
  begin
    perform public.flow_archive('tasks','89100000-0000-4000-8000-000000000003',false);
    raise exception 'revoked archive';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '', true);
do $$
begin
  if public.flow_admitted() or exists(select from public.flow_items) then raise exception 'signed out'; end if;
end $$;
rollback;
