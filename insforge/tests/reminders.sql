begin;
select set_config('test.owner', :'owner_id',true),set_config('test.other', :'other_id',true);
set local role project_admin;
do $$
declare
 u uuid:=current_setting('test.owner');
 b uuid:=current_setting('test.other');
 server_id uuid:='00000000-0000-0000-0000-000000000000';
 t bigint:=public.reach_ms((current_date+3+time '12:00') at time zone 'UTC');
 f jsonb:=jsonb_build_object('now',t);
 i uuid;
 k uuid;
begin
 update auth.users set email_verified=true where id in (u,b);
 insert into account_gate(user_id,approval_status,is_active,created_at,updated_at)
 values(u,'approved',true,t,t),(b,'approved',true,t,t)
 on conflict(user_id) do update set approval_status='approved',is_active=true;
 insert into profiles(user_id,onboarded_at,created_at,updated_at) values(u,t,t,t),(b,t,t,t)
 on conflict(user_id) do update set onboarded_at=t;
 insert into outreach_settings(user_id,timezone,max_per_day,created_at,updated_at) values(u,'UTC',1,t,t),(b,'UTC',1,t,t);
 perform flow_reminders(u,'add',jsonb_build_object('step','Find the pencil','channel','mail','follow','once','due',t));
 perform flow_reminders(u,'add',jsonb_build_object('step','Open the book','channel','app','follow','stop','due',t));
 assert jsonb_array_length(flow_reminders(u,'add',jsonb_build_object('step','Open the book','channel','app','follow','stop','due',t))->'items')=2;
 assert (select count(*)=2 from part_reminders where user_id=u), 'repeated save';
 select id into i from part_reminders where user_id=u limit 1;
 assert flow_reminders(b,'done',jsonb_build_object('id',i))->>'error'='missing';
 assert flow_reminders(b,'list','{}')->'items'='[]'::jsonb;
 update account_gate set approval_status='revoked',is_active=false where user_id=u;
 assert flow_reminders(server_id,'tick',f)->'work'='[]'::jsonb, 'revoked account received reminder work';
 assert not exists(select from part_reminder_log where user_id=u);
 update account_gate set approval_status='approved',is_active=true where user_id=u;
 assert jsonb_array_length(flow_reminders(server_id,'tick',f)->'work')=1;
 assert flow_reminders(server_id,'tick',f)->'work'='[]'::jsonb;
 assert (select count(*)=2 from part_reminders where state='sent' and user_id=u);
 assert flow_reminders(server_id,'tick',jsonb_build_object('now',t+600000))->'work'='[]'::jsonb;
 select token into k from part_reminder_mail where user_id=u;
 perform flow_reminders(server_id,'stop',jsonb_build_object('token',k));
 assert not exists(select from part_reminders where channel='mail' and user_id=u);
 perform flow_reminders(u,'done',jsonb_build_object('id',i));
 perform flow_reminders(u,'undo',jsonb_build_object('id',i));
 assert (select state='sent' from part_reminders where id=i);
 perform flow_reminders(b,'add',jsonb_build_object('step','Open the box','channel','app','follow','stop','due',t+39600000));
 assert flow_reminders(server_id,'tick',jsonb_build_object('now',t+39600000))->'work'='[]'::jsonb;
 assert flow_reminders(server_id,'tick',jsonb_build_object('now',t+86400000))->'work'='[]'::jsonb;
 assert (select state='expired' from part_reminders where user_id=b);
 assert not has_function_privilege('authenticated','public.flow_reminders(uuid,text,jsonb)','execute');
 assert not has_table_privilege('authenticated','public.part_reminders','select');
 delete from auth.users where id=u;
 assert not exists(select from part_reminder_log where user_id=u);
 assert not exists(select from part_reminders where user_id=u);
end $$;
rollback;
