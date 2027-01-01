\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified = true where id in (:'owner_id', :'other_id');
update public.account_gate set approval_status = 'approved', is_active = true where user_id in (:'owner_id', :'other_id');
set local role project_admin;
do $$
declare
  a uuid := current_setting('test.a')::uuid;
  b uuid := current_setting('test.b')::uuid;
  task uuid := gen_random_uuid();
  goal uuid := gen_random_uuid();
  tap uuid := gen_random_uuid();
  stamp bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  seen text;
  first jsonb;
  second jsonb;
  card jsonb;
  saved jsonb;
begin
  insert into public.tasks(id, user_id, title, description, status, priority, created_at, updated_at)
    values (task, a, 'Water herbs', 'Use the small can', 'todo', 'medium', stamp, stamp);
  insert into public.goals(id, user_id, title, description, created_at, updated_at)
    values (goal, a, 'Grow food', 'Start with herbs', stamp, stamp);

  if public.part_sendtask(b, 'read', jsonb_build_object('kind', 'task', 'id', task)) <> '{"gone":true}'::jsonb
    then raise exception 'second account saw the task'; end if;
  if public.part_sendtask(a, 'read', jsonb_build_object('kind', 'task', 'id', task))->>'title' <> 'Water herbs'
    then raise exception 'owner could not read the task'; end if;

  first := public.part_sendtask(a, 'claim', jsonb_build_object('tap', tap, 'kind', 'task', 'id', task));
  second := public.part_sendtask(a, 'claim', jsonb_build_object('tap', tap, 'kind', 'task', 'id', task));
  if first->>'mine' <> 'true' or second->>'mine' <> 'false' then raise exception 'tap was not once'; end if;
  if public.part_sendtask(b, 'claim', jsonb_build_object('tap', tap, 'kind', 'task', 'id', task))->>'mine' <> 'true'
    then raise exception 'other account tap collided'; end if;

  seen := public.part_sendtask(a, 'read', jsonb_build_object('kind', 'goal', 'id', goal))->>'seen';
  card := public.flow_proposal(a, 'propose', jsonb_build_object(
    'from', jsonb_build_object('area', 'jobs', 'id', tap::text),
    'items', jsonb_build_array(jsonb_build_object(
      'kind', 'goal', 'title', 'Grow food', 'confidence', 0.7, 'why', 'result',
      'payload', jsonb_build_object('goalId', goal, 'beforeTitle', 'Grow food', 'beforeDescription', 'Start with herbs',
        'title', 'Grow food', 'description', 'Water the herbs today', 'seen', seen)))));
  if (select description from public.goals where id = goal) <> 'Start with herbs'
    then raise exception 'goal changed before accept'; end if;
  update public.goals set description = 'Changed elsewhere', updated_at = stamp + 5 where id = goal;
  saved := public.flow_proposal(a, 'accept', jsonb_build_object('id', card#>>'{proposals,0,id}'));
  if saved->>'error' <> 'stale' or (select description from public.goals where id = goal) <> 'Changed elsewhere'
    then raise exception 'stale goal was overwritten'; end if;

  update public.goals set description = 'Start with herbs', updated_at = seen::bigint where id = goal;
  seen := public.part_sendtask(a, 'read', jsonb_build_object('kind', 'goal', 'id', goal))->>'seen';
  card := public.flow_proposal(a, 'propose', jsonb_build_object(
    'from', jsonb_build_object('area', 'jobs', 'id', tap::text),
    'items', jsonb_build_array(jsonb_build_object(
      'kind', 'goal', 'title', 'Grow food', 'confidence', 0.7,
      'payload', jsonb_build_object('goalId', goal, 'beforeTitle', 'Grow food', 'beforeDescription', 'Start with herbs',
        'title', 'Grow food', 'description', 'Water the herbs today', 'seen', seen)))));
  saved := public.flow_proposal(a, 'accept', jsonb_build_object('id', card#>>'{proposals,0,id}'));
  if saved ? 'error' or (select description from public.goals where id = goal) <> 'Water the herbs today'
    then raise exception 'accept did not write the goal'; end if;
  if public.flow_proposal(b, 'accept', jsonb_build_object('id', card#>>'{proposals,0,id}'))->>'error' <> 'missing'
    then raise exception 'second account accepted the goal'; end if;

  -- The result for a task comes back as steps of that task, and only after the yes.
  seen := public.part_sendtask(a, 'read', jsonb_build_object('kind', 'task', 'id', task))->>'seen';
  card := public.flow_proposal(a, 'propose', jsonb_build_object(
    'from', jsonb_build_object('area', 'jobs', 'id', gen_random_uuid()::text),
    'items', jsonb_build_array(jsonb_build_object('kind', 'task', 'title', 'Water herbs', 'confidence', 0.7,
      'payload', jsonb_build_object('taskId', task, 'title', 'Water herbs', 'seen', seen,
        'checklist', '[{"id":"s1","text":"Fill the small can","completed":false}]'::jsonb)))));
  if card ? 'error' or (select checklist from public.tasks where id = task) is not null
    then raise exception 'task result was not offered: %', card; end if;
  saved := public.flow_proposal(a, 'accept', jsonb_build_object('id', card#>>'{proposals,0,id}'));
  if saved ? 'error' or (select checklist#>>'{0,text}' from public.tasks where id = task) is distinct from 'Fill the small can'
    then raise exception 'accept did not add the step: %', saved; end if;
end $$;
rollback;
