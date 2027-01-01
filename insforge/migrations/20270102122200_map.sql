-- Originals live outside the undo snapshot. No browser role can supply an owner.
create table public.mind_maps (
  user_id uuid primary key references auth.users(id) on delete cascade,
  board jsonb not null default '{"nodes":[],"cards":[]}',
  originals jsonb not null default '[]',
  previous jsonb,
  created_link jsonb,
  version int not null default 0
);
alter table public.mind_maps enable row level security;
revoke all on public.mind_maps from public,anon,authenticated;

create function public.flow_map(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  m public.mind_maps;
  target jsonb := a->'create';
  k uuid := (target->>'id')::uuid;
  title text := target->>'title';
  stamp bigint := public.access_ms();
  d date;
  relation text;
begin
  perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified for share of g;
  if not found then return '{"error":"approval"}'; end if;
  if op='read' then
    select * into m from public.mind_maps where user_id=u;
    if not found then return '{"nodes":[],"cards":[],"version":0,"undo":false,"originals":[]}'; end if;
  else
    insert into public.mind_maps(user_id) values(u) on conflict do nothing;
    select * into strict m from public.mind_maps where user_id=u for update;
    if m.version is distinct from (a->>'version')::int then return '{"error":"stale"}'; end if;
    if op='undo' and m.previous is not null then
      if m.created_link is not null then
        relation:=case m.created_link->>'kind' when 'page' then 'notes' when 'goal' then 'goals'
          when 'task' then 'tasks' when 'event' then 'calendar_events' end;
        -- Never undo over a later edit to a task, goal, event or page.
        execute format('update public.%I set deleted_at=$1,updated_at=$1
          where user_id=$2 and id=$3 and updated_at=$4 and deleted_at is null returning id',relation)
          into k using stamp,u,(m.created_link->>'id')::uuid,(m.created_link->>'stamp')::bigint;
        if k is null then return '{"error":"conflict"}'; end if;
      end if;
      update public.mind_maps set board=previous,previous=null,created_link=null,version=version+1
        where user_id=u returning * into m;
    elsif op='save' and jsonb_typeof(a->'board'->'nodes')='array'
        and jsonb_typeof(a->'board'->'cards')='array' then
      if target is not null then
        case target->>'kind'
          when 'task' then insert into public.tasks(id,user_id,title,status,priority,created_at,updated_at)
            values(k,u,title,'todo','medium',stamp,stamp);
          when 'goal' then insert into public.goals(id,user_id,title,created_at,updated_at)
            values(k,u,title,stamp,stamp);
          when 'page' then insert into public.notes(id,user_id,title,body,page_type,created_at,updated_at)
            values(k,u,title,'','plain',stamp,stamp);
          when 'event' then
            d:=(target->>'day')::date;
            insert into public.calendar_events(id,user_id,title,start_date,end_date,created_at,updated_at)
              values(k,u,title,d,d+1,stamp,stamp);
          else return '{"error":"validation"}';
        end case;
      end if;
      update public.mind_maps set previous=board,board=a->'board',version=version+1,
        originals=case when a ? 'raw' then originals||jsonb_build_array(a->>'raw') else originals end,
        created_link=target||jsonb_build_object('stamp',stamp)
        where user_id=u returning * into m;
    else return '{"error":"validation"}';
    end if;
  end if;
  return m.board||jsonb_build_object('version',m.version,'originals',m.originals,'undo',m.previous is not null);
end $$;
revoke all on function public.flow_map(uuid,text,jsonb) from public,anon,authenticated;
