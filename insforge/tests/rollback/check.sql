do $$
declare
  u uuid := (select id from auth.users where email='keeper@example.invalid');
  seeded_day date;
begin
  assert exists(select from public.saved_dashboards where user_id=u and version=2
    and definition->>'name'='Today' and previous->>'name'='Yesterday'), 'lost dashboard history';
  select e.local_date into strict seeded_day from public.habits h join public.habit_entries e on e.habit_id=h.id
    join public.habit_entries p on p.request_id=e.previous_write and p.habit_id=h.id
    where h.user_id=u and h.amount=5 and unit='pages' and day_part='evening' and days_a_week=4
    and after_label='Dinner' and e.total=2 and p.total=1 and e.sequence_id>p.sequence_id;
  assert exists(select from public.page_tasks p join public.notes n on p.note_id=n.id
    join public.tasks t on t.id=p.task_id where p.user_id=u and t.title='Read' and p.source=n.body
    and p.start_pos=1 and p.block_id='blk_01K5F3Z8Q2C9P4Q6R8T0V2X4Z6'), 'lost page task';
  assert exists(select from public.source_chunks c join public.sources s on s.id=c.source_id
    join public.source_links l on l.source_id=s.id where s.user_id=u and c.content='Page'), 'lost upload';
  assert exists(select from public.tasks where user_id=u and title='Read' and due_on='2027-01-03'), 'lost day';
  assert exists(select from public.flow_proposals where user_id=u and status='pending'
    and payload->>'dueOn'='2027-01-04'), 'lost pending proposal';
  assert exists(select from public.tasks where user_id=u and waiting_for='Book')
    and exists(select from public.notes where user_id=u and resting_at=123),'lost project state';
  assert public.flow_habits(u,'list','{}')#>'{items,0,history}'->seeded_day::text @> '{"count":2}';
  assert (select count(*)=6 from pg_indexes where schemaname='public' and
    (tablename,indexname) in (('sources','sources_user_created_idx'),('sources','sources_conversation_idx'),
      ('source_chunks','source_chunks_tsv_idx'),('source_chunks','source_chunks_user_idx'),
      ('source_links','source_links_user_created_idx'),('source_links','source_links_source_idx')));
  update public.tasks set title='Reread' where user_id=u and title='Read';
  assert exists(select from public.notes where user_id=u and body like '%Reread%'), 'broken page trigger';
end $$;
