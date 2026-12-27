-- The one read behind "How many tasks do I have open?": every open task of this person, and nobody else's.
begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  stamp bigint := extract(epoch from clock_timestamp())*1000;
  result jsonb;
  before text;
begin
  insert into auth.users(id,email) values(a,a::text||'@example.invalid'),(b,b::text||'@example.invalid');
  insert into public.tasks(user_id,title,status,priority,flexibility,do_on,due_at,completed_at,deleted_at,created_at,updated_at) values
    (a,'loose','todo','high','fixed',null,null,null,null,1,1),
    (a,'next week','in_progress','low',null,current_date+7,5,null,null,2,2),
    (a,'just done','done','low',null,null,null,stamp-60000,null,3,3),
    (a,'long done','done','low',null,null,null,stamp-259200000,null,4,4),
    (a,'dropped','cancelled','low',null,null,null,null,null,5,5),
    (a,'gone','todo','low',null,null,null,null,6,6,6),
    (b,'secret of b','todo','low',null,null,null,null,null,1,1);
  result := public.flow_coach(a,'open_tasks','{}')->'tasks';
  assert (select array_agg(x->>'title') from jsonb_array_elements(result) x) = array['loose','next week','just done'], result::text;
  assert result->0 @> '{"status":"todo","priority":"high","flexibility":"fixed","createdAt":1,"doOn":null,"dueAt":null}', result::text;
  update public.tasks set description='the long one',checklist='[{"id":"1","text":"Open it","completed":false}]' where user_id=a and title='loose';
  select string_agg(t::text,'|' order by t.id) into before from public.tasks t;
  assert public.flow_coach(a,'open_tasks','{}')#>'{tasks,0}' @> '{"description":"the long one","checklist":[{"text":"Open it"}]}';
  assert result->1 @> jsonb_build_object('doOn',current_date+7,'dueAt',5), result::text;
  assert public.flow_coach(gen_random_uuid(),'open_tasks','{}') = '{"tasks":[]}';
  -- It reads only, and the other operations are the ones that were there.
  assert before = (select string_agg(t::text,'|' order by t.id) from public.tasks t);
  assert public.flow_coach(a,'context','{"text":"loose"}')#>>'{tasks,0,title}' = 'loose';
  assert public.flow_coach(a,'remember','{"content":"I like tea"}') ? 'memory';
  begin
    perform public.flow_coach(null,'open_tasks','{}');
    raise exception 'an owner is needed';
  exception when insufficient_privilege then null;
  end;
  assert not has_function_privilege('anon','public.flow_coach(uuid,text,jsonb)','execute')
    and not has_function_privilege('authenticated','public.flow_coach(uuid,text,jsonb)','execute');
end $$;
rollback;
