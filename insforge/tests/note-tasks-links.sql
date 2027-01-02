-- A block that leaves a note lets go of its task in every way it can leave, so the note it is pasted into goes on with it.
-- And a page whose lines end in LF, CRLF or CR keeps its tasks through the undo of the step and the way forward.
begin;
set local role project_admin;
create function pg_temp.fence(id text,title text,eol text) returns text language sql as $$
  select '```json tempo'||eol||jsonb_build_object('type','task','id',id,'v',1,'data',jsonb_build_object('status','later','title',title,
    'order',1,'inelastic',false))::text||eol||'```'||eol
$$;
-- What the server sends for a text: its live blocks with their places.
create function pg_temp.links(body text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',block_id,'source',source,'start',start_pos,
    'block',(regexp_match(source,'^[^\r\n]*[\r\n]+(.*)[\r\n]+```'))[1]::jsonb) order by start_pos),'[]') from public.live_task_blocks(body)
$$;
do $$
declare
  u uuid := gen_random_uuid();
  h text := repeat('d',64);
  one constant text := 'blk_01K5F3Z8Q2C9P4Q6R8T0V2X4A1';
  two constant text := 'blk_01K5F3Z8Q2C9P4Q6R8T0V2X4A2';
  eol constant text := E'\n';
  way text;
  n uuid;
  target uuid;
  first_task uuid;
  second_task uuid;
  whole text;
  rest text;
  r jsonb;
