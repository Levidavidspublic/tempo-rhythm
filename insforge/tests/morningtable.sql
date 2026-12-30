begin;
insert into auth.users(id,email,email_verified) values
  ('c0ffee00-0000-4000-8000-000000000411','dawn@example.invalid',true),
  ('c0ffee00-0000-4000-8000-000000000412','sun@example.invalid',true);
update public.account_gate set approval_status='approved',is_active=true
  where user_id in ('c0ffee00-0000-4000-8000-000000000411','c0ffee00-0000-4000-8000-000000000412');
set local role project_admin;
do $$
declare
  u uuid:='c0ffee00-0000-4000-8000-000000000411';
  other uuid:='c0ffee00-0000-4000-8000-000000000412';
  v jsonb;
  old_zone text;
  a jsonb:='{"revision":0,"talk":{"id":"one","state":"open","members":[1,2,3],"turns":6,"cents":25,"count":0,"used":0}}';
begin
  if has_function_privilege('anon','public.morning_table(uuid,jsonb)','execute')
    or has_function_privilege('authenticated','public.morning_table(uuid,jsonb)','execute')
    or has_table_privilege('authenticated','public.morning_tables','select') then raise exception 'access'; end if;
  update public.account_gate set approval_status='pending' where user_id=other;
  if public.morning_table(other,a)->>'missing' is distinct from 'true' then raise exception 'approval'; end if;
  update public.account_gate set approval_status='approved' where user_id=other;
  foreach v in array array['{"turns":7}'::jsonb,'{"cents":26}','{"count":7}','{"used":250001}'] loop
    begin
      insert into public.morning_tables(person,local_day,body) values(u,current_date,(a->'talk')||v);
      raise exception 'limit %',v;
    exception when check_violation then null;
    end;
  end loop;
  if public.morning_table(u,a)->>'revision' is distinct from '1' then raise exception 'start'; end if;
  if public.morning_table(u,a)->>'conflict' is distinct from 'true' then raise exception 'duplicate'; end if;
  a:=a||'{"revision":1}';
  if public.morning_table(other,a)->>'conflict' is distinct from 'true' then raise exception 'owner'; end if;
  if public.morning_table(u,jsonb_set(a,'{talk,id}','"two"'))->>'conflict' is distinct from 'true'
    then raise exception 'wrong talk'; end if;
  if public.morning_table(u,a)->>'revision' is distinct from '2' then raise exception 'save'; end if;
  if public.morning_table(u,a)->>'conflict' is distinct from 'true' then raise exception 'revision'; end if;
  if public.morning_table(u,'{"day":"2001-01-01"}')->>'missing' is distinct from 'true' then raise exception 'date'; end if;
  if public.morning_table(other,'{"stopId":"one"}')->>'missing' is distinct from 'true'
    then raise exception 'foreign end'; end if;
  old_zone:=case when (clock_timestamp() at time zone 'Pacific/Kiritimati')::date=current_date
    then 'Etc/GMT+12' else 'Pacific/Kiritimati' end;
  v:=jsonb_build_object('browserZone',old_zone);
  if public.morning_table(u,v)->>'earlier' is distinct from 'true' then raise exception 'old talk'; end if;
  if public.morning_table(u,v||jsonb_set(a,'{talk,id}','"two"')||'{"revision":0}')->>'conflict' is distinct from 'true'
    then raise exception 'second active talk'; end if;
  if public.morning_table(u,v||a||'{"stopId":"one","revision":2}')->>'missing' is distinct from 'true'
    then raise exception 'only end'; end if;
  if public.morning_table(u,v||jsonb_set(a,'{talk,state}','"ended"')||'{"stopId":"one","revision":2}')->>'revision' is distinct from '3'
    then raise exception 'end old talk'; end if;
  if public.morning_table(u,v||jsonb_set(a,'{talk,id}','"two"')||'{"revision":0}')->>'revision' is distinct from '1'
    then raise exception 'new day'; end if;
end $$;
do $$
declare
  u uuid:='c0ffee00-0000-4000-8000-000000000411';
  other uuid:='c0ffee00-0000-4000-8000-000000000412';
  project uuid;
  family uuid;
  parent uuid;
  scenario text;
