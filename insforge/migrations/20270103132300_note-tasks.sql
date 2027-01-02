-- Undo with insforge/undo/note_tasks.sql.
-- The live task blocks of a page, as packages/utils/src/blocks.ts reads them: same fences, same checks, and a place
-- counted in characters. Quoted text, an example in another fence and a broken block are never a task.
-- tests/rooms-once.ts compares both readers on a few hundred pages. A change in one belongs in the other.
create function public.live_task_blocks(body text) returns table(block_id text, start_pos integer, source text)
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  ends constant text[] := array['</(script|pre|style|textarea)>','-->','\?>','>','\]\]>'];
  day_time constant text := '^(((\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\d|3[01])|(0[469]|11)-(0[1-9]|[12]\d|30)|02-(0[1-9]|1\d|2[0-8]))))T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$';
  astral constant text := '[^\U00010000-\U0010ffff]';
  line text[];
  content text;
  fence text[];
  place integer := 1;
  opened integer := 0;
  inner_from integer;
  other text;
  raw_end text;
  inner_text text;
  value jsonb;
  data jsonb;
  seen text[] := '{}';
  blocks integer := 0;
  again boolean;
begin
  if length(body)+length(regexp_replace(body,astral,'','g'))>1048576 then return; end if;
  for line in select regexp_matches(body,'([^\r\n]*)(\r\n|\r|\n|$)','g') loop
    content := line[1];
    if content='' and line[2]='' then exit; end if;
    fence := regexp_match(content,'^( {0,3})(`{3,}|~{3,})([^\r\n]*)$');
    if raw_end is not null then
      if content ~* raw_end then raw_end := null; end if;
    elsif fence is null then
      if opened=0 and other is null then
        raw_end := ends[case
          when content ~* '^ {0,3}<(script|pre|style|textarea)([\t >]|$)' then 1
          when content ~ '^ {0,3}<!--' then 2
          when content ~ '^ {0,3}<\?' then 3
          when content ~ '^ {0,3}<![A-Za-z]' then 4
          when content ~ '^ {0,3}<!\[CDATA\[' then 5 end];
        if content ~* raw_end then raw_end := null; end if;
      end if;
    elsif opened>0 then
      if content ~ '^```[\t ]*$' then
        source := substr(body,opened,place+length(content)+length(line[2])-opened);
        inner_text := regexp_replace(substr(body,inner_from,place-inner_from),'(\r\n|\r|\n)$','');
        start_pos := opened;
        opened := 0;
        blocks := blocks+1;
        if blocks>256 then return; end if;
        value := null;
        if length(inner_text)+length(regexp_replace(inner_text,astral,'','g'))<=65536 then
          begin value := inner_text::jsonb;
          exception when data_exception or program_limit_exceeded then value := null; end;
        end if;
        if jsonb_typeof(value)='object' and jsonb_typeof(value->'id')='string'
            and value->>'id' ~ '^blk_[0-7][0-9A-HJKMNP-TV-Z]{25}$' then
          block_id := value->>'id';
          again := block_id=any(seen);
          seen := seen||block_id;
          data := value->'data';
          if (not again and value-array['id','v','type','data']='{}' and value->'v'='1' and value->'type'='"task"'
              and jsonb_typeof(data)='object'
              and data-array['title','durationMin','status','order','inelastic','reason','scheduledAt','doneAt']='{}'
              and jsonb_typeof(data->'title')='string' and data->>'title'<>''
              and length(data->>'title')+length(regexp_replace(data->>'title',astral,'','g'))<=500
              and data->'status' in ('"now"','"later"','"done"')
              and jsonb_typeof(data->'inelastic')='boolean'
              and case when jsonb_typeof(data->'order')='number' then (data->>'order')::numeric between 0 and 9007199254740991
                and (data->>'order')::numeric=trunc((data->>'order')::numeric) else false end
              and case when not data ? 'durationMin' then true when jsonb_typeof(data->'durationMin')='number'
                then (data->>'durationMin')::numeric between 1 and 1440
                and (data->>'durationMin')::numeric=trunc((data->>'durationMin')::numeric) else false end
              and (not data ? 'reason' or (jsonb_typeof(data->'reason')='string' and data->>'reason'<>''
                and length(data->>'reason')+length(regexp_replace(data->>'reason',astral,'','g'))<=500))
              and (coalesce(jsonb_typeof(data->'scheduledAt'),'null')='null'
                or (jsonb_typeof(data->'scheduledAt')='string' and data->>'scheduledAt' ~ day_time))
              and (coalesce(jsonb_typeof(data->'doneAt'),'null')='null'
                or (jsonb_typeof(data->'doneAt')='string' and data->>'doneAt' ~ day_time)))
          then return next; end if;
        end if;
      end if;
    elsif other is not null then
      if left(fence[2],1)=left(other,1) and length(fence[2])>=length(other) and fence[3] ~ '^[\t ]*$' then other := null; end if;
    elsif fence[1]='' and fence[2]='```' and fence[3] ~ '^json tempo[\t ]*$' then
      opened := place;
      inner_from := place+length(content)+length(line[2]);
    elsif left(fence[2],1)='~' or strpos(fence[3],'`')=0 then
      other := fence[2];
    end if;
    place := place+length(content)+length(line[2]);
  end loop;