begin
  insert into auth.users(id,email,email_verified) values(u,u::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  perform public.connect_tokens(u,'create',jsonb_build_object('name','Notes','prefix','tmcp_abc','hash',h));
  foreach way in array array['links are empty','links are missing','one of two leaves','both leave, one after another',
      'an accepted suggestion','the page itself','only the title changes','the note is deleted'] loop
    delete from public.tasks where user_id=u;
    delete from public.notes where user_id=u;
    whole := pg_temp.fence(one,'First',eol)||pg_temp.fence(two,'Second',eol);
    r := public.connect_mcp(h,'note_create',jsonb_build_object('title','From','body',whole,'links',pg_temp.links(whole)));
    n := (r#>>'{note,id}')::uuid;
    select task_id into strict first_task from public.page_tasks where note_id=n and block_id=one and start_pos=1;
    select task_id into strict second_task from public.page_tasks where note_id=n and block_id=two and start_pos>1;
    rest := case when way in ('one of two leaves','both leave, one after another') then pg_temp.fence(two,'Second',eol) else 'Empty' end;
    r := jsonb_build_object('noteId',n,'body',rest);
    if way='links are missing' then r := public.connect_mcp(h,'note_update',r);
    elsif way='an accepted suggestion' then
      perform public.flow_proposal_page(u,'accept',gen_random_uuid(),jsonb_build_object('noteId',n,'before',whole,'after',rest));
      r := '{"note":{}}';
    elsif way='the page itself' then
      r := jsonb_build_object('note',public.flow_pages(u,'save_tasks',jsonb_build_object('noteId',n,'title','From','body',rest,'tasks','[]'::jsonb),whole));
    elsif way='only the title changes' then r := public.connect_mcp(h,'note_update',jsonb_build_object('noteId',n,'title','New'));
    elsif way='the note is deleted' then
      update public.notes set deleted_at=1 where id=n;
      r := '{"note":{}}';
    else r := public.connect_mcp(h,'note_update',r||jsonb_build_object('links',pg_temp.links(rest)));
    end if;
    assert r ? 'note', way||r::text;
    if way='both leave, one after another' then
      r := public.connect_mcp(h,'note_update',jsonb_build_object('noteId',n,'body','Empty','links','[]'::jsonb));
    end if;
    if way in ('only the title changes','the note is deleted') then
      -- The block has not left. A deleted page can come back with its tasks, so its block in another note is a copy, as it
      -- is for the page writer.
      assert (select count(*)=2 from public.page_tasks where note_id=n and start_pos>0), way||': a link was lost';
    else
      assert (select start_pos=0 from public.page_tasks where task_id=first_task), way||': the link still holds';
      assert (select (start_pos=1)=(way='one of two leaves') from public.page_tasks where task_id=second_task), way||': the other block';
    end if;
    whole := pg_temp.fence(one,'First',eol);
    r := public.connect_mcp(h,'note_create',jsonb_build_object('title','To','body','Start'));
    target := (r#>>'{note,id}')::uuid;
    r := public.connect_mcp(h,'note_update',jsonb_build_object('noteId',target,'body',whole,'links',pg_temp.links(whole)));
    assert r ? 'note', way||r::text;
    assert (select (task_id=first_task)=(way not in ('only the title changes','the note is deleted'))
      from public.page_tasks where note_id=target and block_id=one and start_pos=1), way||': pasted';
    assert (select count(*) from public.tasks where user_id=u)=case when way in ('only the title changes','the note is deleted') then 3 else 2 end, way||': tasks';
  end loop;
end $$;

-- The function that links the blocks lets go of them by itself too, without the body update of connect_mcp.
do $$
declare
  u uuid := gen_random_uuid();
  h text := repeat('e',64);
  whole text := pg_temp.fence('blk_01K5F3Z8Q2C9P4Q6R8T0V2X4C1','Alone',E'\n');
  n uuid;
  links jsonb;
begin
  insert into auth.users(id,email,email_verified) values(u,u::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  perform public.connect_tokens(u,'create',jsonb_build_object('name','Alone','prefix','tmcp_abc','hash',h));
  foreach links in array array['{"links":[]}','{}']::jsonb[] loop
    n := (public.connect_mcp(h,'note_create',jsonb_build_object('title','From','body',whole,'links',pg_temp.links(whole)))#>>'{note,id}')::uuid;
    perform public.connect_note_tasks(u,n,'{"title":"New"}',false);
    assert (select start_pos=1 from public.page_tasks where note_id=n), 'a new title let go of a block';
    perform public.connect_note_tasks(u,n,links||'{"body":"Empty"}',false);
    assert (select start_pos=0 from public.page_tasks where note_id=n), 'the last block still holds its task: '||links::text;
  end loop;
end $$;

create temporary table ends(eol text,name text,note uuid,task uuid) on commit drop;
do $$
declare
  u uuid := gen_random_uuid();
  h text := repeat('c',64);
  e record;
  body text;
  r jsonb;
begin
  insert into auth.users(id,email,email_verified) values(u,u::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  perform public.connect_tokens(u,'create',jsonb_build_object('name','Ends','prefix','tmcp_abc','hash',h));
  for e in select * from (values(E'\n','LF'),(E'\r\n','CRLF'),(E'\r','CR')) v(eol,name) loop
    body := 'Top'||e.eol||pg_temp.fence('blk_01K5F3Z8Q2C9P4Q6R8T0V2X4B1',e.name,e.eol)||'End';
    r := public.connect_mcp(h,'note_create',jsonb_build_object('title',e.name,'body',body,'links',pg_temp.links(body)));
    insert into ends select e.eol,e.name,(r#>>'{note,id}')::uuid,task_id from public.page_tasks where note_id=(r#>>'{note,id}')::uuid;
  end loop;
  assert (select count(task) from ends)=3;
end $$;
create function pg_temp.change(word text) returns void language plpgsql as $$
declare
  e record;
  body text;
begin
  for e in select * from ends loop
    update public.tasks set title=e.name||' '||word,status=case when status='done' then 'todo' else 'done' end where id=e.task;
    assert (select title=e.name||' '||word from public.tasks where id=e.task), e.name||': the change of the task is lost '||word;
    select n.body into body from public.notes n where id=e.note;
    assert starts_with(body,'Top'||e.eol||'```json tempo'||e.eol) and body like '%"title": "'||e.name||' '||word||'"%'
      and right(body,length(e.eol||'```'||e.eol||'End'))=e.eol||'```'||e.eol||'End', e.name||': the block '||word||' '||to_jsonb(body)::text;
  end loop;
end $$;
select pg_temp.change('before');
\ir ../undo/note_tasks.sql
select pg_temp.change('undone');
-- An edit by an assistant in the meantime moves the blocks. They still follow.
do $$
declare
  e record;
  body text;
  links jsonb;
begin
  for e in select * from ends loop
    select n.body into body from public.notes n where id=e.note;
    body := 'Top'||e.eol||e.eol||substr(body,4+length(e.eol));
    select jsonb_build_array(jsonb_build_object('id',block_id,'source',source,'start',start_pos+length(e.eol))) into links
      from public.page_tasks where note_id=e.note;
    assert public.connect_mcp(repeat('c',64),'note_update',jsonb_build_object('noteId',e.note,'body',body,'links',links)) ? 'note';
    update public.tasks set title='Moved' where id=e.task;
    assert (select n.body like '%"title": "Moved"%' from public.notes n where id=e.note), e.name||': moved';
  end loop;
end $$;
\ir ../migrations/20270103132300_note-tasks.sql
do $$
declare
  e record;
begin
  for e in select * from ends loop
    update public.tasks set title='Forward' where id=e.task;
    assert (select n.body like '%"title": "Forward"%' from public.notes n where id=e.note), e.name||': forward';
  end loop;
end $$;
rollback;
