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
rollback;
