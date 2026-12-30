-- Only project_admin calls this RPC. A bearer can never select the owner path.
create table public.agent_links (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 created timestamptz not null default clock_timestamp(),
 digest text unique not null,
 program text not null,
 rights text[] not null check (rights <@ array['read','propose','change']),
 expires timestamptz not null,
 stopped boolean not null default false,
 polled timestamptz,
 seen timestamptz
);
create table public.agent_letters (
 id uuid primary key default gen_random_uuid(),
 link uuid not null references public.agent_links(id) on delete cascade,
 sent timestamptz not null default clock_timestamp(),
 kind text not null,
 words text,
 job uuid,
 question uuid,
 check ((kind='reply') = (question is not null))
);
create index on public.agent_links(user_id,created desc,id desc);
create index agent_thread on public.agent_letters(link,sent desc,id desc);
create index on public.agent_letters(link,job,sent desc,id desc);
alter table public.agent_links enable row level security;
alter table public.agent_letters enable row level security;
revoke all on public.agent_links,public.agent_letters from public,anon,authenticated;

create function public.agent_link(u uuid,h text,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 k public.agent_links;
 j uuid;
 previous text;
 question_id uuid;
 answer jsonb := '{}';
 stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
 if u is not null then
   if h is not null or not public.connect_allowed(u) then return '{"status":403}'; end if;
   if op='list' then
     -- Look ahead one row at each level, before aggregating any history.
     with candidates as (
       select l.* from public.agent_links l
       where l.user_id=u and (a->>'link' is null or l.id=(a->>'link')::uuid)
         and (a->>'after' is null or (l.created,l.id) < (
           select created,id from public.agent_links where user_id=u and id=(a->>'after')::uuid))
       order by l.created desc,l.id desc limit 11
     ), page as (
       select * from candidates order by created desc,id desc limit 10
     )
     select jsonb_build_object(
       'next',case when (select count(*) from candidates)>10
         then (select id from page order by created,id limit 1) end,
       'links',coalesce(jsonb_agg((to_jsonb(l)-'digest'-'user_id'-'created') || history.items
         order by l.created desc,l.id desc),'[]'))
     into answer from page l cross join lateral (
       with entries as (
         select e.* from public.agent_letters e where e.link=l.id
           and (a->>'before' is null or (e.sent,e.id) < (
             select sent,id from public.agent_letters where link=l.id and id=(a->>'before')::uuid))
         order by e.sent desc,e.id desc limit 21
       ), batch as (
         select * from entries order by sent desc,id desc limit 20
       )
       select jsonb_build_object(
         'nextLetter',case when (select count(*) from entries)>20
           then (select id from batch order by sent,id limit 1) end,
         'letters',coalesce(jsonb_agg((to_jsonb(b)-'link') || jsonb_build_object(
           'answered',b.kind='asks' and exists(
             select from public.agent_letters newer where newer.link=l.id and newer.job=b.job
             and (newer.sent,newer.id)>(b.sent,b.id))) order by b.sent desc,b.id desc),'[]')
       ) items from batch b
     ) history;
     return answer;
   elsif op='register' then
     if (a->>'expires')::timestamptz <= now() then return '{"status":400}'; end if;
     insert into public.agent_links(user_id,digest,program,rights,expires)
     values(u,a->>'digest',a->>'program',array(select jsonb_array_elements_text(a->'rights')),(a->>'expires')::timestamptz)
     returning * into k;
     return jsonb_build_object('id',k.id);
   end if;
   select * into k from public.agent_links where user_id=u and id=(a->>'id')::uuid for update;
   if not found then return '{"status":404}'; end if;
   if op='stop' then
     update public.agent_links set stopped=true where id=k.id;
     return '{}';
   end if;
   if k.stopped or k.expires<=clock_timestamp() then return '{"status":410}'; end if;
   if op='test' then return jsonb_build_object('seen',k.seen,'polled',k.polled,'rights',k.rights); end if;
   if op='send' then
     j:=gen_random_uuid();
   elsif op='reply' then
     j:=(a->>'job')::uuid;
     select kind,id into previous,question_id from public.agent_letters
       where link=k.id and job=j order by sent desc,id desc limit 1;
     if previous is distinct from 'asks' or question_id is distinct from (a->>'question')::uuid then
       return '{"status":409}';
     end if;
   else return '{"status":400}';
   end if;
 else
   select * into k from public.agent_links where digest=h for update;
   if not found or k.stopped or k.expires<=clock_timestamp() then return '{"status":401}'; end if;
   if not public.connect_allowed(k.user_id) then return '{"status":403}'; end if;
   update public.agent_links set seen=clock_timestamp() where id=k.id;
   if op='auth' then return jsonb_build_object('rights',k.rights); end if;
   if op='inbox' then
     update public.agent_links set polled=clock_timestamp() where id=k.id;
     return jsonb_build_object('letters',coalesce((select jsonb_agg(to_jsonb(e)-'link' order by sent,id)
       from public.agent_letters e where e.link=k.id and job is not null and not exists
       (select from public.agent_letters d where d.link=k.id and d.job=e.job and d.kind='done')),'[]'));
   elsif op in ('taken','working','asks','done') then
     j:=(a->>'job')::uuid;
     select kind into previous from public.agent_letters where link=k.id and job=j order by sent desc,id desc limit 1;
     if previous is null or not ((previous='send' and op='taken') or
       (previous in ('taken','working','reply') and op in ('working','asks','done')))
       then return '{"status":409}'; end if;
   elsif op in ('read','propose','change') and op=any(k.rights) then
     if op='read' then
       select jsonb_build_object('tasks',coalesce(jsonb_agg(public.connect_task(t)),'[]')) into answer
       from public.tasks t where user_id=k.user_id and deleted_at is null;
     elsif op='change' then
       insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
       values(k.user_id,a->>'words','todo','medium',stamp,stamp) returning jsonb_build_object('id',id) into answer;
     end if;
   else return '{"status":403}';
   end if;
 end if;
 insert into public.agent_letters(link,kind,words,job,question) values(k.id,op,a->>'words',j,question_id);
 return answer || jsonb_build_object('job',j);
end $$;
revoke execute on function public.agent_link(uuid,text,text,jsonb) from public,anon,authenticated;
