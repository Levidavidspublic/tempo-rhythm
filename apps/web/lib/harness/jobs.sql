-- Run on a disposable database after the migrations. Keep rows for a separate readback.
insert into auth.users(id,email,email_verified) values
 ('00000000-0000-4000-8000-00000000000a','a-jobs@example.invalid',true),
 ('00000000-0000-4000-8000-00000000000b','b-jobs@example.invalid',true);
insert into public.account_gate(user_id,approval_status,created_at,updated_at)
 select id,'approved',1,1 from auth.users where email like '%-jobs@example.invalid' on conflict(user_id) do update set approval_status='approved';

do $$
declare
 scheduler uuid := '00000000-0000-0000-0000-000000000000';
 owner_a uuid := '00000000-0000-4000-8000-00000000000a';
 owner_b uuid := '00000000-0000-4000-8000-00000000000b';
 r jsonb;
 w jsonb;
 old jsonb;
begin
 assert public.flow_jobs(owner_a,'start','{"goal":"test","plan":[]}')->>'error' = 'validation';
 assert public.flow_jobs(owner_a,'start','{"goal":"crafted","plan":["Search the web for current listings"]}')->>'error' = 'validation';
 assert public.flow_jobs(owner_a,'start','{"goal":"crafted","plan":[{"text":"Draft two small actions"}]}')->>'error' = 'validation';
 assert public.flow_jobs(owner_a,'start','{"goal":"crafted","plan":[{"action":"web","text":"Draft two small actions"}]}')->>'error' = 'validation';
 assert public.flow_jobs(owner_a,'start','{"goal":"crafted","plan":[{"action":"actions","text":"Search the web"}]}')->>'error' = 'validation';
 assert public.jobs_base(owner_a,'start','{"goal":"crafted","plan":["Search the web"]}')->>'error' = 'validation';
 assert not exists(select from public.harness_runs where goal='crafted');
 r := public.flow_jobs(owner_a,'start','{"goal":"Draft a page","plan":[{"action":"lookup","text":"Look for useful details in your chats and sources"},{"action":"actions","text":"Draft two small actions"}]}')->'run';
 assert r->>'status' = 'waiting';
 assert r#>>'{plan,1,action}' = 'actions';
 assert public.flow_jobs(owner_a,'get',r)#>>'{steps,1,instruction}' = 'Draft two small actions';
 begin
   update public.harness_runs set plan='["Search the web"]' where id=(r->>'id')::uuid;
   raise exception 'invalid plan was stored';
 exception when invalid_parameter_value then null;
 end;
 assert jsonb_array_length(public.flow_jobs(owner_a,'get',r)->'steps') = 2;
 assert public.flow_jobs(owner_a,'start','{"goal":"test","plan":["1","2","3","4","5","6"]}')->>'error' = 'validation';
 assert public.flow_jobs(owner_a,'start',jsonb_build_object('goal','Too many',
   'plan',(r->'plan') || (r->'plan') || (r->'plan')))->>'error' = 'validation';
 begin
   update public.harness_steps set action_id='web' where run_id=(r->>'id')::uuid;
   raise exception 'invalid action was stored';
 exception when invalid_parameter_value then null;
 end;
 assert public.flow_jobs(scheduler,'_claim','{"now":1}')->'work' = '[]'::jsonb;
 assert public.flow_jobs(owner_a,'resume',r)->>'error' = 'conflict';
 assert public.flow_jobs(owner_b,'get',r)->>'error' = 'missing';
 assert public.flow_jobs(owner_b,'approve',r)->>'error' = 'missing';
 old := public.flow_jobs(owner_a,'start','{"goal":"Later","plan":[{"action":"lookup","text":"Look for useful details in your chats and sources"}]}')->'run';
 old := public.flow_jobs(owner_a,'stop',old)->'run';
 assert old->>'status' = 'stopped';
 assert public.flow_jobs(scheduler,'_claim','{"now":1}')->'work' = '[]'::jsonb;
 assert public.flow_jobs(owner_a,'resume',old)->'run'->>'status' = 'waiting';
 old := r;
 r := public.flow_jobs(owner_a,'approve',r)->'run';
 assert public.flow_jobs(owner_a,'stop',old)->>'error' = 'stale';
 w := public.flow_jobs(scheduler,'_claim','{"now":2}')#>'{work,0}';
 assert public.flow_jobs(scheduler,'_claim','{"now":2}')->'work' = '[]'::jsonb;
 r := public.flow_jobs(owner_a,'_save',w || '{"result":"Outline"}')->'run';
 assert r->>'completed' = '1';
 old := public.flow_jobs(scheduler,'_claim','{"now":3}')#>'{work,0}';
 r := public.flow_jobs(owner_a,'stop',r)->'run';
 assert public.flow_jobs(scheduler,'_claim','{"now":4}')->'work' = '[]'::jsonb;
 r := public.flow_jobs(owner_a,'resume',r)->'run';
 w := public.flow_jobs(scheduler,'_claim','{"now":5}')#>'{work,0}';
 assert w->'results' = '["Outline"]'::jsonb;
 -- Expired work can be reclaimed after a worker crash. The old response no longer owns the step.
 update public.harness_runs set lease_until=clock_timestamp()-interval '1 second' where id=(r->>'id')::uuid;
 assert public.flow_jobs(scheduler,'_claim','{"now":5}')->'work' = '[]'::jsonb;
 assert public.flow_jobs(owner_a,'_save',old)->>'error' = 'stale';
 old := w;
 w := public.flow_jobs(scheduler,'_claim','{"now":6}')#>'{work,0}';
 assert w->'results' = '["Outline"]'::jsonb;
 assert public.flow_jobs(owner_a,'_save',old)->>'error' = 'stale';
 w := w || '{"result":"Draft","body":"Checked draft"}';
 r := public.flow_jobs(owner_a,'_save',w)->'run';
 assert r->>'status' = 'running' and r->>'completed' = '2';
 assert not exists(select from public.flow_proposals where user_id=owner_a);
 assert public.flow_jobs(scheduler,'_claim','{"now":7}')->'work' = '[]'::jsonb;
 old := public.flow_jobs(owner_a,'get',r)->'steps';
 assert old#>>'{1,result}' = 'Draft';
 r := public.flow_jobs(owner_a,'_pause',w || '{"reason":"The draft needs more detail."}')->'run';
 assert r->>'status' = 'paused' and r->>'pauseReason' = 'The draft needs more detail.';
 r := public.flow_jobs(owner_a,'resume',r)->'run';
 assert r->>'pauseReason' is null;
 assert public.flow_jobs(owner_a,'_finish',w)->>'error' = 'stale';
 w := public.flow_jobs(scheduler,'_claim','{"now":8}')#>'{work,0}';
 assert w->'results' = '["Outline","Draft"]'::jsonb;
 w := w || '{"body":"Checked draft"}';
 r := public.flow_jobs(owner_a,'_finish',w)->'run';
 assert r->>'status' = 'done';
 assert public.flow_jobs(owner_a,'get',r)->'steps' = old;
 assert public.flow_jobs(owner_a,'_finish',w)->>'error' = 'stale';
 assert public.flow_jobs(owner_a,'_save',w)->>'error' = 'stale';
 assert jsonb_array_length(public.flow_jobs(owner_a,'get',r)->'steps') = 2;
 assert (select count(*) from public.flow_proposals where user_id=owner_a and status='pending') = 1;
 assert not exists(select from public.notes where user_id=owner_a);
 assert public.flow_jobs(owner_b,'list','{}')->'runs' = '[]'::jsonb;
 assert not has_function_privilege('authenticated','public.flow_jobs(uuid,text,jsonb)','execute');
 assert not has_table_privilege('authenticated','public.harness_steps','select');
end $$;

do $$
declare
 a uuid := '00000000-0000-4000-8000-00000000000a';
 b uuid := '00000000-0000-4000-8000-00000000000b';
 r jsonb;
begin
 r := public.flow_jobs(a,'start','{"goal":"Find listings","plan":[{"action":"checklist","text":"Draft a checklist from the details you shared"}],"limitation":"No web access."}')->'run';
 assert r->>'limitation' = 'No web access.';
 assert public.flow_jobs(a,'get',r)#>>'{run,limitation}' = 'No web access.';
 assert public.flow_jobs(b,'get',r)->>'error' = 'missing';
 assert public.flow_jobs(b,'list','{}')->'runs' = '[]'::jsonb;
 r := public.flow_jobs(a,'approve',r)->'run';
 assert public.flow_jobs('00000000-0000-0000-0000-000000000000','_claim','{"now":9}')#>>'{work,0,limitation}' = 'No web access.';
end $$;
