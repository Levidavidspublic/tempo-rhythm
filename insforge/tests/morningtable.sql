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

create temporary table morning_cases(id uuid primary key, scenario text, expected jsonb) on commit drop;
do $$
declare
  u uuid:='c0ffee00-0000-4000-8000-000000000411';
  other uuid:='c0ffee00-0000-4000-8000-000000000412';
  p uuid;
  child uuid;
  series uuid;
  project uuid;
  kind text;
  depth int;
  marker text:='Take insulin 5 units';
begin
  update public.account_gate set approval_status='approved' where user_id=u;
  select id into strict project from public.notes where user_id=u and title='Insulin plan';
  foreach kind in array array['open','finished','deleted','cancelled','note','checklist','project','plain'] loop
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at,completed_at)
      values(u,case when kind in ('open','finished','deleted','cancelled') then marker else 'Housework' end,
        'done','medium',1,2,2) returning id into p;
    for depth in 2..3 loop
      insert into public.tasks(user_id,title,status,priority,created_at,updated_at,completed_at,
        deleted_at,parent_task_id,description,checklist,project_id)
      values(u,'Morning things',case kind when 'open' then 'todo' when 'cancelled' then 'cancelled' else 'done' end,
        'medium',1,2,case when kind not in ('open','cancelled') then 2 end,case when kind='deleted' then 2 end,p,
        case when kind='note' then marker end,case when kind='checklist' then '[{"text":"Pill box"}]'::jsonb end,
        case when kind='project' then project::text end) returning id into p;
      insert into public.tasks(user_id,title,status,priority,created_at,updated_at,parent_task_id)
        values(u,'Folder '||kind||depth,'todo','medium',1,1,p) returning id into child;
      insert into morning_cases values(child,kind||depth,jsonb_build_object('related',jsonb_build_array(
        case kind when 'note' then jsonb_build_object('description',marker)
          when 'checklist' then '{"checklist":[{"text":"Pill box"}]}'::jsonb
          when 'project' then '{"projectTitle":"Insulin plan"}'::jsonb
          when 'plain' then '{"title":"Housework"}'::jsonb
          else jsonb_build_object('title',marker) end)));
    end loop;
  end loop;

  foreach kind in array array['history','first'] loop
    insert into public.task_repeat_cfgs(user_id,repeat_cycle,repeat_every,weekdays,skip_overdue,
      wait_for_completion,repeat_from_completion_date,is_paused,created_at,updated_at)
      values(u,'DAILY',1,'{}',false,false,false,false,1,1) returning id into series;
    if kind='history' then
      insert into public.tasks(user_id,title,status,priority,created_at,updated_at,completed_at)
        values(u,marker,'done','medium',1,2,2) returning id into p;
      insert into public.tasks(user_id,title,status,priority,created_at,updated_at,completed_at,parent_task_id,repeat_cfg_id)
        values(u,'Earlier folder','done','medium',1,2,2,p,series);
    end if;
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at,repeat_cfg_id)
      values(u,'Folder '||kind,'todo','medium',3,3,series) returning id into child;
    insert into morning_cases values(child,kind,case kind when 'first' then '{"repeatTitles":[]}'::jsonb
      else '{"related":[{"title":"Take insulin 5 units"},{"title":"Earlier folder"}]}'::jsonb end);
  end loop;

  insert into public.tasks(user_id,title,status,priority,created_at,updated_at,project_id,project_name)
    values(u,'Folder garden','todo','medium',1,1,'garden','Garden') returning id into child;
  insert into morning_cases values(child,'garden','{"projectName":"Garden"}');
  p:=null;
  for depth in 1..17 loop
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at,completed_at,parent_task_id)
      values(u,'Level '||depth,'done','medium',1,2,2,p) returning id into p;
    if depth>=16 then
      insert into public.tasks(user_id,title,status,priority,created_at,updated_at,parent_task_id)
        values(u,'Folder depth'||depth,'todo','medium',1,1,p) returning id into child;
      insert into morning_cases values(child,'depth'||depth,case when depth=16 then '{"related":[{"title":"Level 1"}]}'::jsonb end);
    end if;
  end loop;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(u,'Circle','done','medium',1,1) returning id into p;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at,parent_task_id)
    values(u,'Folder circle','todo','medium',1,1,p) returning id into child;
  update public.tasks set parent_task_id=child where id=p;
  insert into morning_cases values(child,'circle',null);

  select id into strict p from public.tasks where user_id=other and title='Foreign folder';
  begin
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at,parent_task_id)
      values(u,'Unlinked','todo','medium',1,1,p);
    raise exception 'foreign parent accepted';
  exception when foreign_key_violation then null;
  end;
  insert into morning_cases values(p,'foreign',null);
end $$;

-- The normal constraint rejected the cross-owner edge above. Defer it only
-- in this rolled-back fixture to exercise the reader on an incomplete tree.
alter table public.tasks alter constraint tasks_user_id_parent_task_id_fkey deferrable;
set constraints tasks_user_id_parent_task_id_fkey deferred;
with child as (
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at,parent_task_id)
    select 'c0ffee00-0000-4000-8000-000000000411','Folder mismatch','todo','medium',1,1,id
      from morning_cases where scenario='foreign'
    returning id
)
insert into morning_cases select id,'mismatch',null from child;

