begin;
select set_config('test.owner', :'owner_id',true),set_config('test.other', :'other_id',true);
set local role project_admin;
do $$
declare
 u uuid:=current_setting('test.owner');
 b uuid:=current_setting('test.other');
 srv uuid:='00000000-0000-0000-0000-000000000000';
 t bigint:=public.reach_ms(clock_timestamp());
 f jsonb:=jsonb_build_object('now',t);
 l uuid; j1 uuid; j2 uuid; j3 uuid; j4 uuid; out jsonb; k text; n integer;
begin
 update auth.users set email_verified=true where id in (u,b);
 insert into account_gate(user_id,approval_status,is_active,created_at,updated_at) values(u,'approved',true,t,t),(b,'approved',true,t,t)
  on conflict(user_id) do update set approval_status='approved',is_active=true,deleted_at=null;
 delete from agent_links where user_id in (u,b);
 delete from harness_runs where user_id in (u,b);
 delete from coach_outreach where user_id in (u,b);
 insert into outreach_settings(user_id,timezone,created_at,updated_at) values(u,'UTC',t,t)
  on conflict(user_id) do update set timezone='UTC',paused_until=null;
 assert agent_next(u,'read','{}')->'items'='[]', 'starts empty';
 l:=(agent_link(u,null,'register','{"digest":"next","program":"Codex","rights":[],"expires":"2099-01-01"}')->>'id')::uuid;
 j1:=(agent_link(u,null,'send',jsonb_build_object('id',l,'words','Plan the trip'))->>'job')::uuid;
 j2:=(agent_link(u,null,'send',jsonb_build_object('id',l,'words','Read the news'))->>'job')::uuid;
 j3:=(agent_link(u,null,'send',jsonb_build_object('id',l,'words','Book the dentist'))->>'job')::uuid;
 perform agent_link(null,'next','taken',jsonb_build_object('job',x)) from unnest(array[j1,j2,j3]) x;
 assert agent_next(u,'read','{}')->'items'='[]', 'work that only began says nothing';
 perform agent_link(null,'next','done',jsonb_build_object('job',j2,'words','Three stories'));
 -- A result can wait, so nothing is announced.
 assert agent_next(srv,'tick',f)->>'failed'='0';
 assert not exists(select from coach_outreach where user_id=u), 'a result was announced';
 perform agent_link(null,'next','asks',jsonb_build_object('job',j1,'words','Which day?'));
 perform agent_link(null,'next','done',jsonb_build_object('job',j3,'words','Sorry, I can’t make phone calls.'));
 out:=agent_next(u,'read','{}');
 assert (select jsonb_object_agg(x->>'about',x->>'kind') from jsonb_array_elements(out->'items') x)
   ='{"Plan the trip":"question","Read the news":"result","Book the dentist":"stuck"}', out::text;
 assert agent_next(b,'read','{}')->'items'='[]', 'another person sees nothing';
 -- In the quiet hours, in a pause, nothing is queued. Then two need the person, and one notice goes, once.
 update outreach_settings set quiet_from=((to_timestamp(t/1000.0) at time zone 'UTC')-interval '1 hour')::time,
   quiet_to=((to_timestamp(t/1000.0) at time zone 'UTC')+interval '1 hour')::time where user_id=u;
 perform agent_next(srv,'tick',f);
 assert not exists(select from coach_outreach where user_id=u), 'queued in the quiet hours';
 assert (agent_next(u,'read','{}')->>'quiet')::boolean;
 update outreach_settings set quiet_from=((to_timestamp(t/1000.0) at time zone 'UTC')+interval '3 hours')::time,
   quiet_to=((to_timestamp(t/1000.0) at time zone 'UTC')+interval '4 hours')::time,paused_until=t+1000 where user_id=u;
 perform agent_next(srv,'tick',f);
 assert not exists(select from coach_outreach where user_id=u), 'queued in a pause';
 update outreach_settings set paused_until=null where user_id=u;
 perform agent_next(srv,'tick',f); perform agent_next(srv,'tick',f);
 select count(*) into n from coach_outreach where user_id=u and once_key like 'agentnext:%';
 assert n=1, 'notices: '||n;
 -- One more question while that notice still waits: no second notice.
 j4:=(agent_link(u,null,'send',jsonb_build_object('id',l,'words','Pack the bag'))->>'job')::uuid;
 perform agent_link(null,'next','taken',jsonb_build_object('job',j4));
 perform agent_link(null,'next','asks',jsonb_build_object('job',j4,'words','Which bag?'));
 perform agent_next(srv,'tick',jsonb_build_object('now',t+1000));
 assert (select count(*)=1 from coach_outreach where user_id=u and once_key like 'agentnext:%'), 'a second notice';
 perform agent_link(u,null,'reply',jsonb_build_object('id',l,'job',j4,'question',(select id from agent_letters where job=j4 and kind='asks'),'words','Blue'));
 assert not exists(select from coach_outreach where user_id=u and body ~ 'day|dentist'), 'words of an agent in a notice';
 -- The coach's own clock holds it in the quiet hours and lets it go after them.
 update outreach_settings set quiet_from=((to_timestamp(t/1000.0) at time zone 'UTC')-interval '1 hour')::time,
   quiet_to=((to_timestamp(t/1000.0) at time zone 'UTC')+interval '1 hour')::time where user_id=u;
 perform reach_person(u,t+60000);
 assert (select state='waiting' from coach_outreach where user_id=u and once_key like 'agentnext:%'), 'sent in the quiet hours';
 -- Later and back. A question does not end by looking at it.
 select x->>'key' into k from jsonb_array_elements(out->'items') x where x->>'kind'='question';
 assert agent_next(u,'seen',jsonb_build_object('key',k))->>'error'='missing';
 assert agent_next(b,'later',jsonb_build_object('key',k))->>'error'='missing';
 out:=agent_next(u,'later',jsonb_build_object('key',k));
 assert jsonb_array_length(out->'items')=2 and out->>'later'='1';
 assert (select later between t+14000000 and t+110000000 from agent_next_marks where user_id=u and key=k), 'not the next morning';
 assert jsonb_array_length(agent_next(u,'undo',jsonb_build_object('key',k))->'items')=3;
 select x->>'key' into k from jsonb_array_elements(out->'items') x where x->>'kind'='stuck';
 assert jsonb_array_length(agent_next(u,'seen',jsonb_build_object('key',k))->'items')=2;
 -- Answered in time: the held notice never goes.
 perform agent_link(u,null,'reply',jsonb_build_object('id',l,'job',j1,'question',(select id from agent_letters where job=j1 and kind='asks'),'words','Monday'));
 perform agent_next(srv,'tick',f);
 update outreach_settings set quiet_from='00:00',quiet_to='00:01' where user_id=u;
 perform reach_person(u,t+120000);
 assert not exists(select from coach_outreach where user_id=u and once_key like 'agentnext:%' and state='sent'), 'a notice about nothing';
 -- Old news comes together and is put away together.
 update agent_letters set sent=sent-interval '2 days' where job=j2;
 update agent_next_days set upto=t-5*86400000 where user_id=u;
 out:=agent_next(u,'read','{}');
 assert jsonb_array_length(out->'items')=1 and (out->'items'->0->>'at')::bigint < (out->>'cut')::bigint;
 assert agent_next(u,'day',jsonb_build_object('cut',out->'cut'))->'items'='[]';
 -- A workflow step that waits for a yes is one thing, not also a job of Work together. A finished run is one result.
 if to_regclass('public.workflow_steps') is not null then
  insert into crew_people(uid) values(u) on conflict do nothing;
  insert into crew_agents(id,uid,name,kind,digest,delegate) values(l,u,'Fern','outside','next-fern',false);
  insert into crew_tasks(id,uid,worker,path,brief,state,due) values(j1,u,l,array[l],'{"goal":"Read the list"}','review',now()+interval '1 hour');
  insert into workflows(user_id,id,name,steps,tap) values(u,l,'Garden','[{}]',l);
  insert into workflow_runs(user_id,id,workflow,name) values(u,j2,l,'Garden');
  insert into workflow_steps(user_id,run,n,words,agent,agent_name,cents,ask,state,task) values(u,j2,1,'Read the list',l,'Fern',0,true,'yes',j1);
  select jsonb_agg(x-'key'-'at'-'id') into out from jsonb_array_elements(agent_next(u,'read','{}')->'items') x;
  assert out='[{"source":"flow","kind":"yes","who":"Fern","about":"Garden","words":"The next step is ready: Read the list"}]', out::text;
  update crew_tasks set state='completed',answer='Six seeds' where id=j1;
  update workflow_steps set state='done',answer='Six seeds' where run=j2;
  update workflow_runs set state='done',ended_at=now() where id=j2;
  select jsonb_agg(x-'key'-'at'-'id') into out from jsonb_array_elements(agent_next(u,'read','{}')->'items') x;
  assert out='[{"source":"flow","kind":"result","who":"Your workflow","about":"Garden","words":"Six seeds"}]', out::text;
 end if;
 assert agent_next(u,'nonsense','{}')->>'error'='validation';
 assert not has_function_privilege('authenticated','public.agent_next(uuid,text,jsonb)','execute');
 assert not has_table_privilege('authenticated','public.agent_next_marks','select');
end $$;
rollback;
