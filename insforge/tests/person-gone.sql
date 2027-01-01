-- Run after all migrations using scripts/insforge-local/run.sh. The signup
-- trigger fills account_gate and profiles. Everything rolls back together.
begin;

create temporary table person_links as
select c.conrelid::regclass as relation, a.attname as col, c.confdeltype as action,
       cardinality(c.conkey) as width, null::jsonb as expected
from pg_constraint c
join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
where c.contype='f' and c.confrelid='auth.users'::regclass;

-- Public ownership must also work through indirect cascades. Include tables
-- even when no FK declares how their user_id is meant to be cleaned up.
insert into person_links(relation,col,action,width)
select c.oid::regclass,a.attname,'c',1
from pg_class c join pg_attribute a on a.attrelid=c.oid
where c.relnamespace='public'::regnamespace and c.relkind in ('r','p')
  and a.attname='user_id' and not a.attisdropped
  -- The retirement queue survives deletion. Check both owners separately below.
  and c.relname not in ('executor_retired','executor_retired_undo')
  and not exists (select from person_links l where l.relation=c.oid and l.col=a.attname);

insert into person_links(relation,col,action,width)
select conrelid::regclass,'uid',confdeltype,cardinality(conkey) from pg_constraint
where contype='f' and confrelid='public.crew_people'::regclass;

-- These server-only revokes must survive even a successful cascade.
create function pg_temp.check_direct_deletes(person uuid) returns void language plpgsql as $$
declare
  child text;
begin
  set local role project_admin;
  foreach child in array array[
    'voice_leases','mcp_tokens','connections','connection_secrets','connection_limits',
    'oauth_pending','connection_calls','day_plans','time_blocks','chat_requests',
    'coach_proposals','page_proposals','nags','coach_settings','coach_web_searches'
  ] loop
    begin
      execute format('delete from public.%I where user_id=$1',child) using person;
      raise exception 'Direct project_admin delete allowed on %',child;
    exception when insufficient_privilege then null;
    end;
  end loop;
  reset role;
end $$;

do $$
declare
  gone uuid := gen_random_uuid();
  kept uuid := gen_random_uuid();
  u uuid;
  client uuid;
  conn uuid;
  note uuid;
  receipt uuid;
  habit uuid;
  chat uuid;
  upload uuid;
  space_id uuid;
  msg uuid;
  task uuid;
  scheduled uuid;
  review jsonb;
  job uuid;
  link record;
  actual jsonb;
  imported uuid;
  live name;
  aside record;
  cols text;
  n_gone int;
  n_kept int;
  retired record;
  queued jsonb;