do $$
declare
  u uuid:='c0ffee00-0000-4000-8000-000000000411';
  links jsonb;
  failed text;
begin
  links:=public.morning_table_links(u,array(select id from morning_cases))->'tasks';
  select string_agg(c.scenario,', ' order by c.scenario) into failed
    from morning_cases c left join jsonb_array_elements(links) x on x->>'id'=c.id::text
    where case when c.expected is null then x is not null else not coalesce(x @> c.expected,false) end;
  if failed is not null then raise exception 'linked tasks: %',failed; end if;
  if links::text like '%Private body%' or links::text like '%Foreign folder%' then raise exception 'unrelated words'; end if;
end $$;

do $$
declare
  u uuid:='c0ffee00-0000-4000-8000-000000000411';
  child uuid:=(select id from morning_cases where scenario='mismatch');
  stranger uuid:=(select id from morning_cases where scenario='foreign');
  known uuid:=(select id from morning_cases where scenario='garden');
  expected jsonb:=public.morning_table_links(u,array[known]);
begin
  if public.morning_table_links(u,array[known,stranger,child])::text is distinct from expected::text
    then raise exception 'foreign links'; end if;
  update public.tasks set parent_task_id=gen_random_uuid() where user_id=u and id=child;
  if public.morning_table_links(u,array[known,gen_random_uuid(),child])::text is distinct from expected::text
    then raise exception 'absent links'; end if;
end $$;
rollback;

begin;
set local role project_admin;
create function pg_temp.morning_sample(n int, groups_count int, history int) returns uuid
language plpgsql as $$
declare
  u uuid:=gen_random_uuid();
  families uuid[];
begin
  insert into auth.users(id,email,email_verified) values(u,u::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  insert into public.task_repeat_cfgs(user_id,repeat_cycle,repeat_every,weekdays,skip_overdue,
    wait_for_completion,repeat_from_completion_date,is_paused,created_at,updated_at)
    select u,'DAILY',1,'{}',false,false,false,false,1,1 from generate_series(1,groups_count);
  select array_agg(id) into families from public.task_repeat_cfgs where user_id=u;
  insert into public.tasks(id,user_id,title,status,priority,completed_at,created_at,updated_at,parent_task_id,repeat_cfg_id)
    select md5(u::text||i)::uuid,u,'Folder '||i,case when i<=n then 'todo' else 'done' end,
      'medium',case when i>n then 2 end,1,2,
      case when groups_count=0 and i<=history then md5(u::text||(i+n))::uuid end,
      families[1+(i-1)%nullif(groups_count,0)]
    from generate_series(1,n+history) i;
  return u;
end $$;

create function pg_temp.morning_measure(u uuid,n int,limit_ms int) returns void
language plpgsql as $$
declare
  ids uuid[];
  started timestamptz;
  result jsonb;
  elapsed numeric;
begin
  select array_agg(id) into ids from public.tasks where user_id=u and status='todo';
  for trial in 1..3 loop
    started:=clock_timestamp();
    result:=public.morning_table_links(u,ids);
    elapsed:=extract(epoch from clock_timestamp()-started)*1000;
    if jsonb_array_length(result->'tasks') is distinct from n then raise exception 'incomplete sample'; end if;
    if (select sum(jsonb_array_length(x->'related')) from jsonb_array_elements(result->'tasks') x)
      is distinct from (select count(*) from public.tasks where user_id=u and (status='done' or
        (repeat_cfg_id is not null and n=500))) then raise exception 'missing or duplicated history'; end if;
    if elapsed>=limit_ms then raise exception 'read % ms, limit % ms',elapsed,limit_ms; end if;
  end loop;
end $$;

do $$
declare
  sample record;
  u uuid;
begin
  for sample in select * from (values (500,0,8000,500),(30,30,10950,500),(500,20,2000,1000),(500,1,2000,1000)) s(n,g,h,ms) loop
    begin
      u:=pg_temp.morning_sample(sample.n,sample.g,sample.h);
      perform pg_temp.morning_measure(u,sample.n,sample.ms);
      analyze public.tasks;
      analyze public.task_repeat_cfgs;
      perform pg_temp.morning_measure(u,sample.n,sample.ms);
      raise sqlstate 'Z0001';
    exception when sqlstate 'Z0001' then null;
    end;
  end loop;
end $$;

-- Distinct addresses share case-folded advisory locks within this rollback.
create function pg_temp.morning_neighbors(n int) returns void
language sql as $$
  with people as (
    insert into auth.users(id,email,email_verified)
    select gen_random_uuid(),(i/16)::text||translate((i%16)::bit(4)::text,'01','aA')||'@example.invalid',true
    from generate_series(1,n) i returning id
  )
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    select id,'Folder','todo','medium',1,1 from people
$$;

do $$
declare
  sample record;
  u uuid;
begin
  for sample in select * from (values (60,500,0,8000),(60,30,30,10950),(20000,500,0,8000)) s(people,n,g,h) loop
    begin
      perform pg_temp.morning_neighbors(sample.people);
      analyze public.tasks;
      u:=pg_temp.morning_sample(sample.n,sample.g,sample.h);
      if sample.people=20000 then analyze public.tasks; end if;
      perform pg_temp.morning_measure(u,sample.n,2000);
      raise sqlstate 'Z0001';
    exception when sqlstate 'Z0001' then null;
    end;
  end loop;
end $$;
rollback;
