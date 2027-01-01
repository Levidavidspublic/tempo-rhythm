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

-- Immutable destinations. Reconnecting always gets a new id, even for the same address.
create table public.ways_destinations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  protocol text not null check(protocol in ('mcp','a2a')),
  address text not null,
  expires timestamptz not null,
  stopped boolean not null default false
);
create index on public.ways_destinations(user_id, expires);
create table public.ways_answers (
  destination uuid references public.ways_destinations on delete cascade,
  request_id uuid,
  words text not null,
  started timestamptz not null default clock_timestamp(),
  answer text,
  primary key(destination,request_id)
);
alter table public.ways_destinations enable row level security;
alter table public.ways_answers enable row level security;
revoke all on public.ways_destinations, public.ways_answers from public,anon,authenticated;

create function public.ways_remote(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  d public.ways_destinations;
  previous public.ways_answers;
  wanted uuid := (a->>'requestId')::uuid;
begin
  if public.part_ways(u,'read','{}') ? 'error' then return '{"status":403}'; end if;
  if op='connect' then
    if (a->>'expires')::timestamptz <= clock_timestamp() then return '{"status":400}'; end if;
    insert into public.ways_destinations(user_id,protocol,address,expires)
      values(u,a->>'protocol',a->>'address',(a->>'expires')::timestamptz) returning * into d;
    return to_jsonb(d)-'user_id';
  elsif op='connections' then
    return jsonb_build_object('connections',coalesce((select jsonb_agg(to_jsonb(t)-'user_id' order by t.expires)
      from public.ways_destinations t where user_id=u and not stopped and expires>clock_timestamp()),'[]'));
  end if;
  select * into d from public.ways_destinations where user_id=u and id=(a->>'id')::uuid for update;
  if not found or d.stopped or d.expires<=clock_timestamp() then return '{"status":404}'; end if;
  if op='disconnect' then
    update public.ways_destinations set stopped=true where id=d.id;
    return '{"disconnected":true}';
  elsif op='lookup' then
    return to_jsonb(d)-'user_id';
  elsif d.protocol='a2a' and op='ask' then
    select * into previous from public.ways_answers where destination=d.id and request_id=wanted;
    if found then
      if previous.words is distinct from a->>'words' then return '{"status":409}'; end if;
      if previous.answer is not null then return jsonb_build_object('answer',previous.answer); end if;
      if previous.started > clock_timestamp()-interval '20 seconds' then return '{"status":409}'; end if;
      update public.ways_answers set started=clock_timestamp() where destination=d.id and request_id=wanted;
    else
      insert into public.ways_answers(destination,request_id,words) values(d.id,wanted,a->>'words');
    end if;
    return to_jsonb(d)-'user_id';
  elsif d.protocol='a2a' and op='finish' then
    update public.ways_answers set answer=coalesce(answer,a->>'answer')
      where destination=d.id and request_id=wanted returning * into previous;
    if found then return jsonb_build_object('answer',previous.answer); end if;
  end if;
  return '{"status":400}';
end $$;
revoke execute on function public.ways_remote(uuid,text,jsonb) from public,anon,authenticated;