begin
  insert into public.notes(user_id,title,body,page_type,created_at,updated_at)
    values(u,'Insulin plan','Private body','project',1,1) returning id into project;
  insert into public.tasks(user_id,title,status,priority,project_id,project_name,created_at,updated_at) values
    (u,'Orange folder','todo','high',project::text,'Old name',1,1),
    (u,'Silver folder','todo','high',null,'Insulin plan',1,1),
    (u,'Unknown folder','todo','high',gen_random_uuid()::text,'Old name',1,1),
    (other,'Foreign folder','todo','high',null,null,1,1);
  insert into public.notes(user_id,title,body,page_type,created_at,updated_at)
    values(u,'Housework','Private body','project',1,1) returning id into project;
  insert into public.tasks(user_id,title,status,priority,project_id,created_at,updated_at)
    values(u,'Laundry','todo','low',project::text,1,1);
  foreach scenario in array array['Today','Tomorrow','Deleted','Finished','Cancelled'] loop
    insert into public.tasks(user_id,title,status,priority,do_on,deleted_at,completed_at,created_at,updated_at)
      values(u,'Take insulin 5 units',case scenario when 'Finished' then 'done' when 'Cancelled' then 'cancelled' else 'todo' end,
        'medium',current_date+case when scenario='Tomorrow' then 1 else 0 end,
        case when scenario='Deleted' then 2 end,case when scenario='Finished' then 2 end,1,1)
      returning id into parent;
    insert into public.tasks(user_id,title,status,priority,parent_task_id,created_at,updated_at)
      values(u,scenario||' folder','todo','high',parent,1,1);
  end loop;
  insert into public.task_repeat_cfgs(user_id,repeat_cycle,repeat_every,weekdays,skip_overdue,
    wait_for_completion,repeat_from_completion_date,is_paused,created_at,updated_at)
    values(u,'DAILY',1,'{}',false,false,false,false,1,1) returning id into family;
  insert into public.tasks(user_id,title,status,priority,repeat_cfg_id,completed_at,created_at,updated_at) values
    (u,'Take insulin 5 units','done','medium',family,2,1,1),
    (u,'Repeat folder','todo','high',family,null,3,3);
end $$;

do $$
declare
  u uuid:='c0ffee00-0000-4000-8000-000000000411';
  other uuid:='c0ffee00-0000-4000-8000-000000000412';
  ids uuid[];
  links jsonb;
  item record;
  v jsonb;
begin
  select array_agg((x->>'id')::uuid) into ids
    from jsonb_array_elements(public.flow_coach(u,'open_tasks','{}')->'tasks') x;
  ids:=array_append(ids,(select id from public.tasks where user_id=other and title='Foreign folder'));
  if public.morning_table_links(u,'{}')->'tasks' is distinct from '[]'::jsonb then raise exception 'empty request'; end if;
  perform set_config('request.jwt.claim.sub',other::text,true);
  if public.morning_table_links(u,ids)->'tasks' is distinct from '[]'::jsonb then raise exception 'caller'; end if;
  perform set_config('request.jwt.claim.sub',u::text,true);
  links:=public.morning_table_links(u,ids)->'tasks';
  if has_function_privilege('anon','public.morning_table_links(uuid,uuid[])','execute')
    or has_function_privilege('authenticated','public.morning_table_links(uuid,uuid[])','execute')
    or public.morning_table_links(null,ids)->'tasks' is distinct from '[]'::jsonb
    then raise exception 'access'; end if;
  for item in select id,title from public.tasks where user_id in (u,other) and (title like '% folder' or title='Laundry') loop
    select x into v from jsonb_array_elements(links) x where x->>'id'=item.id::text;
    if item.title in ('Foreign folder','Unknown folder') then
      if v is not null then raise exception 'unexpected row'; end if;
    elsif item.title='Orange folder' then
      if v->>'projectTitle' is distinct from 'Insulin plan' then raise exception 'current project'; end if;
    elsif item.title='Silver folder' then
      if v->>'projectName' is distinct from 'Insulin plan' then raise exception 'saved project'; end if;
    elsif item.title='Laundry' then
      if v->>'projectTitle' is distinct from 'Housework' then raise exception 'ordinary project'; end if;
    elsif item.title='Repeat folder' then
      if v->'repeatTitles' is distinct from '["Take insulin 5 units"]'::jsonb then raise exception 'repeat'; end if;
    elsif v->>'parentTitle' is distinct from 'Take insulin 5 units' then raise exception 'parent %',item.title;
    end if;
  end loop;
  select id into item from public.tasks where user_id=u and title='Laundry';
  if jsonb_array_length(public.morning_table_links(u,array[item.id])->'tasks') is distinct from 1
    then raise exception 'requested ids'; end if;
  if links::text like '%Private body%' then raise exception 'project body'; end if;
  update public.account_gate set approval_status='pending' where user_id=u;
  if public.morning_table_links(u,ids)->'tasks' is distinct from '[]'::jsonb then raise exception 'approval'; end if;
end $$;
rollback;