end $$;
revoke execute on function public.live_task_blocks(text) from public, anon, authenticated;

-- A task block that comes in through an assistant gets its task in the same transaction, as in the editor.
-- The page writer takes the locks, finds the task of each block and refreshes every position in the new text.
create function public.connect_note_tasks(u uuid, nid uuid, a jsonb, fresh boolean) returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  n public.notes;
  items jsonb;
  before text[] := '{}';
begin
  if a->>'body' is null then return; end if;
  -- No live block in the new text: every link of the note waits at zero, so a block that was removed keeps its task for
  -- the note it is pasted into. The body update of connect_mcp (20270103132100_saved-records.sql) does this as well.
  if a#>'{links,0,block}' is null then
    -- The owner and the note first, as the page writer does. A change of a task locks its note before the links too.
    perform pg_advisory_xact_lock(hashtextextended(u::text, 127));
    perform 1 from public.notes where user_id=u and id=nid and deleted_at is null for update;
    if not found then return; end if;
    update public.page_tasks set start_pos=0 where user_id=u and note_id=nid;
    return;
  end if;
  -- Same order as the page writer: the owner, then the tasks, then the note.
  perform pg_advisory_xact_lock(hashtextextended(u::text, 127));
  perform t.id from public.tasks t join public.page_tasks p on p.task_id=t.id
    where t.user_id=u and (p.note_id=nid or
      (p.start_pos=0 and p.block_id in (select link->>'id' from jsonb_array_elements(a->'links') link)))
    order by t.id for update of t;
  select * into strict n from public.notes where user_id=u and id=nid and deleted_at is null for update;
  -- A block was here before only when it was live. The same ID in quoted text says nothing.
  if not fresh then select coalesce(array_agg(b.block_id),'{}') into before from public.live_task_blocks(n.body) b; end if;
  select jsonb_agg(link || jsonb_build_object('existing',link->>'id'=any(before)) order by place)
    into items from jsonb_array_elements(a->'links') with ordinality as entries(link,place);
  if public.flow_pages(u,'save_tasks',jsonb_build_object('noteId',nid,'title',coalesce(a->>'title',n.title),
      'body',a->>'body','tasks',items),n.body)->>'saved' is distinct from 'true' then raise no_data_found; end if;
end $$;
revoke execute on function public.connect_note_tasks(uuid,uuid,jsonb,boolean) from public, anon, authenticated;

