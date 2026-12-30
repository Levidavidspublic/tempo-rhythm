-- Server access only, following flow_dashboards. File bytes never enter the search index.
create table public.search_keeps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  words text not null check(length(words) <= 20000),
  filename text check(length(filename) between 1 and 255),
  bytes bytea check(octet_length(bytes) between 1 and 307200),
  shelf text not null default 'Later' check(shelf in ('Later','Read','Ideas','Reference')),
  saved_at timestamptz not null default clock_timestamp(),
  check ((filename is null) = (bytes is null)),
  check (filename is not null or length(btrim(words)) > 0)
);
create index search_keeps_owner on public.search_keeps(user_id,saved_at desc);
create table public.search_recent (
  user_id uuid primary key references auth.users(id) on delete cascade,
  terms text[] not null check(cardinality(terms)<=8)
);
alter table public.search_keeps enable row level security;
alter table public.search_recent enable row level security;
revoke all on public.search_keeps,public.search_recent from public,anon,authenticated;

create function public.part_search(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  k uuid := (a->>'id')::uuid;
  q text := a->>'query';
  data jsonb;
begin
  perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified for update of g;
  if not found then return '{"error":"approval"}'; end if;
  if op='keep' then
    insert into public.search_keeps(user_id,words,filename,bytes)
      values(u,a->>'words',a->>'filename',decode(a->>'file','base64')) returning id into k;
  elsif op='download' then
    select jsonb_build_object('file',encode(bytes,'base64')) into data
      from public.search_keeps where user_id=u and id=k and bytes is not null;
    return coalesce(data,'{"error":"missing"}'::jsonb);
  elsif op='sort' then
    update public.search_keeps set shelf=a->>'shelf'
      where user_id=u and id=k and shelf=a->>'before';
    if not found then return '{"error":"conflict"}'; end if;
  elsif op='discard' then
    delete from public.search_keeps where user_id=u and id=k and shelf='Later';
    if not found then return '{"error":"conflict"}'; end if;
  elsif op='clear' then
    delete from public.search_recent where user_id=u;
  elsif op='restore' then
    insert into public.search_recent values(u,array(select jsonb_array_elements_text(a->'terms')))
      on conflict do nothing;
    if not found then return '{"error":"conflict"}'; end if;
  elsif op='find' then
    insert into public.search_recent values(u,array[q])
      on conflict(user_id) do update set terms=array_prepend(q,(array_remove(search_recent.terms,q))[1:7]);
    select jsonb_agg(x) into data from (
      select 'Tasks' as kind,id,title,description as body from public.tasks where user_id=u and deleted_at is null
      union all select 'Pages',id,title,body from public.notes where user_id=u and deleted_at is null
      union all select 'Talks',c.id,c.title,string_agg(m.content,E'\n' order by m.created_at,m.id)
        from public.conversations c left join public.messages m on m.conversation_id=c.id and m.user_id=u
          and m.deleted_at is null and m.role in ('user','assistant')
        where c.user_id=u and c.deleted_at is null group by c.id
      union all select 'Events',id,title,coalesce(start_date::text,to_timestamp(starts_at_ms/1000.0)::text)
        from public.calendar_events where user_id=u and deleted_at is null
      union all select 'Habits',id,name,cadence from public.habits where user_id=u and deleted_at is null
      union all select 'Study',id,title,body from public.flow_items where user_id=u and deleted_at is null and kind='card'
      union all select 'Study',s.id,s.name,string_agg(c.content,E'\n' order by c.ord)
        from public.sources s left join public.source_chunks c on c.source_id=s.id and c.user_id=u
        where s.user_id=u and s.archived_at is null group by s.id
      union all select 'Saved',id,coalesce(filename,left(words,80)),words from public.search_keeps where user_id=u
    ) x;
  elsif op<>'home' then return '{"error":"validation"}';
  end if;
  return jsonb_build_object('id',k,'items',coalesce(data,'[]'),
    'terms',coalesce((select terms from public.search_recent where user_id=u),'{}'),
    'saved',coalesce((select jsonb_agg(jsonb_build_object('id',id,'words',words,'filename',filename,'shelf',shelf)
      order by saved_at desc) from public.search_keeps where user_id=u),'[]'));
end $$;
revoke all on function public.part_search(uuid,text,jsonb) from public,anon,authenticated;
