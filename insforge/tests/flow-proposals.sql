\set ON_ERROR_STOP on
-- flow_proposals and flow_proposal (docs/contracts/tempo-wave.md section 5), on a real Postgres.
-- The server calls the function as project_admin and passes the owner it read from the session.
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
set local role project_admin;

create function pg_temp.p(who text, op text, a jsonb) returns jsonb language sql as $$
  select public.flow_proposal(current_setting('test.' || who)::uuid, op, a)
$$;
create function pg_temp.ok(value boolean, label text) returns void language plpgsql as $$
begin
  if value is not true then raise exception 'FAILED: %', label; end if;
end $$;
-- One proposal of a kind for account A. Returns its id.
create function pg_temp.one(kind text, payload jsonb) returns text language plpgsql as $$
declare r jsonb;
begin
  r := pg_temp.p('a', 'propose', jsonb_build_object('from', '{"area":"coach","id":"chat-1"}'::jsonb,
    'items', jsonb_build_array(jsonb_build_object('kind', kind, 'title', 'Card', 'payload', payload,
      'confidence', 0.9, 'why', 'You said so'))));
  perform pg_temp.ok(r ? 'proposals', kind || ' proposes: ' || r::text);
  return r #>> '{proposals,0,id}';
end $$;

-- Propose never writes a real row, whatever the confidence. The shape is the contract's.
do $$
declare before bigint; r jsonb; p jsonb; keys text[];
begin
  select count(*) into before from public.tasks;
  r := pg_temp.p('a', 'propose', '{"from":{"area":"capture","id":null},"items":[
    {"kind":"task","title":"Call the bank","payload":{"title":"Call the bank"},"confidence":1,"why":null},
    {"kind":"memory","title":"Likes mornings","payload":{"content":"Likes mornings"},"confidence":0.2,"why":"x"}]}');
  perform pg_temp.ok(jsonb_array_length(r->'proposals') = 2, 'two proposals');
  perform pg_temp.ok((select count(*) from public.tasks) = before, 'propose writes no task');
  p := r #> '{proposals,0}';
  select array_agg(k order by k) into keys from jsonb_object_keys(p) k;
  perform pg_temp.ok(keys = array['confidence','createdAt','from','id','kind','payload','status','title','undoUntil','why'], 'shape');
  perform pg_temp.ok(p->>'title' = 'Call the bank' and p->>'status' = 'pending' and p->'undoUntil' = 'null', 'order and state');
end $$;

-- One bad item refuses the whole batch.
do $$
declare before bigint; bad jsonb; r jsonb;
begin
  select count(*) into before from public.flow_proposals;
  for bad in select value from jsonb_array_elements('[
    {"kind":"task","title":"x","payload":{"title":"x","user_id":"y"},"confidence":1},
    {"kind":"task","title":"x","payload":{"title":"  "},"confidence":1},
    {"kind":"task","title":"x","payload":{"title":"x","dueAt":"soon"},"confidence":1},
    {"kind":"task","title":"x","payload":{"title":"x","priority":"urgent"},"confidence":1},
    {"kind":"task","title":"x","payload":{"title":"x"},"confidence":2},
    {"kind":"task","title":"x","payload":{"title":"x"}},
    {"kind":"task","title":"","payload":{"title":"x"},"confidence":1},
    {"kind":"event","title":"x","payload":{"title":"x"},"confidence":1},
    {"kind":"event","title":"x","payload":{"title":"x","startsAtMs":2000,"endsAtMs":1000},"confidence":1},
    {"kind":"block","title":"x","payload":{"title":"x","localDate":"2026-13-40"},"confidence":1},
    {"kind":"page","title":"x","payload":{"title":"x","body":"","pageType":"daily"},"confidence":1},
    {"kind":"memory","title":"x","payload":{"content":""},"confidence":1},
    {"kind":"habit","title":"x","payload":{"title":"x"},"confidence":1}]') loop
    r := pg_temp.p('a', 'propose', jsonb_build_object('from', '{"area":"coach","id":null}'::jsonb, 'items',
      jsonb_build_array('{"kind":"task","title":"ok","payload":{"title":"ok"},"confidence":1}'::jsonb, bad)));
    perform pg_temp.ok(r = '{"error":"validation"}', 'refused: ' || bad::text || ' got ' || r::text);
  end loop;
  perform pg_temp.ok(pg_temp.p('a','propose','{"from":{"area":"coach","id":null},"items":[]}') = '{"error":"validation"}', 'no items');
  perform pg_temp.ok(pg_temp.p('a','propose','{"from":{"area":"elsewhere","id":null},"items":[{"kind":"task","title":"x","payload":{"title":"x"},"confidence":1}]}') = '{"error":"validation"}', 'unknown area');
  perform pg_temp.ok((select count(*) from public.flow_proposals) = before, 'nothing kept');