-- A suggestion for a page replaces its text as well. Each linked block that is still live keeps its task and gets its
-- new place. A block that is gone or only an example now waits at zero, where no task change writes into the page.
create function public.move_note_tasks(u uuid, nid uuid, new_body text) returns void
language sql set search_path = pg_catalog, pg_temp as $$
  with live as materialized (select * from public.live_task_blocks(new_body))
  update public.page_tasks p set start_pos=coalesce(b.start_pos,0),source=coalesce(b.source,p.source)
    from public.page_tasks q left join live b on b.block_id=q.block_id
    where q.user_id=u and q.note_id=nid and p.note_id=q.note_id and p.block_id=q.block_id
$$;
revoke execute on function public.move_note_tasks(uuid,uuid,text) from public, anon, authenticated;

-- A task change is written into the block of its page. The lines of a block may end in LF, CRLF or CR, as the editor
-- reads them, and what is written back ends as it did. The undo of this step keeps this version: links that were made
-- in the meantime can point at such a block, and the one before would refuse the person's change of that task.
create or replace function public.pages_task_changed() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  link public.page_tasks;
  payload jsonb;
  replacement text;
  body_text text;
  parts text[];
begin
  -- The join locates the note. Read offsets and source only after the lock.
  select n.body into body_text from public.notes n join public.page_tasks p on p.note_id=n.id
    where p.task_id=new.id and p.user_id=new.user_id and p.start_pos>0 for update of n;
  if not found then return new; end if;
  select * into link from public.page_tasks where task_id=new.id and user_id=new.user_id and start_pos>0;
  if not found then return new; end if;
  if substr(body_text,link.start_pos,length(link.source)) is distinct from link.source then return new; end if;
  parts := regexp_match(link.source,'^[^\r\n]*(\r\n|\r|\n)(.*)(\r\n|\r|\n)```[\t ]*(\r\n|\r|\n)?$');
  if parts is null then return new; end if;
  payload := parts[2]::jsonb;
  payload := jsonb_set(payload,'{data,title}',to_jsonb(new.title));
  if (new.status='done')<>(old.status='done') then
    payload := jsonb_set(payload,'{data,status}',case when new.status='done' then '"done"'::jsonb else '"later"'::jsonb end);
    payload := jsonb_set(payload,'{data,doneAt}',case when new.status='done' then
      to_jsonb(to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) else 'null'::jsonb end);
  end if;
  replacement := '```json tempo' || parts[1] || payload::text || parts[1] || '```' || coalesce(parts[4],'');
  update public.notes set body=overlay(body_text placing replacement from link.start_pos for length(link.source)),
    updated_at=new.updated_at where id=link.note_id and user_id=new.user_id;
  update public.page_tasks set start_pos=start_pos+length(replacement)-length(link.source)
    where note_id=link.note_id and start_pos>link.start_pos;
  update public.page_tasks set source=replacement where task_id=new.id;
  return new;
end $$;
revoke execute on function public.pages_task_changed() from public, anon, authenticated;

-- Who has an open turn, by its ID. Null: reserved, and nobody has started it. {by}: this worker took it.
-- {by,asked}: and it goes on to ask the agent. Only that worker can renew, give back or finish the turn.
alter table public.room_agents add column owners jsonb not null default '{}';
-- How each turn of a send went, by its ID. Null: nobody is asked yet. Else asked, answered, notice or stopped.
alter table public.room_messages add column turns jsonb;
-- The turn that a yes opened, as long as it is open, and whether its agent is asked.
alter table public.room_approvals add column turn_id uuid, add column turn_asked boolean not null default false;
create index room_approvals_turn on public.room_approvals(user_id) where turn_id is not null;

