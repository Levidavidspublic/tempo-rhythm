begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  task uuid;
  due bigint := public.reach_ms(clock_timestamp())+60000;
  args jsonb;
begin
  insert into auth.users(id,email,email_verified) values(a,a||'@example.invalid',true),(b,b||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id in (a,b);
  insert into public.profiles(user_id,onboarded_at,created_at,updated_at) values(a,1,1,1),(b,1,1,1)
    on conflict(user_id) do update set onboarded_at=1;
  insert into public.tasks(user_id,title,description,status,priority,created_at,updated_at)
    values(a,'Studio','נייר','todo','high',1,1) returning id into task;
  args := jsonb_build_object('taskId',task,'dueAt',due);
  assert public.flow_reach(b,'remind',args) ? 'error';
  assert public.flow_reach(a,'remind',args) ? 'dueAt';
  update public.account_gate set is_active=false where user_id=a;
  assert public.flow_reach(a,'remind',args) ? 'error';
  assert (select body from public.coach_outreach where user_id=a)=E'Studio\nנייר';
  update public.coach_outreach set due_at=1 where user_id=a;
  assert public.flow_reach(b,'settings','{}')->>'missed' is null;
  assert public.flow_reach(a,'settings','{}')->>'missed'=E'Studio\nנייר';
  delete from auth.users where id=a;
  assert not exists(select from public.coach_outreach where user_id=a);
end $$;
rollback;
