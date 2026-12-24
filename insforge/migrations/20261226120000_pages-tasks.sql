-- Block identifiers are local to a note. Different notes can contain
-- identical imported Markdown without sharing a task or changing its text.
create table public.page_tasks (
  user_id uuid not null,
  note_id uuid not null,
  block_id text not null,
  task_id uuid not null unique,
  source text not null,
  start_pos integer not null,
  primary key (note_id, block_id),
  foreign key (user_id,note_id) references public.notes(user_id,id) on delete cascade,
  foreign key (user_id,task_id) references public.tasks(user_id,id) on delete cascade
);
alter table public.page_tasks enable row level security;
revoke all on public.page_tasks from public, anon, authenticated;

-- The fourth argument makes this an additive overload. The pages handler
-- supplies the validated fences and the previous body for a stale-write check.
create function public.flow_pages(u uuid, op text, a jsonb, previous_body text) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  n public.notes;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  item jsonb;
  data jsonb;
  key text;
  tid uuid;
  done boolean;
  due bigint;
begin
  if u is null or op is distinct from 'save_tasks' then raise insufficient_privilege; end if;
  select * into n from public.notes where user_id=u and id=(a->>'noteId')::uuid and deleted_at is null for update;
  if not found then return '{"error":"missing"}'; end if;
  if n.body is distinct from previous_body then return '{"error":"stale"}'; end if;

  -- Unlink removed blocks without discarding the person's task history.
  delete from public.page_tasks p where p.note_id=n.id and p.user_id=u and not exists
    (select from jsonb_array_elements(a->'tasks') t where t#>>'{block,id}'=p.block_id);
  for item in select * from jsonb_array_elements(a->'tasks') loop
    key := item#>>'{block,id}';
    data := item#>'{block,data}';
    done := data->>'status'='done';
    select task_id into tid from public.page_tasks where user_id=u and note_id=n.id and block_id=key;
    if not found then
      due := coalesce(floor(extract(epoch from (data->>'scheduledAt')::timestamptz)*1000)::bigint, (a->>'dueAt')::bigint);
      insert into public.tasks(user_id,title,status,priority,due_at,completed_at,created_at,updated_at)
        values(u,data->>'title',case when done then 'done' else 'todo' end,'medium',due,
          case when done then stamp end,stamp,stamp) returning id into tid;
    else
      -- Refresh the mapping below, after all status changes. Suppress the
      -- reverse edit for this row while saving its authoritative Markdown.
      update public.page_tasks set start_pos=0 where task_id=tid;
      update public.tasks set title=data->>'title',
        status=case when done then 'done' when status='done' then 'todo' else status end,
        completed_at=case when done then coalesce(completed_at,stamp) end, updated_at=stamp
        where user_id=u and id=tid and deleted_at is null and
          (title<>data->>'title' or (status='done')<>done);
    end if;
    insert into public.page_tasks values(u,n.id,key,tid,item->>'source',(item->>'start')::integer)
      on conflict (note_id,block_id) do update set source=excluded.source,start_pos=excluded.start_pos;
  end loop;
  update public.notes set title=a->>'title',body=a->>'body',updated_at=stamp where user_id=u and id=n.id;
  return '{"saved":true}';
end $$;
revoke execute on function public.flow_pages(uuid,text,jsonb,text) from public, anon, authenticated;

-- Mirror only the indexed fence. Identical examples inside code are inert.
create function public.pages_task_changed() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  link public.page_tasks;
  payload jsonb;
  replacement text;
  body_text text;
begin
  select * into link from public.page_tasks where task_id=new.id and user_id=new.user_id and start_pos>0;
  if not found then return new; end if;
  select body into body_text from public.notes where id=link.note_id and user_id=new.user_id for update;
  if substr(body_text,link.start_pos,length(link.source)) is distinct from link.source then return new; end if;
  payload := substring(link.source from '(?s)^[^\n]*\n(.*)\n```')::jsonb;
  payload := jsonb_set(payload,'{data,title}',to_jsonb(new.title));
  if (new.status='done')<>(old.status='done') then
    payload := jsonb_set(payload,'{data,status}',case when new.status='done' then '"done"'::jsonb else '"later"'::jsonb end);
    payload := jsonb_set(payload,'{data,doneAt}',case when new.status='done' then
      to_jsonb(to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) else 'null'::jsonb end);
  end if;
  replacement := E'```json tempo\n' || payload::text || E'\n```' || coalesce(substring(link.source from E'(\r?\n)$'),'');
  update public.notes set body=overlay(body_text placing replacement from link.start_pos for length(link.source)),
    updated_at=new.updated_at where id=link.note_id and user_id=new.user_id;
  update public.page_tasks set start_pos=start_pos+length(replacement)-length(link.source)
    where note_id=link.note_id and start_pos>link.start_pos;
  update public.page_tasks set source=replacement where task_id=new.id;
  return new;
end $$;
revoke execute on function public.pages_task_changed() from public, anon, authenticated;
create trigger pages_task_changed after update of status,title on public.tasks
  for each row when (new.title is distinct from old.title or (new.status='done')<>(old.status='done'))
  execute function public.pages_task_changed();