-- The one place that keeps how a turn went. A yes whose turn ends before its agent was asked did nothing: its card waits.
-- "Asked" is saved before the call. When such a turn runs out, nobody knows whether the agent was called. That yes stays
-- used up, and a new card with the same words waits, so only a new yes of the person can start it again. No card comes for
-- an agent that is gone. In an archived room the used yes keeps its turn, and the card comes once the room is open again.
create function public.room_turn_went(u uuid, rid uuid, tid text, how text) returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  shut boolean := false;
begin
  if how='expired' then
    shut := exists(select from public.rooms where user_id=u and id=rid and archived_at is not null);
    insert into public.room_approvals(user_id,room_id,message_id,reason,payload)
      select user_id,room_id,message_id,reason,payload from public.room_approvals p
      where user_id=u and room_id=rid and turn_id=tid::uuid and turn_asked and not shut
        and exists(select from public.room_agents g where g.user_id=u and g.room_id=rid and g.deleted_at is null
          and g.handle=coalesce(p.payload->>'to',p.payload->>'from')) for update;
    how := 'notice';
  end if;
  update public.room_messages set turns=turns||jsonb_build_object(tid,how)
    where user_id=u and room_id=rid and request_id is not null and turns ? tid and turns->>tid is distinct from how;
  if how is null or how='asked' then
    update public.room_approvals set turn_asked=how is not null
      where user_id=u and room_id=rid and turn_id=tid::uuid and turn_asked is distinct from (how is not null);
  else
    update public.room_approvals set turn_id=null,turn_asked=false,status=case when turn_asked then status else 'pending' end,
      decided_at=case when turn_asked then decided_at end where user_id=u and room_id=rid and turn_id=tid::uuid
      and not (shut and turn_asked);
  end if;
end $$;
revoke execute on function public.room_turn_went(uuid,uuid,text,text) from public, anon, authenticated;

