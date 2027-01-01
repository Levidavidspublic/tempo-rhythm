-- Only a person can move a line out of private memory. A link needs its own grant too.
alter table public.memories drop constraint memories_visibility_check,
  add constraint memories_visibility_check check (visibility='private' or
    (visibility='linked' and agent_handle is not distinct from 'linked' and room_id is null)),
  add column suggested_by text;
alter table public.agent_links add column reads_memory boolean not null default false;

-- Suggestions stay in the link inbox until Keep. They never enter Coach's context.
create function public.agent_knows(u uuid,h text,op text,a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  k public.agent_links;
  person uuid := u;
  target uuid := (a->>'id')::uuid;
  old public.memories;
  author text;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  answer jsonb;
begin
  if u is null then
    select * into k from public.agent_links where digest=h for update;
    if not found or k.stopped or k.expires<=clock_timestamp() then return '{"status":401}'; end if;
    person := k.user_id;
  elsif h is not null then return '{"status":403}';
  end if;
  if not public.connect_allowed(person)
     or exists(select from public.agent_accounts where user_id=person)
     or exists(select from public.account_gate where user_id=person and legacy_convex_id like 'agent:%')
    then return '{"status":403}'; end if;

  if u is not null and op='allow' and a->'yes'='false'::jsonb then
    update public.agent_links set reads_memory=false where user_id=u and id=target;
    return '{}';
  end if;
  if not public.ways_agent_access(person) then return '{"status":403}'; end if;
  if u is null then
    if op='suggest_memory' and 'propose'=any(k.rights) then
      if length(btrim(a->>'words')) between 1 and 2000 and a->'private'='false'::jsonb then
        insert into public.agent_letters(link,kind,words) values(k.id,op,a->>'words');
        return '{"suggested":true}';
      end if;
      return '{"status":422}';
    end if;
    if op is distinct from 'read_memory' or not k.reads_memory then return '{"status":403}'; end if;
  end if;

  if op in ('list','read_memory') then
    with candidates as (
      select m.id,m.created_at,m.updated_at,m.content,m.visibility,m.suggested_by,
        m.source_message_id is not null as coach,m.imported_at is not null as imported
      from public.memories m where m.user_id=person and m.room_id is null and m.deleted_at is null
        and m.superseded_by is null and m.valid_to is null
        and (u is not null or (m.visibility='linked' and m.agent_handle='linked'))
        and (a->>'after' is null or (m.created_at,m.id)<(select created_at,id from public.memories
          where user_id=person and id=(a->>'after')::uuid))
      order by m.created_at desc,m.id desc limit 21
    ), page as (select * from candidates order by created_at desc,id desc limit 20)
    select jsonb_build_object('lines',coalesce(jsonb_agg(to_jsonb(p) order by created_at desc,id desc),'[]'),
      'next',case when (select count(*) from candidates)>20 then
        (select id from page order by created_at,id limit 1) end)
      into answer from page p;
    if u is null or a->>'after' is not null then return answer; end if;
    return answer || jsonb_build_object(
      'links',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',program,'yes',reads_memory)
        order by created desc,id) from public.agent_links where user_id=u and not stopped and expires>clock_timestamp()),'[]'),
      'suggestions',coalesce((select jsonb_agg(s) from (
        select e.id,e.words,l.program as name from public.agent_letters e join public.agent_links l on l.id=e.link
        where l.user_id=u and e.kind='suggest_memory' order by e.sent desc,e.id desc limit 20) s),'[]'));
  end if;
  if op='allow' then
    update public.agent_links set reads_memory=true where user_id=u and id=target and not stopped and expires>clock_timestamp();
    if not found then return '{"status":409}'; end if;
    return '{}';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('coach-memory:'||u::text,0));
  if op in ('keep','dismiss') then
    delete from public.agent_letters e using public.agent_links l where l.id=e.link and l.user_id=u
      and e.id=target and e.kind='suggest_memory' and (op='dismiss' or e.words=a->>'words')
      returning l.program into author;
    if not found then return '{"status":409}'; end if;
    if op='dismiss' then return '{}'; end if;
  elsif op in ('edit','delete') then
    select * into old from public.memories where user_id=u and id=target and room_id is null
      and deleted_at is null and updated_at=(a->>'version')::bigint for update;
    if not found then return '{"status":409}'; end if;
    if op='delete' then
      perform public.coach_supersede(u,target,null);
      return '{}';
    end if;
  elsif op is distinct from 'add' then return '{"status":400}';
  end if;
  insert into public.memories(id,user_id,content,sector,salience,decay_rate,last_accessed,access_count,
      agent_handle,visibility,suggested_by,valid_from,created_at,updated_at)
    values((a->>'requestId')::uuid,u,a->>'words',coalesce(old.sector,'general'),1,0,stamp,0,
      'linked',case when a->'private'='false'::jsonb then 'linked' else 'private' end,author,stamp,stamp,stamp);
  if old.id is not null then perform public.coach_supersede(u,target,(a->>'requestId')::uuid); end if;
  return '{}';
exception when unique_violation then
  if exists(select from public.memories where user_id=u and id=(a->>'requestId')::uuid
    and content=a->>'words' and deleted_at is null) then return '{}'; end if;
  return '{"status":409}';
end $$;
revoke all on function public.agent_knows(uuid,text,text,jsonb) from public,anon,authenticated;
