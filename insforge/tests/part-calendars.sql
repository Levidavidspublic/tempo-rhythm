begin;
do $$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
 a jsonb:=jsonb_build_object('revision',0,'settings','{}'::jsonb,'hash',repeat('a',64));
begin
 insert into auth.users(id,email) values(u,u||'@example.invalid'),(v,v||'@example.invalid');
 update public.account_gate set approval_status='approved' where user_id in (u,v);
 insert into public.calendar_events(user_id,title,starts_at_ms,created_at,updated_at)
 values(u,'Garden',1,1,1),(v,'River',1,1,1);
 assert not has_table_privilege('authenticated','public.part_calendars','SELECT');
 assert not has_function_privilege('anon','public.part_calendars_op(uuid,text,jsonb)','EXECUTE');
 assert public.part_calendars_op(u,'save',a)->>'revision'='1';
 assert public.part_calendars_op(u,'save',a)->>'stale'='true';
 assert public.part_calendars_op(v,'read',a)->>'revision'='0';
 assert public.part_calendars_op(null,'publish',a)#>>'{events,0,title}'='Garden';
 assert jsonb_array_length(public.part_calendars_op(null,'publish',a)->'events')=1;
 perform public.part_calendars_op(u,'save','{"revision":1,"settings":{}}');
 assert public.part_calendars_op(null,'publish',a)->>'denied'='true';
 delete from auth.users where id=u;
 assert not exists(select from public.part_calendars where user_id=u);
end $$;
rollback;
