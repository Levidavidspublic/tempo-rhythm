-- Install after agent-links and ways, in the same role as those functions.
-- Keep page access separate. Old task grants never imply access to pages.
create table public.ways_pages (
  link uuid primary key references public.agent_links on delete cascade,
  grants text[] not null check (grants <@ array['read_pages','add_page'])
);
create table public.ways_receipts (
  link uuid references public.agent_links on delete cascade,
  request_id uuid,
  job uuid not null,
  primary key (link, request_id)
);
alter table public.ways_pages enable row level security;
alter table public.ways_receipts enable row level security;
revoke all on public.ways_pages, public.ways_receipts from public, anon, authenticated;

create function public.ways_link(u uuid, h text, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  result jsonb;
  k public.agent_links;
  permissions text[];
  receipt uuid;
  item uuid;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if u is not null then
    if op='send' and a ? 'requestId' then
      -- The existing test takes the link lock and checks the owner and expiry.
      result := public.agent_link(u,h,'test',a);
      if result ? 'status' then return result; end if;
      select job into receipt from public.ways_receipts
        where link=(a->>'id')::uuid and request_id=(a->>'requestId')::uuid;
      if found then
        if exists(select from public.agent_letters where link=(a->>'id')::uuid and job=receipt
            and kind='send' and words=a->>'words') then
          return jsonb_build_object('job',receipt);
        end if;
        return '{"status":409}';
      end if;
      result := public.agent_link(u,h,op,a);
      if result ? 'job' then
        insert into public.ways_receipts values((a->>'id')::uuid,(a->>'requestId')::uuid,(result->>'job')::uuid);
      end if;
      return result;
    end if;
    result := public.agent_link(u,h,op,a);
    if result ? 'status' then return result; end if;
    if op='register' and a ? 'pages' then
      insert into public.ways_pages values((result->>'id')::uuid,array(select jsonb_array_elements_text(a->'pages')));
    elsif op='list' then
      select result || jsonb_build_object('links',coalesce(jsonb_agg(
        l || jsonb_build_object('rights',(l->'rights') || coalesce(to_jsonb(p.grants),'[]')) order by n),'[]'))
      into result from jsonb_array_elements(result->'links') with ordinality t(l,n)
        left join public.ways_pages p on p.link=(l->>'id')::uuid;
    elsif op='test' then
      return result || jsonb_build_object('rights',(result->'rights') ||
        coalesce((select to_jsonb(grants) from public.ways_pages where link=(a->>'id')::uuid),'[]'));
    end if;
    return result;
  end if;
  if op not in ('auth','read_pages','add_page','taken','done') then
    return public.agent_link(null,h,op,a);
  end if;
  result := public.agent_link(null,h,'auth','{}');
  if result ? 'status' then return result; end if;
  select * into strict k from public.agent_links where digest=h;
  if op in ('taken','done') then
    if exists(select from public.agent_letters where link=k.id and job=(a->>'job')::uuid
       and kind=op and words is not distinct from (a->>'words')) then
      return jsonb_build_object('job',a->>'job');
    end if;
    return public.agent_link(null,h,op,a);
  end if;
  select grants into permissions from public.ways_pages where link=k.id;
  if op='auth' then
    return result || jsonb_build_object('rights',(result->'rights') || coalesce(to_jsonb(permissions),'[]'));
  end if;
  if (op=any(permissions)) is not true then return '{"status":403}'; end if;
  if op='read_pages' then
    select jsonb_build_object('pages',coalesce(jsonb_agg(public.connect_note(n) order by n.id),'[]'))
      into result from (select * from public.notes where user_id=k.user_id and deleted_at is null
        and (a->>'after' is null or id>(a->>'after')::uuid) order by id limit 10) n;
  else
    insert into public.notes(user_id,title,body,page_type,ai_generated,created_at,updated_at)
      values(k.user_id,a->>'title',a->>'body','plain',true,stamp,stamp) returning id into item;
    result := jsonb_build_object('id',item);
  end if;
  insert into public.agent_letters(link,kind,words) values(k.id,op,a->>'title');
  return result;
end $$;
revoke execute on function public.ways_link(uuid,text,text,jsonb) from public,anon,authenticated;