end $$;

-- Accept writes the row and the proposal together. A second tap returns the same savedId.
do $$
declare k text := pg_temp.one('task', '{"title":"Water plants","timeEstimate":10,"energy":"low"}'); r jsonb; again jsonb;
begin
  r := pg_temp.p('a', 'accept', jsonb_build_object('id', k));
  perform pg_temp.ok(r #>> '{proposal,status}' = 'accepted' and (r #>> '{proposal,undoUntil}')::bigint
    between extract(epoch from clock_timestamp())*1000 + 290000 and extract(epoch from clock_timestamp())*1000 + 300001, 'five minutes: ' || r::text);
  perform pg_temp.ok(exists(select from public.tasks where id = (r->>'savedId')::uuid and user_id = current_setting('test.a')::uuid
    and title = 'Water plants' and time_estimate = 10 and energy = 'low' and status = 'todo' and deleted_at is null), 'task saved');
  again := pg_temp.p('a', 'accept', jsonb_build_object('id', k));
  perform pg_temp.ok(again->>'savedId' = r->>'savedId' and again #> '{proposal,undoUntil}' = r #> '{proposal,undoUntil}', 'second tap');
  perform pg_temp.ok((select count(*) from public.tasks where title = 'Water plants') = 1, 'one task');
  perform pg_temp.ok(pg_temp.p('a','reject',jsonb_build_object('id',k)) = '{"error":"stale"}', 'no reject after accept');
  -- Undo hides the real row. A second undo is quiet. It cannot be accepted again.
  r := pg_temp.p('a', 'undo', jsonb_build_object('id', k));
  perform pg_temp.ok(r #>> '{proposal,status}' = 'undone', 'undone');
  perform pg_temp.ok((select deleted_at from public.tasks where id = (again->>'savedId')::uuid) is not null, 'task hidden');
  perform pg_temp.ok(pg_temp.p('a','undo',jsonb_build_object('id',k)) #>> '{proposal,status}' = 'undone', 'undo twice');
  perform pg_temp.ok(pg_temp.p('a','accept',jsonb_build_object('id',k)) = '{"error":"stale"}', 'undone stays undone');
end $$;

-- A changed payload is an edit. A bad edit, or a link to a missing row, saves nothing at all.
do $$
declare k text := pg_temp.one('task', '{"title":"Draft"}'); r jsonb;
begin
  perform pg_temp.ok(pg_temp.p('a','accept',jsonb_build_object('id',k,'payload','{"title":""}'::jsonb)) = '{"error":"validation"}', 'bad edit');
  perform pg_temp.ok(pg_temp.p('a','accept',jsonb_build_object('id',k,'payload',jsonb_build_object('title','x','parentTaskId',gen_random_uuid()))) = '{"error":"missing"}', 'missing link');
  perform pg_temp.ok((select status from public.flow_proposals where id = k::uuid) = 'pending', 'still pending');
  perform pg_temp.ok(not exists(select from public.tasks where id = k::uuid), 'no task');
  r := pg_temp.p('a','accept',jsonb_build_object('id',k,'payload','{"title":"Draft two"}'::jsonb));
  perform pg_temp.ok(r #>> '{proposal,payload,title}' = 'Draft two' and r #>> '{proposal,title}' = 'Draft two', 'edit kept');
  perform pg_temp.ok((select title from public.tasks where id = (r->>'savedId')::uuid) = 'Draft two', 'edit saved');
end $$;

-- Undo closes after five minutes.
do $$
declare k text := pg_temp.one('memory', '{"content":"Tea, not coffee"}'); r jsonb;
begin
  r := pg_temp.p('a', 'accept', jsonb_build_object('id', k));
  update public.flow_proposals set undo_until = floor(extract(epoch from clock_timestamp())*1000) - 1 where id = k::uuid;
  perform pg_temp.ok(pg_temp.p('a','undo',jsonb_build_object('id',k)) = '{"error":"expired"}', 'expired');
  perform pg_temp.ok(exists(select from public.memories where id = (r->>'savedId')::uuid and deleted_at is null), 'memory kept');
end $$;

-- Reject writes nothing and is safe twice.
do $$
declare k text := pg_temp.one('event', '{"title":"Dentist","startsAtMs":1798880400000}');
begin
  perform pg_temp.ok(pg_temp.p('a','reject',jsonb_build_object('id',k)) #>> '{proposal,status}' = 'rejected', 'rejected');
  perform pg_temp.ok(pg_temp.p('a','reject',jsonb_build_object('id',k)) #>> '{proposal,status}' = 'rejected', 'twice');
  perform pg_temp.ok(pg_temp.p('a','accept',jsonb_build_object('id',k)) = '{"error":"stale"}', 'no accept after reject');
  perform pg_temp.ok(not exists(select from public.calendar_events where title = 'Dentist'), 'no event');
end $$;

-- Events, blocks and pages land in their own tables.
do $$
declare k text; r jsonb; note uuid;
begin
  k := pg_temp.one('event', '{"title":"Trip","startDate":"2027-01-02","endDate":"2027-01-04"}');
  r := pg_temp.p('a','accept',jsonb_build_object('id',k));
  perform pg_temp.ok(exists(select from public.calendar_events where id=(r->>'savedId')::uuid and start_date='2027-01-02'), 'event');
  k := pg_temp.one('block', '{"title":"Write","localDate":"2027-01-02","startMinute":540,"durationMinutes":25,"startsAtMs":1798880400000,"endsAtMs":1798881900000}');
  r := pg_temp.p('a','accept',jsonb_build_object('id',k));
  perform pg_temp.ok(r#>>'{overlap,hits,0,title}'='Trip' and r#>>'{overlap,hits,0,minutes}'='25', 'all-day overlap');
  perform public.flow_today(current_setting('test.a')::uuid,'check_time',
    (r->'overlap') || jsonb_build_object('keep',r#>'{overlap,hits}'));
  r := pg_temp.p('a','accept',jsonb_build_object('id',k));
  perform pg_temp.ok(exists(select from public.time_blocks where id=(r->>'savedId')::uuid and source='coach' and status='planned' and kind='focus'), 'block');
  k := pg_temp.one('page', '{"title":"Plan","body":"One","pageType":"daily","date":"2027-01-02"}');
  r := pg_temp.p('a','accept',jsonb_build_object('id',k));
  note := (r->>'savedId')::uuid;
  perform pg_temp.ok(exists(select from public.notes where id=note and body='One' and page_type='daily' and period_type='daily' and date='2027-01-02'), 'page');
  k := pg_temp.one('page', '{"title":"Plan again","body":"Two","pageType":"daily","date":"2027-01-02"}');
  perform pg_temp.ok(pg_temp.p('a','accept',jsonb_build_object('id',k)) = '{"error":"conflict"}', 'one daily page');
  -- A changed page carries before and after. It saves only over the text the person was shown.
  k := pg_temp.one('page', jsonb_build_object('noteId',note,'before','One','after','One and two'));
  perform pg_temp.ok(pg_temp.p('a','accept',jsonb_build_object('id',k,'payload',jsonb_build_object('noteId',gen_random_uuid(),'before','One','after','x'))) = '{"error":"validation"}', 'an edit keeps its page');
  r := pg_temp.p('a','accept',jsonb_build_object('id',k));
  perform pg_temp.ok((r->>'savedId')::uuid = note and (select body from public.notes where id=note) = 'One and two', 'page changed');
  r := pg_temp.p('a','undo',jsonb_build_object('id',k));
  perform pg_temp.ok((select body from public.notes where id=note and deleted_at is null) = 'One', 'page restored');
  k := pg_temp.one('page', jsonb_build_object('noteId',note,'before','Old words','after','x'));
  perform pg_temp.ok(pg_temp.p('a','accept',jsonb_build_object('id',k)) = '{"error":"stale"}', 'page moved on');
  -- Undo never throws away words typed after the accept.
  k := pg_temp.one('page', jsonb_build_object('noteId',note,'before','One','after','Three'));
  r := pg_temp.p('a','accept',jsonb_build_object('id',k));
  update public.notes set body='Three and more', updated_at=updated_at+1 where id=note;
  perform pg_temp.ok(pg_temp.p('a','undo',jsonb_build_object('id',k)) = '{"error":"stale"}', 'typed words stay');
end $$;

-- The card's title is always the title that Accept saves, whatever title came with the proposal.
do $$
declare r jsonb; k text; note uuid; long text := repeat('w', 300);
begin
  r := pg_temp.p('a','propose',jsonb_build_object('from','{"area":"jobs","id":"titles"}'::jsonb,'items',jsonb_build_array(
    '{"kind":"task","title":"Preview","payload":{"title":" Different title "},"confidence":1}'::jsonb,
    '{"kind":"memory","title":"Likes tea","payload":{"content":"Likes coffee"},"confidence":1}'::jsonb,
    jsonb_build_object('kind','memory','title','x','payload',jsonb_build_object('content',long),'confidence',1))));
  perform pg_temp.ok(r #>> '{proposals,0,title}' = 'Different title', 'task title: ' || r::text);
  perform pg_temp.ok(r #>> '{proposals,1,title}' = 'Likes coffee', 'memory title');
  perform pg_temp.ok(r #>> '{proposals,2,title}' = left(long,200), 'long memory title');
  k := r #>> '{proposals,0,id}';
  r := pg_temp.p('a','accept',jsonb_build_object('id',k));
  perform pg_temp.ok((select t.title = f.title and t.title = 'Different title' from public.tasks t
    join public.flow_proposals f on f.saved_id = t.id where f.id = k::uuid), 'saved title is the shown title');
  perform pg_temp.ok(not exists(select from public.flow_proposals where title in ('Preview','Likes tea')), 'the other title is gone');
  -- The table refuses a row whose two titles disagree, so no other writer can make one.
  begin
    insert into public.flow_proposals(user_id,kind,title,payload,confidence,from_area,created_at,updated_at)
      values(current_setting('test.a')::uuid,'task','Preview','{"title":"Different title"}',1,'coach',1,1);
    raise exception 'FAILED: two titles were stored';
  exception when check_violation then null;
  end;
  begin
    update public.flow_proposals set title='Preview' where id=k::uuid;
    raise exception 'FAILED: the title moved away from the payload';
  exception when check_violation then null;
  end;
  -- A changed page is named after the page that will change.
  k := pg_temp.one('page','{"title":"Diary","body":"One"}');
  note := (pg_temp.p('a','accept',jsonb_build_object('id',k))->>'savedId')::uuid;
  k := pg_temp.one('page',jsonb_build_object('noteId',note,'before','One','after','Two'));
  perform pg_temp.ok((select title from public.flow_proposals where id=k::uuid) = 'Diary', 'page name');
end $$;

-- An event keeps its instants to the millisecond, and a range keeps both days.
do $$
declare k text; r jsonb;
begin
  k := pg_temp.one('event','{"title":"Meeting","startsAtMs":1798797605123,"endsAtMs":1798797650456}');
  r := pg_temp.p('a','accept',jsonb_build_object('id',k,'payload','{"title":"Title edit","startsAtMs":1798797605123,"endsAtMs":1798797650456}'::jsonb));
  perform pg_temp.ok(exists(select from public.calendar_events where id=(r->>'savedId')::uuid and title='Title edit'
    and starts_at_ms=1798797605123 and ends_at_ms=1798797650456), 'title edit: ' || r::text);
end $$;

-- A source without an id is its own source. Leaving the id or the whole source out means no filter.
do $$
declare item jsonb := '[{"kind":"task","title":"From","payload":{"title":"From"},"confidence":1}]';
  named text; bare text; ids text[]; f jsonb;
begin
  named := pg_temp.p('a','propose',jsonb_build_object('items',item,'from','{"area":"rooms","id":"room-1"}'::jsonb)) #>> '{proposals,0,id}';
  bare := pg_temp.p('a','propose',jsonb_build_object('items',item,'from','{"area":"rooms","id":null}'::jsonb)) #>> '{proposals,0,id}';
  select array_agg(x->>'id') into ids from jsonb_array_elements(pg_temp.p('a','list','{"from":{"area":"rooms","id":null}}')->'proposals') x;
  perform pg_temp.ok(ids = array[bare], 'null id: ' || ids::text);
  select array_agg(x->>'id') into ids from jsonb_array_elements(pg_temp.p('a','list','{"from":{"area":"rooms","id":"room-1"}}')->'proposals') x;
  perform pg_temp.ok(ids = array[named], 'named id');
  foreach f in array array['{}','{"from":null}','{"from":{}}','{"from":{"area":"rooms"}}']::jsonb[] loop
    select array_agg(x->>'id') into ids from jsonb_array_elements(pg_temp.p('a','list',f)->'proposals') x;
    perform pg_temp.ok(ids @> array[named,bare], 'no id filter: ' || f::text);
  end loop;
end $$;

-- Account B sees nothing and can change nothing. An owner in the input is ignored.
do $$
declare k text := pg_temp.one('task', '{"title":"Private"}'); op text; r jsonb;
begin
  perform pg_temp.ok(pg_temp.p('b','list','{}') = '{"proposals":[]}', 'B lists nothing');
  perform pg_temp.ok(pg_temp.p('b','list',jsonb_build_object('u',current_setting('test.a'),'userId',current_setting('test.a'))) = '{"proposals":[]}', 'owner from input');
  foreach op in array array['accept','reject','undo'] loop
    perform pg_temp.ok(pg_temp.p('b',op,jsonb_build_object('id',k)) = '{"error":"missing"}', 'B cannot ' || op);
  end loop;
  perform pg_temp.ok(pg_temp.p('b','accept',jsonb_build_object('id',gen_random_uuid())) = '{"error":"missing"}', 'same answer for an unknown id');
  -- B cannot attach to A's rows either.
  r := pg_temp.p('b','propose',jsonb_build_object('from','{"area":"coach","id":null}'::jsonb,'items',jsonb_build_array(
    jsonb_build_object('kind','page','title','x','confidence',1,'payload',jsonb_build_object('noteId',(select id from public.notes where user_id=current_setting('test.a')::uuid limit 1),'before','','after','x')))));
  perform pg_temp.ok(pg_temp.p('b','accept',jsonb_build_object('id',r #>> '{proposals,0,id}')) = '{"error":"missing"}', 'B cannot edit A''s page');
end $$;

-- List filters, unknown operations and direct access.
do $$
begin
  perform pg_temp.ok((select bool_and(x->>'status'='pending') from jsonb_array_elements(pg_temp.p('a','list','{"status":"pending"}')->'proposals') x), 'pending only');
  perform pg_temp.ok(jsonb_array_length(pg_temp.p('a','list','{"from":{"area":"capture"}}')->'proposals') = 2, 'by area');
  perform pg_temp.ok(jsonb_array_length(pg_temp.p('a','list','{"from":{"area":"coach","id":"chat-2"}}')->'proposals') = 0, 'by source');
  perform pg_temp.ok(pg_temp.p('a','nope','{}') = '{"error":"validation"}', 'unknown op');
  perform pg_temp.ok(not has_table_privilege('authenticated','public.flow_proposals','select')
    and not has_table_privilege('anon','public.flow_proposals','select'), 'no direct grants');
  perform pg_temp.ok((select relrowsecurity from pg_class where oid='public.flow_proposals'::regclass), 'row security');
  perform pg_temp.ok((select bool_and(not has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute'))
    from pg_proc where pronamespace='public'::regnamespace and (proname like 'flow_proposal%' or proname in
    ('flow_today','flow_capture','flow_pages','flow_coach','flow_reach','flow_jobs'))), 'server only');
  perform pg_temp.ok((select count(distinct proname) from pg_proc where pronamespace='public'::regnamespace and proname in
    ('flow_today','flow_capture','flow_pages','flow_coach','flow_reach','flow_jobs')) = 6, 'six area functions');
  perform pg_temp.ok((select bool_and(not has_function_privilege(grantee, signature, 'execute'))
    from (values ('public'), ('anon'), ('authenticated')) roles(grantee)
    cross join (values ('public.flow_pages(uuid,text,jsonb)'::regprocedure),
                       ('public.flow_pages(uuid,text,jsonb,text)'::regprocedure)) pages(signature)),
    'both flow_pages signatures are server only');
  perform pg_temp.ok(public.flow_today(current_setting('test.a')::uuid,'nope','{}') = '{"error":"validation"}', 'empty area function');
end $$;
rollback;
