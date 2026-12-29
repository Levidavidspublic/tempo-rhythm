begin;
insert into auth.users(email,email_verified) values ('river-link@example.invalid',true),('dune-link@example.invalid',true);
update public.account_gate set approval_status='approved',is_active=true where user_id in
 (select id from auth.users where email in ('river-link@example.invalid','dune-link@example.invalid'));
do $$
declare
 river uuid := (select id from auth.users where email='river-link@example.invalid');
 dune uuid := (select id from auth.users where email='dune-link@example.invalid');
 link_id uuid;
 task_id uuid;
 opts jsonb := jsonb_build_object('expires',now()+interval '1 day','program','Example','digest','fixture','rights',array['read','propose','change']);
begin
 link_id:=(public.agent_link(river,null,'register',opts)->>'id')::uuid;
 assert link_id is not null;
 assert public.agent_link(dune,null,'list','{}')->'links'='[]'::jsonb;
 assert public.agent_link(dune,null,'stop',jsonb_build_object('id',link_id))->>'status'='404';
 assert public.agent_link(null,'fixture','approve','{}')->>'status'='403';
 assert public.agent_link(null,'fixture','change','{"words":"Blue kite"}')->>'id' is not null;
 assert public.agent_link(null,'fixture','read','{}')->'tasks'->0->>'title'='Blue kite';
 assert not exists(select from public.tasks where user_id=dune and title='Blue kite');
 task_id:=(public.agent_link(river,null,'send',jsonb_build_object('id',link_id,'words','Keep  spaces '))->>'job')::uuid;
 assert public.agent_link(null,'fixture','inbox','{}')->'letters'->0->>'words'='Keep  spaces ';
 assert public.agent_link(null,'fixture','done',jsonb_build_object('job',task_id))->>'status'='409';
 assert public.agent_link(null,'fixture','taken',jsonb_build_object('job',task_id))->>'job'=task_id::text;
 assert public.agent_link(river,null,'test',jsonb_build_object('id',link_id))->>'polled' is not null;
 assert public.agent_link(null,'fixture','working',jsonb_build_object('job',task_id,'words','Checking'))->>'job'=task_id::text;
 assert public.agent_link(null,'fixture','asks',jsonb_build_object('job',task_id,'words','Which day?'))->>'job'=task_id::text;
 assert public.agent_link(river,null,'reply',jsonb_build_object('id',link_id,'job',task_id,'words','Monday'))->>'job'=task_id::text;
 assert public.agent_link(null,'fixture','done',jsonb_build_object('job',task_id,'words','Monday'))->>'job'=task_id::text;
 assert public.agent_link(null,'fixture','inbox','{}')->'letters'='[]'::jsonb;
 perform public.agent_link(dune,null,'register',opts||'{"digest":"visitor","rights":["read"]}');
 assert public.agent_link(null,'visitor','change','{"words":"Blocked"}')->>'status'='403';
 assert public.agent_link(null,'visitor','read','{}')->'tasks'='[]'::jsonb;
 update public.agent_links set expires=now()-interval '1 minute' where user_id=dune;
 assert public.agent_link(null,'visitor','inbox','{}')->>'status'='401';
 perform public.agent_link(river,null,'stop',jsonb_build_object('id',link_id));
 assert public.agent_link(null,'fixture','read','{}')->>'status'='401';
end $$;
rollback;