begin
  insert into public.oauth_clients(issuer,redirect_uri,client_id,key_version,token_endpoint_auth_method,
    authorization_endpoint,token_endpoint,code_challenge_s256,created_at,updated_at)
    values ('https://app.invalid','https://app.invalid/callback','fixture',1,'none',
      'https://app.invalid/auth','https://app.invalid/token',true,1,1) returning id into client;

  foreach u in array array[gone,kept] loop
    insert into auth.users(id,email) values(u,u||'@example.invalid');
    insert into public.subscription_states(user_id,plan,billing_cycle,status,trial_used,created_at,updated_at)
      values(u,'none','none','inactive',false,1,1);
    insert into public.task_repeat_cfgs(user_id,repeat_cycle,repeat_every,weekdays,skip_overdue,
      wait_for_completion,repeat_from_completion_date,is_paused,created_at,updated_at)
      values(u,'DAILY',1,'{}',false,false,false,false,1,1);
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
      values(u,'Task','todo','low',1,1) returning id into task;
    insert into public.notes(user_id,title,body,created_at,updated_at)
      values(u,'Note','x',1,1) returning id into note;
    -- Exercise the history trigger for each owner before comparing the cascade.
    update public.notes set body='revised' where id=note and user_id=u;
    insert into public.imported_history(user_id,note_id,edits) values(u,note,'[]');
    insert into public.quiet_times(user_id,edge,rules) values(u,'00:00','[]');
    insert into private_pages.moved(owner_id,id) values(u,gen_random_uuid());
    insert into goal_board.boards(owner_id,id,kind,title) values(u,gen_random_uuid(),'area','Area');
    insert into private_pages.entries(owner_id,id,kind,day,title,body,tags) values(u,gen_random_uuid(),'page',current_date,'Title','Body','');
    insert into public.page_tasks(user_id,note_id,block_id,task_id,source,start_pos)
      values(u,note,'block',task,'x',1);
    insert into public.note_blocks(user_id,note_id,type,position,block_id,v,data,created_at,updated_at)
      values(u,note,'task',0,'block',1,'{}',1,1);
    insert into public.page_operations(user_id,note_id,request_id,request_digest,kind,source,result,
      affects_body,base_revision,result_revision,base_body_digest,result_body_digest,delta,
      applied_at_ms,undo_until_ms,metadata_expires_at_ms,created_at,updated_at)
      values(u,note,'req_01JQ8Z3K4M5N6P7Q8R9S0T1V2W',repeat('a',64),'save','ui','applied',true,
        0,1,repeat('b',64),repeat('c',64),'[{"startUtf16":0,"removedLengthUtf16":0,"insertedLengthUtf16":1}]',
        1000,301000,172801000,1000,1000) returning id into receipt;
    insert into public.page_operation_payloads(user_id,note_id,operation_id,undo_until_ms,cleanup_due_at_ms,
      payload,created_at,updated_at) values(u,note,receipt,301000,601000,
      '{"state":"available","splices":[{"startUtf16":0,"removedText":"","insertedText":"x"}]}',1000,1000);
    insert into public.templates(user_id,name,period_type,body,created_at,updated_at) values(u,'T','daily','x',1,1);
    insert into public.habits(user_id,name,cadence,created_at,updated_at)
      values(u,'Habit','daily',1,1) returning id into habit;
    insert into public.habit_check_ins(user_id,habit_id,local_date,checked_at,source,created_at,updated_at)
      values(u,habit,current_date,1,'today',1,1);
    insert into public.goals(user_id,title,created_at,updated_at) values(u,'Goal',1,1);
    insert into public.calendar_events(user_id,title,starts_at_ms,created_at,updated_at) values(u,'Event',1,1,1);
    insert into public.focus_blocks(user_id,started_at_ms,duration_ms,created_at,updated_at) values(u,1,1000,1,1);
    insert into public.conversations(user_id,created_at,updated_at) values(u,1,1) returning id into chat;
    insert into public.sources(user_id,conversation_id,name,kind,size_bytes,status,chunk_count,created_at)
      values(u,chat,'fixture.txt','text',1,'ready',1,1) returning id into upload;
    insert into public.source_chunks(user_id,source_id,ord,content) values(u,upload,0,'x');
    insert into public.source_links(user_id,conversation_id,source_id,url,status,created_at)
      values(u,chat,upload,'https://example.invalid/fixture','ready',1);
    -- Unattached uploads and failed links cannot rely on a chat cascade.
    insert into public.sources(user_id,name,kind,size_bytes,status,created_at)
      values(u,'other.txt','text',1,'not_read',1);
    insert into public.source_links(user_id,url,status,error_code,created_at)
      values(u,'https://example.invalid/other','failed','fixture',1);
    insert into public.rooms(user_id,title) values(u,'Room') returning id into space_id;
    insert into public.room_agents(user_id,room_id,handle,display_name,kind)
      values(u,space_id,'scribe','Scribe','builtin');
    insert into public.room_messages(user_id,room_id,sender_kind,body)
      values(u,space_id,'human','Hello') returning id into msg;
    insert into public.room_rules(user_id,room_id,from_handle,to_handle,verbs)
      values(u,space_id,'*','scribe','{chat}');
    insert into public.room_briefs(user_id,room_id,purpose) values(u,space_id,'Plan');
    insert into public.room_approvals(user_id,room_id,message_id,reason) values(u,space_id,msg,'send');
    insert into public.messages(user_id,conversation_id,role,created_at,updated_at) values(u,chat,'user',1,1);
    insert into public.memories(user_id,content,sector,salience,decay_rate,last_accessed,access_count,created_at,updated_at)
      values(u,'Memory','general',1,0,1,1,1,1);
    insert into public.voice_leases(user_id,conversation_id,client_key,language,started_at,last_renewal_at,
      date_key,utc_date_key,created_at,updated_at) values(u,chat,'fixture1','en',1,1,current_date,current_date,1,1);
    insert into public.user_preferences(user_id,time_zone) values(u,'UTC');
    insert into public.notifications(user_id,title,body,kind,created_at,updated_at) values(u,'Title','x','system',1,1);
    insert into public.mcp_tokens(user_id,name,token_hash,prefix,created_at,updated_at)
      values(u,'Fixture',repeat(md5(u::text),2),'tmcp_abc',1,1);
    insert into public.connections(user_id,provider,status,mcp_url,issuer,client_row_id,connected_at,created_at,updated_at)
      values(u,'executor','connected','https://app.invalid/mcp','https://app.invalid',client,1,1,1) returning id into conn;
    insert into public.tempo_account_grants(user_id,id,access_token_cipher)
      values(u,gen_random_uuid(),'management-'||u);
    insert into public.connection_secrets(user_id,connection_id,access_token_cipher,key_version,created_at,updated_at)
      values(u,conn,'fixture-'||u,1,1,1);
    insert into public.connection_limits(user_id,created_at,updated_at) values(u,1,1);
    insert into public.connection_calls(user_id,connection_id,kind,outcome,created_at,updated_at)
      values(u,conn,'tool_call','ok',1,1);
    insert into public.oauth_pending(user_id,provider,state_hash,code_verifier_cipher,key_version,issuer,
      resource,redirect_uri,client_row_id,return_to,expires_at,created_at,updated_at)
      values(u,'executor',repeat(md5(u::text),2),'fixture',1,'https://app.invalid',
        'https://app.invalid/mcp','https://app.invalid/callback',client,'settings',10,1,1);
    if to_regclass('public.offline_receipts') is not null then
      insert into public.offline_receipts(user_id,token) values(u,gen_random_uuid());
    end if;
    if to_regclass('public.private_journal') is not null then
      insert into public.private_journal(user_id,kind,day,words) values(u,'day',current_date,'{}');
    end if;
    if to_regclass('public.part_controls') is not null then
      insert into public.part_controls(user_id) values(u);
    end if;
    if to_regclass('public.part_roadmap') is not null then
      insert into public.part_roadmap(user_id,kind,content) values(u,'path','{}');
    end if;
    if to_regclass('public.repeat_slots') is not null then
      insert into public.repeat_slots(user_id,task_id) values(u,task);
    end if;
    insert into public.day_plans(user_id,local_date,status,created_at,updated_at) values(u,current_date,'draft',1,1);
    scheduled := gen_random_uuid();
    if to_regclass('public.calendar_pairs') is not null then
      review := public.calendar_check(u,'block:'||scheduled,0,300000);
      perform public.calendar_check(u,'block:'||scheduled,0,300000,review#>'{overlap,hits}');
    end if;
    if to_regclass('public.work_hours') is not null then
      perform public.flow_today(u,'work_hours','{"start":"09:00","end":"17:00"}');
    end if;
    insert into public.time_blocks(id,user_id,local_date,title,start_minute,duration_minutes,starts_at_ms,ends_at_ms,
      kind,status,source,created_at,updated_at) values(scheduled,u,current_date,'Block',0,5,0,300000,'focus','planned','user',1,1);
    insert into public.chat_requests(user_id,conversation_id,request_key,payload_digest,sequence,status,
      agent_prompt_message_id,generation_epoch,created_at,updated_at) values(u,chat,'req',repeat('a',64),0,'queued','p',0,1,1);
    insert into public.coach_proposals(user_id,task_ids,ten_second_action,realism,created_at,updated_at)
      values(u,array[task],'Start','{"ok":true,"totalMinutes":1,"availableMinutes":5,"note":""}',1,1);
    insert into public.page_proposals(user_id,kind,schema_version,note_id,local_date,conversation_id,
      source_request_key,proposal_revision,expected_page_revision,block_id,status,proposal_expires_at_ms,
      cleanup_due_at_ms,metadata_expires_at_ms,payload,created_at,updated_at)
      values(u,'add_task_to_today',1,note,current_date,chat,'req',0,0,'blk_01JQ8Z3K4M5N6P7Q8R9S0T1V2W',
        'pending',86400001,86400002,172800001,'{"state":"available","task":{"title":"Task","durationMin":15}}',1,1);
    insert into public.nags(user_id,label,created_at,updated_at) values(u,'Reminder',1,1);
    insert into public.coach_settings(user_id,created_at,updated_at) values(u,1,1);
    insert into public.coach_web_searches(user_id,utc_date_key,created_at,updated_at) values(u,current_date,1,1);
    insert into public.flow_items(id,user_id,kind,title,body,enabled,created_at,updated_at)
      values(gen_random_uuid(),u,'card','Title','x',true,1,1);
    insert into public.connect_skills(user_id,name,description,body) values(u,'Skill','Description','x');
    insert into public.ai_usage(user_id,provider,model) values(u,'fixture','fixture');
    insert into public.ai_own_limits(user_id,day_cents) values(u,10);
    insert into public.answer_choices(user_id,job,model) values(u,'chat','quick');
    insert into public.ai_keys(id,user_id,provider,label,base_url,model_list,secret_hint)
      values(gen_random_uuid(),u,'fixture','Label','https://app.invalid','["fixture"]','test');
    insert into public.flow_proposals(user_id,kind,title,payload,confidence,from_area,created_at,updated_at)
      values(u,'task','Task','{}',1,'coach',1,1);
    if to_regclass('public.life_domains') is not null then
      insert into public.life_domains(user_id,revision,choices)
        values(u,1,'{"domains":[{"name":"Kites","id":"one"}],"assigned":{"task:paper":"one"}}');
    end if;
    insert into public.today_fresh(user_id,local_date,until_ms,previous) values(u,current_date,2,'{}');
    insert into public.outreach_settings(user_id,created_at,updated_at) values(u,1,1);
    insert into public.coach_outreach(user_id,kind,due_at,body,once_key,created_at,updated_at)
      values(u,'morning',1,'Hi','once',1,1);
    insert into public.part_reminders(user_id,step,channel,follow,changed) values(u,'Open notebook','app','stop',1);
    insert into public.part_reminder_mail(user_id) values(u);
    insert into public.part_reminder_log(id,user_id,sent,body)
      select id,u,1,'Open notebook' from public.coach_outreach where user_id=u and once_key='once';
    if to_regclass('public.agent_next_marks') is not null then
      insert into public.agent_next_marks(user_id,key,later) values(u,'job:one',1);
      insert into public.agent_next_days(user_id,upto) values(u,1);
    end if;
    insert into public.push_subscriptions(user_id,endpoint,keys,created_at) values(u,'https://app.invalid/'||u,'{}',1);
    insert into public.harness_runs(user_id,goal,plan,created_at,updated_at)
      values(u,'Goal','[{"action":"order","text":"Put the steps in order"}]',1,1) returning id into job;
    insert into public.access_emails(email,state,decided_by,created_at,updated_at)
      values(u||'@decision.invalid','approved',u,1,1);
    -- Agent restrictions on adding connections and keys apply after this insert.
    insert into public.agent_accounts(user_id,password_hash,created_at,updated_at)
      values(u,'scrypt$1$1$1$fixture$fixture',1,1);
    insert into public.ai_holds(user_id,app,day,usd,created_at) values(u,'tempo',current_date,0,1);
    insert into public.update_settings(user_id,created_at,updated_at) values(u,1,1);
    insert into public.jobs_team_plans(user_id,key) values(u,gen_random_uuid());
    insert into public.agent_updates(user_id,who_kind,who_id,who_key,name,kind,run,body,at,once_key,created_at,updated_at)
      values(u,'job',job,'job','Job','start','run','Hi',1,'once',1,1);
    insert into public.connect_jobs(user_id,task_id,connection_id,path,input,state)
      values(u,task,conn,'fixture','{}','waiting');
    insert into public.harness_steps(user_id,run_id,position,action_id,instruction)
      values(u,job,1,'order','Put the steps in order');
    insert into public.habit_entries(user_id,request_id,habit_id,local_date,action,total,prior)
      values(u,gen_random_uuid(),habit,current_date,'add',1,0);
    insert into public.agent_visits(user_id,kind,session_hash,device,started_at,seen_at)
      values(u,'sign-in',repeat('a',64),'fixture',1,1);
    insert into public.agent_tokens(user_id,session_hash,token_key,expires_at)
      values(u,repeat('a',64),'fixture1',2);
    insert into public.crew_people(uid) values(u);
    insert into public.crew_agents(uid,id,name,kind,delegate) values(u,u,'Fern','outside',false);
    insert into public.crew_projects(uid,worker,brief,next_run) values(u,u,'{"project":"Garden"}',now());
    insert into public.crew_tasks(uid,worker,path,brief,due) values(u,u,array[u],'{}',now());
    insert into public.crew_events(uid,action) values(u,'offer');
    insert into public.saved_dashboards(user_id,definition,created_at,updated_at)
      values(u,'{"name":"Garden","purpose":"Plan","layout":"stack","blocks":[{"kind":"number","source":"open","settings":{"limit":5}}]}',1,1);
    insert into public.zone_seen(user_id,zone,seen_at) values(u,'UTC',1);
    insert into public.saved_dashboards(user_id,definition,created_at,updated_at)
      values(u,'{"name":"Week","purpose":"Plan","layout":"list","blocks":[{}]}',1,1);
    with page as (insert into public.workshop_pages(user_id) values(u) returning id)
      insert into public.workshop_links(digest,user_id,page,snapshot,expires)
      select replace(u::text,'-','')||repeat('0',32),u,id,'{}',current_date+1 from page;
    insert into public.part_feedback(id,user_id,report) values(gen_random_uuid(),u,'{}');
    insert into public.part_agenttalk(user_id,body) values(u,'{}');
    insert into public.part_sendtask(user_id,tap,kind,item) values(u,gen_random_uuid(),'task',gen_random_uuid());
    insert into public.part_links(user_id,name,kind,target) values(u,'Tea','task',gen_random_uuid());
    with saved as (insert into public.workflows(user_id,id,name,steps,tap)
        values(u,gen_random_uuid(),'Plan','[{}]',gen_random_uuid()) returning id),
      started as (insert into public.workflow_runs(user_id,id,workflow,name) select u,gen_random_uuid(),id,'Plan' from saved returning id)
      insert into public.workflow_steps(user_id,run,n,words,agent_name,cents,ask) select u,id,1,'Read','Reader',0,false from started;
    insert into public.workflow_events(user_id,workflow,item) select u,id,gen_random_uuid() from public.workflows where user_id=u;
    insert into public.first_words(user_id,version) values(u,'v1');
    insert into public.age_statements(user_id,confirmed_at) values(u,now());
    insert into public.saved_dashboards(user_id,definition,created_at,updated_at)
      values(u,'{"name":"Today","purpose":"Plan","layout":"list","blocks":[{}]}',1,1);
    insert into public.session_handoff(lookup,owner_id,sealed)
      values(repeat(md5(u::text),2),u,repeat('x',40));
    insert into public.coach_receipts(user_id,push_at) values(u,1);
    insert into public.agent_links(user_id,digest,program,rights,expires)
      values(u,u::text,'Fixture','{read}',now()+interval '1 hour');
    insert into public.agent_letters(link,kind,words)
      select id,'send','Fixture' from public.agent_links where user_id=u;
    if to_regclass('public.ways_destinations') is not null then
      insert into public.ways_destinations(user_id,protocol,address,expires)
        values(u,'mcp','https://example.invalid/mcp',now()+interval '1 day');
      insert into public.ways_answers(destination,request_id,words)
        select id,gen_random_uuid(),'Fixture' from public.ways_destinations where user_id=u;
    end if;
    if to_regclass('public.retired_agent_links') is not null then
      insert into public.retired_agent_links(id,user_id,created,digest,program,rights,expires,stopped,polled,seen)
        select id,user_id,created,digest,program,rights,expires,stopped,polled,seen from public.agent_links where user_id=u;
      insert into public.retired_agent_letters select l.* from public.agent_letters l
        join public.agent_links a on l.link=a.id where a.user_id=u;
    end if;
    -- Every set also ships separately. Seed both people for each installed kit.
    insert into public.saved_dashboards(user_id,definition,created_at,updated_at)
      values(u,'{"name":"Day","purpose":"Plan","layout":"list","blocks":[{}]}',1,1);
    if to_regclass('public.part_calendars') is not null then
      insert into public.part_calendars(user_id,settings) values(u,'{}');
      insert into public.search_keeps(user_id,words) values(u,'Sample');
      insert into public.search_recent(user_id,terms) values(u,'{sample}');
      insert into public.message_links(user_id,channel) values(u,'mail');
      insert into public.message_items(user_id,channel,event,body) values(u,'mail',u::text,'Sample');
      insert into public.mind_maps(user_id) values(u);
    end if;
    if to_regclass('public.medtimes') is not null then
      insert into public.medtimes(user_id,label,zone,at_time) values(u,'Sample','UTC','08:00');
      insert into public.medtimes_log(user_id,slot,day,revision,state,stamp)
        select u,id,current_date,revision,'seen',now() from public.medtimes where user_id=u;
      insert into public.start_answers(user_id,sheet) values(u,'{}');
      insert into public.part_skills(user_id) values(u);
      insert into public.play_books(user_id) values(u);
    end if;
    if to_regclass('public.life_rooms') is not null then
      insert into public.life_rooms(person,body) values(u,'{}');
      insert into public.account_preferences(user_id) values(u);
      insert into public.account_profiles(user_id,id,name,word,colour,daily,monthly,paused,empty,version)
        select u,id,'Profile','Work','Pine',1,10,false,'stop',1 from public.ai_keys where user_id=u;
      insert into public.account_rooms(user_id,room,per_job,daily,monthly) values(u,space_id,1,2,3);
      insert into public.account_jobs(user_id,id,room,version) values(u,job,space_id,1);
      insert into public.account_calls(user_id,id,job,account,model,held)
        select u,gen_random_uuid(),job,id,'fixture',1 from public.account_profiles where user_id=u;
      insert into public.ai_ways(user_id) values(u);
      insert into public.ai_calls(user_id,job,link,attempt) values(u,job,gen_random_uuid(),1);
    end if;
    if to_regclass('public.plan_links') is not null then
      insert into public.plan_links(creator,plan,cap,percent,expires) values(u,'essential',1,10,now());
      insert into public.plan_orders(user_id,plan) values(u,'essential');
      insert into public.plan_events(event,purchase,occurred)
        select u::text,id,now() from public.plan_orders where user_id=u;
    end if;
    insert into public.self_imports(id,user_id,created_at) values(gen_random_uuid(),u,1) returning id into imported;
    insert into public.self_words(user_id,meaning,created_at) values(u,'Be kind',1);
    insert into public.self_items(import_id,user_id,kind,ref)
      select imported,u,'word',id from public.self_words where user_id=u;
    insert into public.self_plans(user_id,local_date,memories,skills,proposals,created_at)
      values(u,current_date,'{}','{}','{}',1);
    -- insforge/undo/tasks_due-day.sql writes the chosen days down in a table of its own. A deleted person leaves that too.
    if to_regclass('public.tasks_due_day_undone') is not null then
      insert into public.tasks_due_day_undone(task_id,user_id,due_on,due_at)
        select id,user_id,current_date,1 from public.tasks where user_id=u limit 1;
    end if;
    -- A full rollback keeps additional tables. Seed each retained copy in
    -- parent-first order so it faces the same two-person checks as live data.
    foreach live in array array['self_imports','self_words','self_items','self_plans',
        'rooms','room_agents','room_messages','room_rules','room_briefs','room_approvals',
        'ai_keys','ai_usage','connect_jobs','connect_skills','flow_proposals','today_fresh',
        'outreach_settings','coach_outreach','push_subscriptions','harness_runs','harness_steps',
        'habit_entries','page_tasks','tempo_account_grants']::name[] loop
      for aside in select oid::regclass as relation,oid from pg_class where relnamespace='public'::regnamespace and relkind='r'
          and relname ~ ('^_to_delete_'||live||'(_[0-9]+)?$') loop
        select string_agg(quote_ident(a.attname),',') into cols from pg_attribute a
          where a.attrelid=aside.oid and a.attnum>0 and not a.attisdropped and a.attidentity=''
            and exists(select from pg_attribute b where b.attrelid=format('public.%I',live)::regclass and b.attname=a.attname and not b.attisdropped);
        execute format('insert into %s(%s) select %s from public.%I where user_id=$1',aside.relation,cols,cols,live) using u;
      end loop;
    end loop;
  end loop;

  -- Derive coverage from the catalog, including non-user_id columns. Compare
  -- multisets of complete rows, changing only the declared SET NULL links.
  if not exists (select from person_links) then raise exception 'Missing auth foreign keys'; end if;
  for link in select * from person_links loop
    if link.width <> 1 or link.action not in ('c','n') then
      raise exception 'Unsupported auth link %.%', link.relation, link.col;
    end if;
    execute format('select count(*) filter(where %1$I=$1), count(*) filter(where %1$I=$2),
      jsonb_agg(r order by r) filter(where %1$I is distinct from $1 or $3)
      from (select %1$I, case when %1$I=$1 and $3 then to_jsonb(t)||jsonb_build_object(%2$L,null)
        else to_jsonb(t) end as r from %3$s t) snapshot',link.col,link.col,link.relation)
      into n_gone,n_kept,actual using gone,kept,link.action='n';
    if n_gone=0 or n_kept=0 then raise exception 'Missing fixture for %.%',link.relation,link.col; end if;
    update person_links set expected=actual where relation=link.relation and col=link.col;
  end loop;
  raise notice 'Seeded both people across % account links', (select count(*) from person_links);

  assert (to_regclass('public.executor_retired') is null) <> (to_regclass('public.executor_retired_undo') is null);
  if to_regclass('public.executor_retired_undo') is not null then
    -- While undone, there is no producer. Existing work must stay unchanged.
    insert into public.executor_retired_undo(user_id,sealed) values(gone,'old-a'),(kept,'old-b');
    select jsonb_agg(to_jsonb(r) order by id) into queued from public.executor_retired_undo r;
  else
    assert not exists(select from public.executor_retired where user_id in (gone,kept));
  end if;
  perform pg_temp.check_direct_deletes(kept);
  delete from auth.users where id=gone;
  perform pg_temp.check_direct_deletes(kept);
  if exists(select from auth.users where id=gone) or not exists(select from auth.users where id=kept) then
    raise exception 'Wrong auth users after delete';
  end if;
  for link in select * from person_links loop
    execute format('select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from %s t',link.relation) into actual;
    if actual is distinct from link.expected then
      raise exception 'Unexpected rows after delete in %.%',link.relation,link.col;
    end if;
  end loop;
  if to_regclass('public.plan_events') is not null then
    assert not exists(select from public.plan_events where event=gone::text);
    assert exists(select from public.plan_events where event=kept::text);
  end if;
  if queued is not null then
    assert (select jsonb_agg(to_jsonb(r) order by id) from public.executor_retired_undo r)=queued;
  else
    -- Management access is independent of the MCP token below.
    select * into strict retired from public.executor_retired
      where user_id=gone and sealed='management-'||gone;
    assert retired.tries=0 and retired.created_at>=now() and retired.next_try>=retired.created_at;
    assert (select access_token_cipher='management-'||kept from public.tempo_account_grants where user_id=kept);
    perform public.executor_cleanup('finish',jsonb_build_object('ids',jsonb_build_array(retired.id)));

    -- Exactly one new row, with only the original seal, owner and queue bookkeeping.
    select * into strict retired from public.executor_retired where user_id=gone;
    assert retired.sealed='fixture-'||gone and retired.tries=0 and retired.created_at>=now()
      and retired.next_try>=retired.created_at;
    assert to_jsonb(retired)-array['id','user_id','sealed','created_at','next_try','tries']='{}'::jsonb;
    assert not exists(select from public.executor_retired where user_id=kept);
    assert (select access_token_cipher='fixture-'||kept from public.connection_secrets where user_id=kept);

    perform public.executor_cleanup('finish',jsonb_build_object('ids',jsonb_build_array(retired.id)));
    assert not exists(select from public.executor_retired where user_id=gone);

    -- Replay the same row with a retry scheduled beyond the retention limit.
    insert into public.executor_retired(user_id,sealed,created_at,next_try)
      values(gone,retired.sealed,clock_timestamp()-interval '23 hours',clock_timestamp()+interval '2 hours');
    perform public.executor_cleanup('claim','{}');
    assert exists(select from public.executor_retired where user_id=gone);
    update public.executor_retired set created_at=clock_timestamp()-interval '24 hours' where user_id=gone;
    perform public.executor_cleanup('claim','{}');
    assert not exists(select from public.executor_retired where user_id in (gone,kept)), 'retirement expired';
  end if;
end $$;
rollback;
