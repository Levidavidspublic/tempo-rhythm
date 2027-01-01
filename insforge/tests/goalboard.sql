-- The goal dashboard. Run after all migrations; everything rolls back.
begin;
create function pg_temp.part(title text, items jsonb) returns jsonb language sql as
  $$ select jsonb_build_array(jsonb_build_object('title',title,'items',items)) $$;
create function pg_temp.tick(title text, task uuid default null, done int default 0) returns jsonb language sql as
  $$ select jsonb_build_object('title',title,'kind','tick','medicine',false,'done',done,'total',1,'steps',null,'task',task) $$;
create function pg_temp.make(k uuid, title text, private boolean, parts jsonb) returns jsonb language sql as
  $$ select jsonb_build_object('board',k,'kind','goal','private',private,'title',title,'means','All read','date','2027-03-14','parts',parts) $$;
create function pg_temp.done(answer jsonb) returns text language sql as
  $$ select coalesce(answer#>>'{board,progress,done}','unknown')||' of '||coalesce(answer#>>'{board,progress,total}','unknown') $$;
create function pg_temp.items(u uuid, k uuid, part int default 0) returns jsonb language sql as
  $$ select public.flow_goals(u,'items',jsonb_build_object('board',k,
    'part',public.flow_goals(u,'open',jsonb_build_object('board',k))#>>array['board','parts',part::text,'id']))->'items' $$;

do $$
declare
  one uuid := gen_random_uuid(); two uuid := gen_random_uuid(); robot uuid := gen_random_uuid();
  k uuid := gen_random_uuid(); hidden uuid := gen_random_uuid(); task uuid := gen_random_uuid(); foreign_task uuid := gen_random_uuid(); again uuid := gen_random_uuid();
  r jsonb; s jsonb; i jsonb; before jsonb; rel text; n int; started timestamptz; spent interval; best interval; op text; relation regclass;
  word constant text := 'quizzaciously';
begin
  assert not has_function_privilege('authenticated','public.flow_goals(uuid,text,jsonb)','execute');
  assert not has_function_privilege('anon','public.flow_goals(uuid,text,jsonb)','execute');
  assert not has_schema_privilege('authenticated','goal_board','usage') and not has_schema_privilege('anon','goal_board','usage');
  for relation in select oid from pg_class where relnamespace='goal_board'::regnamespace and relkind='r' loop
    assert (select relrowsecurity from pg_class where oid=relation), relation::text||' has no row security';
    assert not has_table_privilege('authenticated',relation,'select,insert,update,delete'), relation::text||' is open';
    assert not has_table_privilege('anon',relation,'select,insert,update,delete'), relation::text||' is open';
    assert not exists(select from pg_trigger where tgrelid=relation and not tgisinternal), relation::text||' has a change feed';
    assert not exists(select from pg_publication_tables where schemaname='goal_board'), 'Published';
  end loop;

  insert into auth.users(id,email,email_verified) values(one,one||'@goals.invalid',true),(two,two||'@goals.invalid',true),
    (robot,robot||'@goals.invalid',true);
  assert public.flow_goals(one,'list','{}')->>'error'='approval', 'A person who waits got in';
  assert public.flow_goals(null,'list','{}')->>'error'='approval', 'A signed-out visitor got in';
  update public.account_gate set approval_status='approved' where user_id in (one,two,robot);
  insert into public.agent_accounts(user_id,password_hash,created_at,updated_at) values(robot,'scrypt$16384$8$1$c2FsdA$x',1,1);
  insert into public.user_preferences(user_id,time_zone) values(one,'Asia/Jerusalem');
  insert into public.tasks(id,user_id,title,status,priority,created_at,updated_at)
    values(task,one,'Linked','todo','low',1,1),(foreign_task,two,'Theirs','todo','low',1,1);

  -- A yes is one step: with one bad line there is nothing, also no goal.
  r := public.flow_goals(one,'make',pg_temp.make(k,'Course',false,
    pg_temp.part('Basics',jsonb_build_array(pg_temp.tick('Same'),pg_temp.tick('Theirs',foreign_task)))));
  assert r->>'error'='missing', 'Linked a task of another person: '||r::text;
  assert not exists(select from public.goals where user_id=one) and not exists(select from goal_board.boards where owner_id=one), 'Half a goal stayed';

  r := public.flow_goals(one,'make',pg_temp.make(k,'Course',false,
    pg_temp.part('Basics',jsonb_build_array(pg_temp.tick('Same'),pg_temp.tick('Same'),pg_temp.tick('Last')))
    ||pg_temp.part('More',jsonb_build_array(pg_temp.tick('Fourth')))));
  assert pg_temp.done(r)='unknown of 4', 'A new list is not known yet: '||pg_temp.done(r);
  assert r#>>'{board,date}'='2027-03-14' and r#>>'{board,title}'='Course', r::text;
  assert (select count(*)=1 from public.goals where user_id=one and title='Course' and deleted_at is null and progress_percent=0);
  assert jsonb_array_length(r#>'{board,days}')=14 and r#>>'{board,next,0,title}'='Same';
  -- The answer got lost and the same yes comes again.
  s := public.flow_goals(one,'make',pg_temp.make(k,'Course',false,pg_temp.part('Basics',jsonb_build_array(pg_temp.tick('Same')))));
  assert s=r and (select count(*)=1 from public.goals where user_id=one), 'A repeated yes made something';

  -- Other people. "Missing" in every operation, and nothing of it in the answer.
  s := pg_temp.items(one,k);
  before := (select jsonb_agg(to_jsonb(x) order by x.id) from goal_board.items x where owner_id=one);
  assert public.flow_goals(two,'list','{}')='{"boards":[]}';
  foreach op in array array['open','items','add','begin','tick','untick','count','item','edit','remove','undo'] loop
    i := jsonb_build_object('board',k,'part',r#>>'{board,parts,0,id}','item',s#>>'{0,id}','rev',1,'title','Mine','batch',gen_random_uuid(),
      'undo',r#>>'{board,undo,id}','parts','[]'::jsonb,'have',1,'total',1);
    assert public.flow_goals(two,op,i)='{"error":"missing"}', op||' answered another person: '||public.flow_goals(two,op,i)::text;
    assert public.flow_goals(robot,op,i)='{"error":"forbidden"}', op||' answered the agent account';
  end loop;
  assert before=(select jsonb_agg(to_jsonb(x) order by x.id) from goal_board.items x where owner_id=one), 'Another person changed something';

  -- Tick, a second device with the older revision, undo.
  i := s->0;
  r := public.flow_goals(one,'tick',jsonb_build_object('board',k,'item',i->'id','rev',i->'rev'));
  assert pg_temp.done(r)='1 of 4' and r#>>'{item,finished}'='true' and r#>>'{item,said}'='you', r::text;
  assert r#>>'{board,days,13,finished}'='1' and r#>>'{board,next,0,id}'=s#>>'{1,id}', 'Today or the next step is wrong';
  s := public.flow_goals(one,'untick',jsonb_build_object('board',k,'item',i->'id','rev',i->'rev'));
  assert s->>'error'='stale' and s#>>'{item,finished}'='true', 'The later device was not told: '||s::text;
  assert pg_temp.done(public.flow_goals(one,'open',jsonb_build_object('board',k)))='1 of 4';
  -- Another item is nobody's conflict.
  s := pg_temp.items(one,k)->1;
  r := public.flow_goals(one,'tick',jsonb_build_object('board',k,'item',s->'id','rev',s->'rev'));
  assert pg_temp.done(r)='2 of 4';
  i := r#>'{board,undo}';
  r := public.flow_goals(one,'undo',jsonb_build_object('board',k,'undo',i->'id'));
  assert pg_temp.done(r)='1 of 4' and r#>'{board,undo}'='null' and r#>>'{board,days,13,finished}'='1', 'Undo: '||r::text;
  assert public.flow_goals(one,'undo',jsonb_build_object('board',k,'undo',i->'id'))->>'error'='stale', 'Undid twice';
  -- Yesterday's tick taken back today leaves yesterday quiet, not today below zero.
  update goal_board.items set days=jsonb_build_object(((now() at time zone 'Asia/Jerusalem')::date-1)::text,1) where owner_id=one and done=1;
  s := pg_temp.items(one,k)->0;
  r := public.flow_goals(one,'open',jsonb_build_object('board',k));
  assert r#>>'{board,days,12,finished}'='1' and r#>>'{board,days,13,finished}'='0';
  r := public.flow_goals(one,'untick',jsonb_build_object('board',k,'item',s->'id','rev',s->'rev'));
  assert r#>>'{board,days,12,finished}'='0' and pg_temp.done(r)='0 of 4', 'A tick taken back is known: '||pg_temp.done(r);
  -- More parts for the same goal, sent twice, then one undo.
  i := jsonb_build_object('board',k,'batch',gen_random_uuid(),'parts',pg_temp.part('Extra',jsonb_build_array(pg_temp.tick('Fifth',null,1))));
  r := public.flow_goals(one,'add',i);
  assert public.flow_goals(one,'add',i)=r and pg_temp.done(r)='1 of 5', 'Added twice';
  assert r#>>'{board,days,13,finished}'='0', 'Finished before Tempo counts for no day';
  r := public.flow_goals(one,'undo',jsonb_build_object('board',k,'undo',r#>'{board,undo,id}'));
  assert pg_temp.done(r)='0 of 4' and jsonb_array_length(r#>'{board,parts}')=2;

  -- Words of the goal, on two devices. A change in Goals counts as another device.
  s := public.flow_goals(one,'edit',jsonb_build_object('board',k,'rev',r#>'{board,rev}','title','New name','date',null));
  assert s#>>'{board,title}'='New name' and s#>'{board,date}'='null' and s#>>'{board,doneMeans}'='All read', s::text;
  assert public.flow_goals(one,'edit',jsonb_build_object('board',k,'rev',r#>'{board,rev}','means','Late'))->>'error'='stale';
  r := public.flow_goals(one,'undo',jsonb_build_object('board',k,'undo',s#>'{board,undo,id}'));
  assert r#>>'{board,title}'='Course' and r#>>'{board,date}'='2027-03-14', r::text;
  update public.goals set title='From Goals',updated_at=updated_at+1 where user_id=one;
  assert public.flow_goals(one,'edit',jsonb_build_object('board',k,'rev',r#>'{board,rev}','title','Late'))->>'error'='stale', 'Wrote over a change in Goals';
  assert (select title='From Goals' from public.goals where user_id=one);

  -- A linked task: finished, opened again, finished, repeating, removed.
  s := pg_temp.items(one,k)->0;
  r := public.flow_goals(one,'item',jsonb_build_object('board',k,'item',s->'id','rev',s->'rev','task',task));
  assert r#>>'{item,kind}'='task' and pg_temp.done(r)='0 of 4', r::text;
  i := pg_temp.items(one,k)->1;
  assert public.flow_goals(one,'item',jsonb_build_object('board',k,'item',i->'id','rev',i->'rev','task',task))->>'error'='conflict', 'One task counts twice';
  assert public.flow_goals(one,'item',jsonb_build_object('board',k,'item',i->'id','rev',i->'rev','task',foreign_task))->>'error'='missing';
  update public.tasks set status='done',completed_at=2,updated_at=2 where id=task;
  r := public.flow_goals(one,'open',jsonb_build_object('board',k));
  assert pg_temp.done(r)='1 of 4' and r#>'{board,undo}'='null', 'Finished in Today: '||pg_temp.done(r);
  -- The person's own browser, without any right to the closed schema, opens it again.
  perform set_config('request.jwt.claim.sub',one::text,true),
    set_config('request.jwt.claims',jsonb_build_object('sub',one,'role','authenticated')::text,true);
  set local role authenticated;
  update public.tasks set status='todo',completed_at=null,updated_at=3 where id=task;
  get diagnostics n = row_count;
  reset role;
  assert n=1, 'The browser could not change its own task';
  assert pg_temp.done(public.flow_goals(one,'open',jsonb_build_object('board',k)))='0 of 4', 'Opened again still counts';
  -- Ticked here, the task is done, and undo opens both.
  s := pg_temp.items(one,k)->0;
  r := public.flow_goals(one,'tick',jsonb_build_object('board',k,'item',s->'id','rev',s->'rev'));
  assert pg_temp.done(r)='1 of 4' and (select status='done' and completed_at>3 from public.tasks where id=task);
  r := public.flow_goals(one,'undo',jsonb_build_object('board',k,'undo',r#>'{board,undo,id}'));
  assert pg_temp.done(r)='0 of 4' and (select status='todo' and completed_at is null from public.tasks where id=task), 'Undo left the task done';
  insert into public.repeat_slots(user_id,task_id,series) values(one,task,'{"cursor":"2027-01-03"}');
  for n in 1..3 loop
    update public.tasks set status='done',updated_at=updated_at+1 where id=task;
    update public.tasks set status='todo',updated_at=updated_at+1 where id=task;
    assert pg_temp.done(public.flow_goals(one,'open',jsonb_build_object('board',k)))='1 of 4', 'A repeating task counts once, round '||n;
  end loop;
  -- The first finish stays, also when it is unticked here. The item and the task are as they were.
  i := pg_temp.items(one,k)->0;
  before := (select to_jsonb(x) from public.tasks x where id=task);
  r := public.flow_goals(one,'untick',jsonb_build_object('board',k,'item',i->'id','rev',i->'rev'));
  assert pg_temp.done(r)='1 of 4' and r->'item'=i, 'Unticking a repeating task dropped its first finish: '||pg_temp.done(r);
  assert before=(select to_jsonb(x) from public.tasks x where id=task), 'Unticking changed the repeating task';
  -- A tick made here by mistake still goes back with Undo.
  i := pg_temp.items(one,k)->1;
  insert into public.tasks(id,user_id,title,status,priority,created_at,updated_at) values(again,one,'Weekly','todo','low',1,1);
  insert into public.repeat_slots(user_id,task_id,series) values(one,again,'{"cursor":"2027-01-03"}');
  r := public.flow_goals(one,'item',jsonb_build_object('board',k,'item',i->'id','rev',i->'rev','task',again));
  r := public.flow_goals(one,'tick',jsonb_build_object('board',k,'item',i->'id','rev',r#>'{item,rev}'));
  assert pg_temp.done(r)='2 of 4';
  r := public.flow_goals(one,'undo',jsonb_build_object('board',k,'undo',r#>'{board,undo,id}'));
  assert pg_temp.done(r)='1 of 4' and (select status='todo' from public.tasks where id=again), 'Undo of a repeating tick: '||pg_temp.done(r);
  update public.tasks set deleted_at=9,updated_at=updated_at+1 where id=task;
  r := pg_temp.items(one,k)->0;
  assert r->>'finished'='true' and r->>'kind'='tick', 'Removed after it was finished: '||r::text;
  delete from public.tasks where id=task;
  assert pg_temp.done(public.flow_goals(one,'open',jsonb_build_object('board',k)))='1 of 4';

  -- Unknown stays unknown. Steps are one thing each.
  r := public.flow_goals(one,'make',pg_temp.make(hidden,word||' goal',true,pg_temp.part(word||' part',jsonb_build_array(
    jsonb_build_object('title',word||' pages','kind','count','medicine',false,'done',null,'total',null,'steps',null,'task',null),
    jsonb_build_object('title',word||' ship','kind','steps','medicine',false,'done',0,'total',2,
      'steps','[{"title":"built","done":false},{"title":"live","done":false}]'::jsonb,'task',null)))));
  assert pg_temp.done(r)='unknown of unknown' and r#>>'{board,parts,0,progress,total}' is null, 'Empty became a number: '||pg_temp.done(r);
  s := pg_temp.items(one,hidden)->0;
  r := public.flow_goals(one,'count',jsonb_build_object('board',hidden,'item',s->'id','rev',1,'have',15,'total',null));
  assert pg_temp.done(r)='15 of unknown' and r#>>'{board,days,13,finished}'='15', pg_temp.done(r);
  r := public.flow_goals(one,'count',jsonb_build_object('board',hidden,'item',s->'id','rev',2,'have',12,'total',45));
  assert pg_temp.done(r)='12 of 47' and r#>>'{board,days,13,finished}'='12';
  assert public.flow_goals(one,'count',jsonb_build_object('board',hidden,'item',s->'id','rev',3,'have',46,'total',45))->>'error'='validation';
  s := pg_temp.items(one,hidden)->1;
  r := public.flow_goals(one,'tick',jsonb_build_object('board',hidden,'item',s->'id','rev',1,'step',1));
  assert pg_temp.done(r)='13 of 47' and r#>>'{item,steps,1,done}'='true' and r#>>'{item,finished}'='false';
  assert public.flow_goals(one,'tick',jsonb_build_object('board',hidden,'item',s->'id','rev',2,'step',2))->>'error'='validation';

  -- A private goal: its words are in no relation outside the closed schema.
  r := public.flow_goals(one,'edit',jsonb_build_object('board',hidden,'rev',r#>'{board,rev}','means',word));
  assert r#>>'{board,doneMeans}'=word and r#>'{board,goal}'='null', r::text;
  for rel in select format('%I.%I',schemaname,tablename) from pg_tables
    where schemaname not in ('goal_board','pg_catalog','information_schema') and schemaname not like 'pg_t%' loop
    execute format('select count(*) from %s t where to_jsonb(t)::text ilike $1',rel) into n using '%'||word||'%';
    assert n=0, 'A private goal is in '||rel;
  end loop;
  assert (select count(*)=1 from public.goals where user_id=one);

  -- The list names the goal's own row in Goals: only the owner's, only while it is there, never for a private goal.
  select id into again from public.goals where user_id=one;
  i := public.flow_goals(one,'list','{}')->'boards';
  assert jsonb_array_length(i)=2 and i @> jsonb_build_array(jsonb_build_object('id',k,'private',false,'goal',again)), 'The list misses the row in Goals: '||i::text;
  assert i @> jsonb_build_array(jsonb_build_object('id',hidden,'private',true,'goal',null)), 'A private goal names a row: '||i::text;
  assert public.flow_goals(two,'list','{}')='{"boards":[]}', 'Another person got the list';
  assert public.flow_goals(robot,'list','{}')='{"error":"forbidden"}', 'The agent account got the list';
  update public.goals set deleted_at=5 where id=again;
  s := public.flow_goals(one,'list','{}');
  assert jsonb_array_length(s->'boards')=1 and position(again::text in s::text)=0, 'A deleted goal is in the list: '||s::text;
  update public.goals set deleted_at=null,user_id=two where id=again;
  s := public.flow_goals(one,'list','{}');
  assert jsonb_array_length(s->'boards')=1 and position(again::text in s::text)=0, 'The row of another person is in the list: '||s::text;
  assert public.flow_goals(two,'list','{}')='{"boards":[]}';
  update public.goals set user_id=one where id=again;
  assert public.flow_goals(one,'list','{}')->'boards'=i;

  -- Remove and bring back; then a goal undone right after the yes leaves no live row.
  r := public.flow_goals(one,'open',jsonb_build_object('board',k));
  s := public.flow_goals(one,'remove',jsonb_build_object('board',k,'rev',r#>'{board,rev}'));
  assert s->>'gone'=k::text and public.flow_goals(one,'open',jsonb_build_object('board',k))->>'error'='missing';
  assert not exists(select from public.goals where user_id=one and deleted_at is null);
  s := public.flow_goals(one,'undo',jsonb_build_object('board',k,'undo',s#>'{undo,id}'));
  assert pg_temp.done(s)=pg_temp.done(r) and s#>>'{board,title}'='From Goals', s::text;
  k := gen_random_uuid();
  r := public.flow_goals(one,'make',pg_temp.make(k,'Undone',false,pg_temp.part('P',jsonb_build_array(pg_temp.tick('A')))));
  s := public.flow_goals(one,'undo',jsonb_build_object('board',k,'undo',r#>'{board,undo,id}'));
  assert s->>'gone'=k::text and not exists(select from public.goals where title='Undone' and deleted_at is null), s::text;
  assert not exists(select from goal_board.boards where id=k) and not exists(select from goal_board.parts where board_id=k)
    and not exists(select from goal_board.items where board_id=k) and not exists(select from goal_board.log where board_id=k), 'Undo left parts';

  -- 5,000 items: at most 2,000 in one yes and 100 in one answer, and the goal opens within 200 ms.
  k := gen_random_uuid();
  r := public.flow_goals(one,'make',pg_temp.make(k,'Large',true,'[]'));
  assert pg_temp.done(r)='unknown of unknown', 'An empty goal has a number';
  assert public.flow_goals(one,'add',jsonb_build_object('board',k,'batch',gen_random_uuid(),'parts',(select pg_temp.part('Too many',
    jsonb_agg(pg_temp.tick('Lesson '||x))) from generate_series(1,2001) x)))->>'error'='validation';
  for n in 1..5 loop
    r := public.flow_goals(one,'add',jsonb_build_object('board',k,'batch',gen_random_uuid(),'parts',(select jsonb_agg(p) from (
      select pg_temp.part('Part '||n||'.'||y,(select jsonb_agg(pg_temp.tick('Lesson '||x)) from generate_series(1,250) x))->0 as p
      from generate_series(1,4) y) q)));
  end loop;
  assert pg_temp.done(r)='unknown of 5000', r->>'error';
  assert public.flow_goals(one,'add',jsonb_build_object('board',k,'batch',gen_random_uuid(),
    'parts',pg_temp.part('Full',jsonb_build_array(pg_temp.tick('One more')))))->>'error'='conflict';
  update goal_board.items set done=1,days='{"2027-01-01":1}' where board_id=k and pos%2=0;
  analyze goal_board.items;
  for n in 1..5 loop
    started := clock_timestamp();
    r := public.flow_goals(one,'open',jsonb_build_object('board',k));
    spent := clock_timestamp()-started;
    best := least(best,spent);
  end loop;
  raise notice 'Opened 5,000 items in %',best;
  assert best<interval '200 ms', 'Opening 5,000 items took '||best;
  assert not r->'board' ? 'items' and length(r::text)<20000, 'The goal brings its items along';
  s := public.flow_goals(one,'items',jsonb_build_object('board',k,'part',r#>'{board,parts,0,id}'));
  assert jsonb_array_length(s->'items')=100 and s->>'more'='100', 'A page has '||jsonb_array_length(s->'items');
  s := public.flow_goals(one,'items',jsonb_build_object('board',k,'part',r#>'{board,parts,0,id}','after','200'));
  assert jsonb_array_length(s->'items')=50 and s->'more'='null';

  -- The account goes, and only its rows.
  r := public.flow_goals(two,'make',pg_temp.make(gen_random_uuid(),'Kept',true,pg_temp.part('P',jsonb_build_array(pg_temp.tick('A',foreign_task)))));
  assert pg_temp.done(r)='unknown of 1', r::text;
  insert into goal_board.claims(owner_id,board_id,item_id,agent,proof)
    select owner_id,board_id,id,'Agent','Proof' from goal_board.items where owner_id=one limit 1;
  insert into goal_board.grants(owner_id,board_id,agent) select owner_id,id,'Agent' from goal_board.boards where owner_id=one;
  set local role project_admin;
  delete from auth.users where id=one;
  reset role;
  for relation in select oid from pg_class where relnamespace='goal_board'::regnamespace and relkind='r' loop
    execute format('select count(*) from %s where owner_id=$1',relation) into n using one;
    assert n=0, 'Rows left in '||relation;
  end loop;
  assert pg_temp.done(public.flow_goals(two,'open',jsonb_build_object('board',r#>'{board,id}')))='unknown of 1';
end $$;
rollback;
