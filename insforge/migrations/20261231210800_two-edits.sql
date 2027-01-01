-- Undo with insforge/undo/two-edits.sql. Existing callers retain their overloads.
create function public.flow_pages(u uuid, op text, a jsonb, previous_body text, previous_title text)
returns jsonb language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  n public.notes;
begin
  if u is null or op is distinct from 'save_tasks' then raise insufficient_privilege; end if;
  -- Same ordering as the block writer. A linked task can itself update the page.
  perform pg_advisory_xact_lock(hashtextextended(u::text, 127));
  perform t.id from public.tasks t join public.page_tasks p on p.task_id=t.id
    where t.user_id=u and (p.note_id=(a->>'noteId')::uuid or
      (p.start_pos=0 and p.block_id in (select elem#>>'{block,id}' from jsonb_array_elements(a->'tasks') elem)))
    order by t.id for update of t;
  select * into n from public.notes where user_id=u and id=(a->>'noteId')::uuid and deleted_at is null for update;
  if not found then return '{"error":"missing"}'; end if;
  if (n.title,n.body) is distinct from (previous_title,previous_body) then
    if n.title=a->>'title' and n.body=a->>'body' then
      return jsonb_build_object('saved',true,'noteId',n.id);
    end if;
    return '{"error":"stale"}';
  end if;
  -- Even an unchanged imported page may still need its task links indexed.
  return public.flow_pages(u,op,a,previous_body);
end $$;
revoke execute on function public.flow_pages(uuid,text,jsonb,text,text) from public, anon, authenticated;

-- Capture the displaced words in the very transaction that replaces them,
-- including writes by older clients. Keep history through a rollback.
create table if not exists public.edit_versions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  item uuid not null,
  words jsonb not null,
  changed timestamptz not null default clock_timestamp()
);
create index if not exists edit_versions_owner on public.edit_versions(user_id,id desc);
alter table public.edit_versions enable row level security;
revoke all on public.edit_versions from public, anon, authenticated;

create function public.remember_words() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  before_words jsonb;
  after_words jsonb;
begin
  select jsonb_object_agg(k,to_jsonb(old)->k), jsonb_object_agg(k,to_jsonb(new)->k)
    into before_words,after_words from unnest(tg_argv) k;
  if before_words is distinct from after_words then
    insert into public.edit_versions(user_id,kind,item,words) values(old.user_id,tg_table_name,old.id,before_words);
  end if;
  return new;
end $$;
revoke execute on function public.remember_words() from public, anon, authenticated;
create trigger remember_words after update on public.tasks for each row execute function public.remember_words('title','description','checklist');
create trigger remember_words after update on public.goals for each row execute function public.remember_words('title','description');
create trigger remember_words after update on public.calendar_events for each row execute function public.remember_words('title');
create trigger remember_words after update on public.habits for each row execute function public.remember_words('name','unit','after_label');
create trigger remember_words after update on public.notes for each row execute function public.remember_words('title','body');

create function public.flow_pages(u uuid, op text, a jsonb, edit_history boolean)
returns jsonb language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  v public.edit_versions;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if u is null or edit_history is not true then raise insufficient_privilege; end if;
  if op='versions' then
    return jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id::text,'kind',kind,'words',words,'changed',changed) order by id desc)
      from (select * from public.edit_versions where user_id=u and
        (a->>'before' is null or id<(a->>'before')::bigint) order by id desc limit 10) s),'[]'));
  end if;
  if op is distinct from 'restore_version' then raise insufficient_privilege; end if;
  select * into v from public.edit_versions where user_id=u and id=(a->>'id')::bigint;
  if not found then return '{"error":"missing"}'; end if;
  -- Never accept replacement text from the request. Restoring is itself reversible.
  case v.kind
    when 'tasks' then update public.tasks set title=v.words->>'title',description=v.words->>'description',
      checklist=nullif(v.words->'checklist','null'),updated_at=stamp where user_id=u and id=v.item and deleted_at is null;
    when 'calendar_events' then update public.calendar_events set title=v.words->>'title',updated_at=stamp
      where user_id=u and id=v.item and deleted_at is null;
    when 'goals' then update public.goals set title=v.words->>'title',description=v.words->>'description',updated_at=stamp
      where user_id=u and id=v.item and deleted_at is null;
    when 'habits' then update public.habits set name=v.words->>'name',unit=v.words->>'unit',
      after_label=v.words->>'after_label',updated_at=stamp where user_id=u and id=v.item and deleted_at is null;
    -- Make a separate page so restoration cannot replace linked tasks or a newer draft.
    when 'notes' then insert into public.notes(user_id,title,body,page_type,created_at,updated_at)
      values(u,v.words->>'title',v.words->>'body','plain',stamp,stamp);
    else return '{"error":"missing"}';
  end case;
  if not found then return '{"error":"missing"}'; end if;
  return '{"saved":true}';
end $$;
revoke execute on function public.flow_pages(uuid,text,jsonb,boolean) from public, anon, authenticated;
