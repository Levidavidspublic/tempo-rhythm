-- The Markdown is authoritative. Index writes from the editor, templates and proposal decisions alike.
create table public.note_links (
  from_note uuid not null references public.notes(id) on delete cascade,
  to_note uuid not null references public.notes(id) on delete cascade,
  heading text not null default '',
  primary key(from_note,to_note,heading)
);
create index note_links_back on public.note_links(to_note);
alter table public.note_links enable row level security;
revoke all on public.note_links from public, anon, authenticated;

create function public.pages_targets(owner_id uuid, source text)
returns table(target uuid, heading text)
language sql stable set search_path = pg_catalog, pg_temp as $$
  select distinct n.id, coalesce(m[2],'')
    from regexp_matches(source, '\]\(/notes/([0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12})(?:#([^()[:space:]]{1,200}))?\)', 'g') m
    -- Retain same-owner targets through soft removal. Reads filter removed pages.
    join public.notes n on n.id=m[1]::uuid and n.user_id=owner_id
$$;
create function public.pages_index_links() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  delete from public.note_links where from_note=new.id;
  if new.deleted_at is null then
    insert into public.note_links select new.id,target,heading from public.pages_targets(new.user_id,new.body);
  end if;
  return new;
end $$;
revoke execute on function public.pages_targets(uuid,text), public.pages_index_links() from public, anon, authenticated;
create trigger pages_index after insert or update of body,deleted_at on public.notes
  for each row execute function public.pages_index_links();
insert into public.note_links select n.id,l.target,l.heading from public.notes n
  cross join lateral public.pages_targets(n.user_id,n.body) l where n.deleted_at is null;

create function public.pages_ref(n public.notes) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('id',n.id,'title',n.title,'pageType',coalesce(n.page_type,'plain'),'date',n.date)
$$;
revoke execute on function public.pages_ref(public.notes) from public, anon, authenticated;

create or replace function public.flow_pages(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  n public.notes%rowtype;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  day date;
  made boolean;
  cap integer;
begin
  if u is null then raise insufficient_privilege; end if;
  if op='open_daily' then
    day := public.flow_proposal_day(a,'date');
    if day is null then raise invalid_parameter_value; end if;
    insert into public.notes(user_id,title,body,page_type,period_type,date,created_at,updated_at)
      values(u,a->>'date','## ' || (a->>'date') || E'\n\nOne small priority','daily','daily',day,stamp,stamp)
      on conflict do nothing returning * into n;
    made := found;
    if not made then
      select * into n from public.notes where user_id=u and date=day and page_type='daily' and deleted_at is null;
      if not found then return '{"error":"conflict"}'; end if;
    end if;
    return jsonb_build_object('note',public.pages_ref(n)||jsonb_build_object('body',n.body),'created',made);
  elsif op='find' then
    perform public.flow_proposal_text(a,'text',500);
    cap := coalesce(public.flow_proposal_int(a,'limit'),30);
    if a->>'text' is null or cap not between 1 and 100 then raise invalid_parameter_value; end if;
    return jsonb_build_object('notes',coalesce((select jsonb_agg(t.ref) from (
      select public.pages_ref(p) ref from public.notes p where p.user_id=u and p.deleted_at is null
        and (strpos(lower(p.title),lower(a->>'text'))>0 or strpos(lower(p.body),lower(a->>'text'))>0)
        order by p.updated_at desc,p.id limit cap) t),'[]'));
  elsif op in ('links','draft') then
    if op='draft' then
      perform public.flow_proposal_text(a,'ask',4000,true);
      if not a ? 'noteId' then return '{"note":null}'; end if;
    end if;
    select * into n from public.notes where user_id=u and id=public.flow_proposal_text(a,'noteId',36,true)::uuid and deleted_at is null;
    if not found then return '{"error":"missing"}'; end if;
    if op='draft' then
      return jsonb_build_object('note',public.pages_ref(n)||jsonb_build_object('body',n.body));
    end if;
    return jsonb_build_object(
      'out',coalesce((select jsonb_agg(public.pages_ref(p) order by p.title,p.id) from public.notes p
        where p.user_id=u and p.deleted_at is null and p.id in (select to_note from public.note_links where from_note=n.id)),'[]'),
      'back',coalesce((select jsonb_agg(public.pages_ref(p) order by p.title,p.id) from public.notes p
        where p.user_id=u and p.deleted_at is null and p.id in (select from_note from public.note_links where to_note=n.id)),'[]'));
  end if;
  return '{"error":"validation"}';
exception when data_exception then return '{"error":"validation"}';
end $$;