-- A yes and the turn it opens are one step. Asking again with the same turn changes nothing.
create function public.room_yes(u uuid, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  card public.room_approvals;
  rid uuid;
  tid uuid := (a#>>'{turn,turn_id}')::uuid;
begin
  if a->>'decision' is distinct from 'approved' or tid is null then raise invalid_parameter_value; end if;
  select room_id into rid from public.room_approvals where user_id=u and id=(a->>'id')::uuid;
  perform 1 from public.room_agents where user_id=u and room_id=rid and deleted_at is null order by id for update;
  perform 1 from public.rooms where user_id=u and id=rid and archived_at is null for no key update;
  if not found then return '{"ok":false,"error":"no_room"}'; end if;
  select * into card from public.room_approvals where user_id=u and id=(a->>'id')::uuid for update;
  if card.status='approved' and card.turn_id=tid then
    return jsonb_build_object('ok',true,'approval',to_jsonb(card)-'user_id');
  end if;
  if card.status<>'pending' then return '{"ok":false,"error":"already_decided"}'; end if;
  update public.room_agents set status='working',updated_at=clock_timestamp(),owners=owners||jsonb_build_object(tid,null),
    turns=coalesce(turns,'{}')||jsonb_build_object(tid,clock_timestamp()+interval '55 seconds')
    where user_id=u and room_id=rid and id=(a#>>'{turn,agent_id}')::uuid and deleted_at is null;
  if not found then return '{"ok":false,"error":"no_agent"}'; end if;
  update public.room_approvals set status='approved',decided_at=clock_timestamp(),turn_id=tid,turn_asked=false
    where id=card.id returning * into card;
  return jsonb_build_object('ok',true,'approval',to_jsonb(card)-'user_id');
end $$;
revoke execute on function public.room_yes(uuid,jsonb) from public, anon, authenticated;

-- The same for a turn that ran out while nobody read its room.
create function public.room_cards_back(u uuid) returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  c record;
  who text;
begin
  for c in select id,room_id,turn_id from public.room_approvals
    where user_id=u and status='approved' and turn_id is not null order by room_id,id
  loop
    perform 1 from public.room_agents where user_id=u and room_id=c.room_id and deleted_at is null order by id for update;
    if not exists(select from public.room_agents g where g.user_id=u and g.room_id=c.room_id and g.deleted_at is null
        and g.turns ? c.turn_id::text and coalesce((g.turns->>c.turn_id::text)::timestamptz>clock_timestamp(),true)) then
      perform public.room_turn_went(u,c.room_id,c.turn_id::text,'expired');
      -- The turn ends here, with its line in the room, so a later Stop or removal cannot end it again.
      update public.room_agents set turns=turns-c.turn_id::text,owners=owners-c.turn_id::text,updated_at=clock_timestamp(),
        status=case when turns-c.turn_id::text<>'{}' then 'working' else 'offline' end
        where user_id=u and room_id=c.room_id and deleted_at is null and turns ? c.turn_id::text returning handle into who;
      if found then
        insert into public.room_messages(user_id,room_id,sender_kind,verb,body)
          values(u,c.room_id,'system','report','@'||who||' did not answer. You can ask again.');
      end if;
    end if;
  end loop;
end $$;
revoke execute on function public.room_cards_back(uuid) from public, anon, authenticated;

-- A new breakdown takes the place of the one that waits for the same task, in one step or not at all. The cards are locked
-- first: an accept in another tab is either finished before, or finds its card refused.
create function public.capture_breakdown(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  older uuid[];
  result jsonb;
  old uuid;
begin
  if u is null then raise insufficient_privilege; end if;
  if op is distinct from 'propose' or a#>>'{from,area}' is distinct from 'capture' or a#>>'{from,id}' is null then
    return '{"error":"validation"}';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 127));
  select array_agg(id) into older from (select id from public.flow_proposals where user_id=u and from_area='capture'
    and from_id=a#>>'{from,id}' and status='pending' order by created_at,id for update) p;
  result := public.flow_proposal(u,'propose',a);
  if result ? 'error' then return result; end if;
  foreach old in array coalesce(older,'{}') loop
    if public.flow_proposal(u,'reject',jsonb_build_object('id',old)) ? 'error' then raise serialization_failure; end if;
  end loop;
  return result;
end $$;
revoke execute on function public.capture_breakdown(uuid,text,jsonb) from public, anon, authenticated;

-- A rollback gives every waiting sign-out an endless age (undo of account-reconnect), so that no worker on the way
-- back or forward drops it. Now the retry worker is here again and takes what belongs to a living person.
insert into public.account_retries select r.id from public.executor_retired r join auth.users person on person.id=r.user_id
  where r.created_at='infinity' on conflict do nothing;
update public.executor_retired set created_at=clock_timestamp() where created_at='infinity';
alter table public.executor_retired alter column created_at set default clock_timestamp();

do $$
declare
  edit record;
  body text;
begin
  for edit in select * from (values
    ('public.connect_mcp(text,text,jsonb)'::regprocedure,
      $old$     returning * into n;
   return jsonb_build_object('note',public.connect_note(n));$old$,
      $new$     returning * into n;
   perform public.connect_note_tasks(u,n.id,a,true);
   return jsonb_build_object('note',public.connect_note(n));$new$),
    ('public.connect_mcp(text,text,jsonb)'::regprocedure,
      $old$   update public.notes set title=coalesce(a->>'title',title),body=coalesce(a->>'body',body),$old$,
      $new$   perform public.connect_note_tasks(u,(a->>'noteId')::uuid,a,false);
   update public.notes set title=coalesce(a->>'title',title),body=coalesce(a->>'body',body),$new$),
    ('public.flow_proposal_page(uuid,text,uuid,jsonb)'::regprocedure,
      $old$    revision=coalesce(revision,0)+1,updated_at=greatest(updated_at+1,stamp) where user_id=u and id=note;
$old$,
      $new$    revision=coalesce(revision,0)+1,updated_at=greatest(updated_at+1,stamp) where user_id=u and id=note;
  perform public.move_note_tasks(u,note,case op when 'undo' then p->>'before' else p->>'after' end);
$new$),
    ('public.connect_needs_you(uuid,jsonb)'::regprocedure,
      $old$ return jsonb_build_object('jobs',coalesce($old$,
      $new$ if a ? 'id' then
   return jsonb_build_object('job',(select jsonb_build_object('id',j.id,'state',j.state)
     from public.connect_jobs j where j.user_id=u and j.id=(a->>'id')::uuid));
 end if;
 return jsonb_build_object('jobs',coalesce($new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$  if op not in ('get','post',$old$,
      $new$  if op in ('get','approvals') then perform public.room_cards_back(u); end if;
  if op='decide' and a ? 'turn' then return public.room_yes(u,a); end if;
  if op not in ('get','post',$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$        and (a->>'handle' is null or g.handle=a->>'handle') and (tid is null or k=tid);
$old$,
      $new$        and (a->>'handle' is null or g.handle=a->>'handle') and (tid is null or k=tid)
        and (a->'turns' is null or a->'turns' ? k);
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$e.value::timestamptz<=clock_timestamp() as expired
$old$,
      $new$e.value::timestamptz<=clock_timestamp()
      -- What the person ends now, by Stop or by removing the agent, is not told as run out.
      and e.key<>all(coalesce(wanted,'{}')) and not (op='remove_agent' and g.handle=a->>'handle') as expired
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    if t.expired or t.key=any(wanted) then
$old$,
      $new$    if t.expired or t.key=any(wanted) then
      perform public.room_turn_went(u,rid,t.key,case when t.expired then 'expired' else 'stopped' end);
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    update public.room_agents set turns='{}',status='idle'
$old$,
      $new$    perform public.room_turn_went(u,rid,k,'notice') from public.room_agents g, jsonb_object_keys(g.turns) k
      where g.user_id=u and g.room_id=rid and g.deleted_at is null and g.handle=a->>'handle';
    update public.room_agents set turns='{}',owners='{}',status='idle'
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$set turns=turns-t.key, updated_at=clock_timestamp(),$old$,
      $new$set turns=turns-t.key, owners=owners-t.key, updated_at=clock_timestamp(),$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$      turns=coalesce(g.turns,'{}')||jsonb_build_object(x.value,clock_timestamp()+lease)
$old$,
      $new$      turns=coalesce(g.turns,'{}')||jsonb_build_object(x.value,clock_timestamp()+lease),
      owners=g.owners||jsonb_build_object(x.value,null)
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$      return jsonb_build_object('message',to_jsonb(receipt)-'user_id','replayed',true);
$old$,
      $new$      return jsonb_build_object('message',to_jsonb(receipt)-'user_id'-'turns','replayed',true)
        ||case when receipt.turns is null then '{}' else jsonb_build_object('turns',receipt.turns) end;
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    return jsonb_build_object('message',to_jsonb(receipt)-'user_id');
$old$,
      $new$    -- What needs a yes first gets its card together with the message, so a retry never finds one without the other.
    -- An agent that left in the meantime has no turn. That is said with the message, so the send is never left open.
    insert into public.room_messages(user_id,room_id,sender_kind,verb,body)
      select u,rid,'system','report','@'||g.handle||' was removed before it answered.'
      from jsonb_each_text(a->'turns') x join public.room_agents g on g.id=x.key::uuid and g.user_id=u and g.room_id=rid
      where g.deleted_at is not null;
    update public.room_messages set turns=(select jsonb_object_agg(x.value,case when g.deleted_at is not null then 'notice' end)
      from jsonb_each_text(a->'turns') x left join public.room_agents g on g.id=x.key::uuid and g.user_id=u and g.room_id=rid)
      where id=receipt.id;
    with made as (insert into public.room_approvals(user_id,room_id,message_id,reason,payload)
      select u,rid,receipt.id,c->>'reason',c->'payload' from jsonb_array_elements(a->'cards') c returning *)
      select coalesce(jsonb_agg(to_jsonb(made)-'user_id'),'[]') into result from made;
    return jsonb_build_object('message',to_jsonb(receipt)-'user_id'-'turns','cards',result);
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$          then clock_timestamp()+lease end)
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
$old$,
      $new$          then clock_timestamp()+lease end),
      owners=case when tid is null or a->>'worker' is null then owners
        else owners||jsonb_build_object(tid,jsonb_build_object('by',a->>'worker','asked',true)) end
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and (tid is null or turns is null or not turns ? tid or owners->tid->>'by' is not distinct from a->>'worker')
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    update public.room_agents set turns=turns-tid,updated_at=clock_timestamp(),
$old$,
      $new$    update public.room_agents set turns=turns-tid,owners=owners-tid,updated_at=clock_timestamp(),
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$        and turns ? tid and (a->>'phase' is distinct from 'callback' or kind='webhook')
$old$,
      $new$        and turns ? tid and (a->>'phase' is distinct from 'callback' or kind='webhook')
        and (a->>'phase' is not distinct from 'callback' or owners->tid->>'by' is not distinct from a->>'worker'
          or (owners->tid->>'by' is null and op='post' and a->>'sender_kind'='system'))
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$  return public.room_before_once(u,op,a);
end $old$,
      $new$  result := public.room_before_once(u,op,a);
  if tid is not null then
    -- A turn ends only together with what was saved for it. Else nothing happened, and its worker can still say so.
    if result->>'message' is null and result->>'approval' is null then raise no_data_found; end if;
    perform public.room_turn_went(u,rid,tid,case when op='approval_add' or a->>'sender_kind'='agent' then 'answered' else 'notice' end);
  end if;
  return result;
end $new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    update public.room_agents set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease)
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and turns->>tid is not null;
    return jsonb_build_object('ok',found);
$old$,
      $new$    if a ? 'start' then
      -- One worker takes the turn. It may say so twice, but not after it went on to ask. Another one can follow it only
      -- by its name in from: a server names a worker that gave up and is known to have asked nobody.
      update public.room_agents set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease),
        owners=owners||jsonb_build_object(tid,jsonb_build_object('by',a->>'worker'))
        where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle' and turns->>tid is not null
          and a->>'worker' is not null and (owners->tid->>'by' is null or owners->tid->>'by'=a->>'from'
            or (owners->tid->>'by'=a->>'worker' and owners->tid->>'asked' is null));
      if not found then return '{"ok":false}'; end if;
      perform public.room_turn_went(u,rid,tid,null);
      return '{"ok":true}';
    elsif a ? 'release' then
      -- Nobody was asked: the turn of this yes ends, and the card waits again. Once it is asked, a yes is never given back.
      update public.room_agents set turns=turns-tid,owners=owners-tid,updated_at=clock_timestamp(),
        status=case when turns-tid='{}' then a->>'release' else 'working' end
        where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle' and turns ? tid
          and coalesce(owners->tid->>'by',a->>'worker')=a->>'worker' and owners->tid->>'asked' is null
          and exists(select from public.room_approvals where user_id=u and room_id=rid and turn_id=tid::uuid and not turn_asked);
      if not found then return '{"ok":false}'; end if;
      perform public.room_turn_went(u,rid,tid,'notice');
      return '{"ok":true}';
    end if;
    update public.room_agents set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease),
      owners=case when a->>'worker' is null then owners
        else owners||jsonb_build_object(tid,jsonb_build_object('by',a->>'worker','asked',true)) end
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and turns->>tid is not null and owners->tid->>'by' is not distinct from a->>'worker';
    if not found then return '{"ok":false}'; end if;
    if a->>'worker' is not null then perform public.room_turn_went(u,rid,tid,'asked'); end if;
    return '{"ok":true}';
$new$)
  ) edits(fn,original,replacement) loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %',edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
