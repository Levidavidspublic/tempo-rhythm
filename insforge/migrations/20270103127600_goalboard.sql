-- The goal dashboard. No public relation, search index, change feed or general export: see flow_goals below.
-- Safe to run twice and after insforge/undo/goalboard.sql, which keeps the rows here. Changes no existing row.
create schema if not exists goal_board;
revoke all on schema goal_board from public, anon, authenticated;

-- An ordinary goal keeps its title and date in its own row of public.goals. A private one has no row there.
-- begun: the person said that nothing is done yet. Until then nothing is known.
create table if not exists goal_board.boards (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  goal_id uuid unique references public.goals(id) on delete cascade,
  goal_stamp bigint,
  kind text not null check (kind in ('goal','area')),
  title text check (char_length(title) between 1 and 300),
  day date,
  means text not null default '' check (char_length(means) <= 1000),
  begun boolean not null default false,
  rev integer not null default 1,
  created_at timestamptz not null default clock_timestamp(),
  removed_at bigint,
  primary key (owner_id,id),
  check ((goal_id is null) = (title is not null)),
  check (goal_id is null or (kind = 'goal' and day is null))
);
create table if not exists goal_board.parts (
  owner_id uuid not null,
  board_id uuid not null,
  id uuid not null default gen_random_uuid(),
  batch uuid not null,
  pos integer not null,
  title text not null check (char_length(title) between 1 and 300),
  primary key (owner_id,board_id,id),
  foreign key (owner_id,board_id) references goal_board.boards(owner_id,id) on delete cascade
);
-- task_id has no foreign key: a removed task leaves a plain tick, or what was finished.
-- done and total count things. A tick has a total of 1, steps one each, a count its own. Null is not known.
-- days: how many of the finished things belong to which day, {"2027-01-03": 2}.
create table if not exists goal_board.items (
  owner_id uuid not null,
  board_id uuid not null,
  part_id uuid not null,
  id uuid not null default gen_random_uuid(),
  pos integer not null,
  title text not null check (char_length(title) between 1 and 300),
  kind text not null check (kind in ('tick','count','steps')),
  task_id uuid,
  medicine boolean not null default false,
  done integer check (done >= 0),
  total integer check (total > 0),
  steps jsonb check (jsonb_typeof(steps) = 'array'),
  days jsonb not null default '{}' check (jsonb_typeof(days) = 'object'),
  said text check (said in ('you','task','agent')),
  proof text,
  accepted_at timestamptz,
  rev integer not null default 1,
  primary key (owner_id,board_id,id),
  foreign key (owner_id,board_id,part_id) references goal_board.parts(owner_id,board_id,id) on delete cascade,
  check (done <= total),
  check (kind = 'count' or (done is not null and total is not null)),
  check (kind <> 'tick' or total = 1),
  check ((kind = 'steps') = (steps is not null)),
  check (kind = 'tick' or task_id is null),
  check (not (medicine and kind = 'steps'))
);
create index if not exists items_in_order on goal_board.items (owner_id,board_id,part_id,pos);
-- One task counts once in a goal.
create unique index if not exists items_one_task on goal_board.items (owner_id,board_id,task_id) where task_id is not null;
create index if not exists items_of_task on goal_board.items (owner_id,task_id) where task_id is not null;
-- before and rev: the row before, and the revision after. Only the newest line can be taken back.
create table if not exists goal_board.log (
  id bigint generated always as identity primary key,
  owner_id uuid not null,
  board_id uuid not null,
  item_id uuid,
  what text not null check (what in ('make','add','begin','tick','untick','count','item','edit','remove','undo','task')),
  before jsonb not null default '{}',
  rev integer,
  at timestamptz not null default clock_timestamp(),
  foreign key (owner_id,board_id) references goal_board.boards(owner_id,id) on delete cascade
);
create index if not exists log_newest on goal_board.log (owner_id,board_id,id desc);
-- For agents, later. Nothing writes here yet: a report waits for the person, and a goal is closed until allowed.
create table if not exists goal_board.claims (
  owner_id uuid not null,
  board_id uuid not null,
  item_id uuid not null,
  id uuid not null default gen_random_uuid(),
  agent text not null,
  proof text not null,
  at timestamptz not null default clock_timestamp(),
  accepted boolean,
  primary key (owner_id,id),
  foreign key (owner_id,board_id,item_id) references goal_board.items(owner_id,board_id,id) on delete cascade
);
create table if not exists goal_board.grants (
  owner_id uuid not null,
  board_id uuid not null,
  agent text not null,
  at timestamptz not null default clock_timestamp(),
  primary key (owner_id,board_id,agent),
  foreign key (owner_id,board_id) references goal_board.boards(owner_id,id) on delete cascade
);
alter table goal_board.boards enable row level security;
alter table goal_board.parts enable row level security;
alter table goal_board.items enable row level security;
alter table goal_board.log enable row level security;
alter table goal_board.claims enable row level security;
alter table goal_board.grants enable row level security;
revoke all on all tables in schema goal_board from public, anon, authenticated;

create or replace function goal_board.zone(u uuid) returns text
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce((select time_zone from public.user_preferences where user_id=u and deleted_at is null),
    (select s.zone from public.zone_seen s where s.user_id=u), 'UTC')
$$;

-- The first finish of a repeating task stays when its next turn opens.
create or replace function goal_board.repeats(t public.tasks) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select t.repeat_cfg_id is not null or exists(
    select from public.repeat_slots r where r.user_id=t.user_id and r.task_id=t.id and r.series is not null)
$$;

-- From `was` to `now_done` finished things. More belong to `day`. Less leave the newest days first.
create or replace function goal_board.moved(days jsonb, was integer, now_done integer, day date) returns jsonb
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  change integer := coalesce(now_done,0)-coalesce(was,0);
  key text;
  here integer;
begin
  if change > 0 then
    return days || jsonb_build_object(day::text, coalesce((days->>day::text)::integer,0)+change);
  end if;
  for key in select k from jsonb_object_keys(days) k order by k desc loop
    exit when change = 0;
    here := least((days->>key)::integer, -change);
    change := change+here;
    if here = (days->>key)::integer then days := days-key;
    else days := days || jsonb_build_object(key,(days->>key)::integer-here); end if;
  end loop;
  return days;
end $$;

create or replace function goal_board.item_view(i goal_board.items) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('id',i.id,'part',i.part_id,'title',i.title,'rev',i.rev,'medicine',i.medicine,
      'finished',coalesce(i.done=i.total,false),'said',case when i.done>0 then i.said end)
    || case when i.kind='count' then jsonb_build_object('kind','count','have',i.done,'total',i.total)
         when i.kind='steps' then jsonb_build_object('kind','steps','steps',i.steps)
         when exists(select from public.tasks t where t.user_id=i.owner_id and t.id=i.task_id
           and t.deleted_at is null and t.status<>'cancelled') then jsonb_build_object('kind','task','task',i.task_id)
         else '{"kind":"tick"}' end
$$;

create or replace function goal_board.offer(u uuid, k uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select case when l.what not in ('undo','task') then
      jsonb_build_object('id',l.id::text,'what',l.what,'item',l.item_id) end
    from goal_board.log l where l.owner_id=u and l.board_id=k order by l.id desc limit 1
$$;

create or replace function goal_board.view(u uuid, k uuid) returns jsonb
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  b goal_board.boards;
  g public.goals;
  tz text := goal_board.zone(u);
  today date := (clock_timestamp() at time zone tz)::date;
  parts jsonb;
  sums record;
  known boolean;
begin
  select * into b from goal_board.boards where owner_id=u and id=k and removed_at is null;
  if not found then return null; end if;
  if b.goal_id is not null then
    select * into g from public.goals where user_id=u and id=b.goal_id and deleted_at is null;
    if not found then return null; end if;
  end if;
  select coalesce(sum(done),0) as done, case when count(*)=count(total) then sum(total) end as total,
      coalesce(bool_or(done>0 or (kind='count' and done is not null)),false) as known
    into sums from goal_board.items where owner_id=u and board_id=k;
  known := b.begun or sums.known;
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'items',coalesce(n.items,0),
      'progress',jsonb_build_object('done',case when known then coalesce(n.done,0) end,'total',n.total)) order by p.pos),'[]')
    into parts from goal_board.parts p left join (
      select part_id,count(*) as items,sum(done) as done,case when count(*)=count(total) then sum(total) end as total
      from goal_board.items where owner_id=u and board_id=k group by part_id) n on n.part_id=p.id
    where p.owner_id=u and p.board_id=k;
  return jsonb_build_object('id',b.id,'kind',b.kind,'private',b.goal_id is null,'goal',b.goal_id,'rev',b.rev,
    'title',coalesce(g.title,b.title),'doneMeans',b.means,
    'date',case when b.goal_id is null then b.day else (to_timestamp(g.target_date/1000.0) at time zone tz)::date end,
    'progress',jsonb_build_object('done',case when known then sums.done end,'total',sums.total),
    'parts',parts,'undo',goal_board.offer(u,k),
    'days',(select jsonb_agg(jsonb_build_object('day',d.day,'finished',coalesce(f.n,0)) order by d.day)
      from (select today-s as day from generate_series(0,13) s) d left join (
        select e.key as day,sum(e.value::integer) as n from goal_board.items i, jsonb_each_text(i.days) e
        where i.owner_id=u and i.board_id=k and i.days<>'{}' group by e.key) f on f.day=d.day::text),
    -- The server also reads the linked task's title before it calls one of these the next step.
    'next',coalesce((select jsonb_agg(goal_board.item_view(c.item)||jsonb_build_object('taskTitle',c.words) order by c.p,c.i)
      from (select i as item,t.title as words,p.pos as p,i.pos as i from goal_board.items i
        join goal_board.parts p on p.owner_id=u and p.board_id=k and p.id=i.part_id
        left join public.tasks t on t.user_id=u and t.id=i.task_id
        where i.owner_id=u and i.board_id=k and not i.medicine and i.done is distinct from i.total
        order by p.pos,i.pos limit 20) c),'[]'));
end $$;

-- A linked task was finished or opened again anywhere in Tempo.
create or replace function goal_board.task_changed() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  i goal_board.items;
  day date;
  target integer := (new.status='done')::integer;
  ticking uuid := (public.transaction_note('goal_item')#>>'{}')::uuid;
begin
  -- The dashboard's own tick changes its item itself.
  if target=0 and goal_board.repeats(new) then return null; end if;
  for i in select * from goal_board.items where owner_id=new.user_id and task_id=new.id and done<>target
      and id is distinct from ticking
      order by board_id,id for update loop
    day := (clock_timestamp() at time zone goal_board.zone(new.user_id))::date;
    update goal_board.items set done=target,said=case when target=1 then 'task' end,rev=rev+1,
      days=goal_board.moved(i.days,i.done,target,day) where owner_id=i.owner_id and board_id=i.board_id and id=i.id;
    -- A goal that was just removed keeps its own Undo.
    insert into goal_board.log(owner_id,board_id,item_id,what,before,rev)
      select i.owner_id,i.board_id,i.id,'task',to_jsonb(i),i.rev+1 from goal_board.boards x
      where x.owner_id=i.owner_id and x.id=i.board_id and x.removed_at is null;
  end loop;
  return null;
end $$;
drop trigger if exists goal_board_task on public.tasks;
create trigger goal_board_task after update of status on public.tasks
  for each row when ((new.status='done')<>(old.status='done') and new.deleted_at is null)
  execute function goal_board.task_changed();

-- Only the server can call this. u comes from the signed-in session, never from the request.
create or replace function public.flow_goals(u uuid, op text, a jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  k uuid := (a->>'board')::uuid;
  b goal_board.boards;
  i goal_board.items;
  was goal_board.items;
  l goal_board.log;
  g public.goals;
  t public.tasks;
  stamp bigint := public.access_ms();
  tz text;
  today date;
  n integer;
  things integer;
  fresh uuid;
  mark boolean;
  old jsonb;
  previous jsonb;
  out jsonb;
begin
  if u is null or not public.connect_allowed(u) then return '{"error":"approval"}'; end if;
  if public.access_is_agent(u) then return '{"error":"forbidden"}'; end if;

  if op='list' then
    return jsonb_build_object('boards',coalesce((select jsonb_agg(jsonb_build_object(
        'id',v.id,'goal',v.goal_id,'kind',v.kind,'private',v.goal_id is null,'title',v.words,
        'progress',jsonb_build_object('done',case when v.begun or s.known then s.done end,'total',s.total)) order by v.created_at,v.id)
      from (select x.*,coalesce(goal.title,x.title) as words from goal_board.boards x
        left join public.goals goal on goal.id=x.goal_id and goal.user_id=u and goal.deleted_at is null
        where x.owner_id=u and x.removed_at is null and (x.goal_id is null or goal.id is not null)) v
      cross join lateral (select coalesce(sum(done),0) as done,case when count(*)=count(total) then sum(total) end as total,
        coalesce(bool_or(done>0 or (kind='count' and done is not null)),false) as known
        from goal_board.items where owner_id=u and board_id=v.id) s),'[]'));
  end if;

  tz := goal_board.zone(u);
  today := (clock_timestamp() at time zone tz)::date;

  if op='make' then
    if (select count(*) from goal_board.boards where owner_id=u and removed_at is null and id<>k)>=200 then
      return '{"error":"conflict"}'; end if;
    -- Lost answers are sent again. The same id makes one goal.
    if not exists(select from goal_board.boards where owner_id=u and id=k) then
      if not (a->>'private')::boolean then
        insert into public.goals(user_id,title,target_date,created_at,updated_at)
          values(u,a->>'title',extract(epoch from ((a->>'date')::date::timestamp at time zone tz))*1000,stamp,stamp)
          returning id into fresh;
      end if;
      insert into goal_board.boards(owner_id,id,goal_id,goal_stamp,kind,title,day,means)
        values(u,k,fresh,case when fresh is not null then stamp end,a->>'kind',
          case when fresh is null then a->>'title' end,case when fresh is null then (a->>'date')::date end,a->>'means');
      mark := true;
    end if;
  end if;

  if op in ('open','items') then
    select * into b from goal_board.boards where owner_id=u and id=k;
  else
    -- Not "for update": a line of the log for the same goal, written with a task, must not wait for us.
    select * into b from goal_board.boards where owner_id=u and id=k for no key update;
  end if;
  if not found or (b.removed_at is not null and op<>'undo') then return '{"error":"missing"}'; end if;
  if b.goal_id is not null then
    select * into g from public.goals where user_id=u and id=b.goal_id;
    if not found or (g.deleted_at is not null and b.removed_at is distinct from g.deleted_at) then
      return '{"error":"missing"}'; end if;
    -- The goal's title or date was changed in Goals: a screen that shows the older one hears it.
    if g.updated_at<>b.goal_stamp then
      update goal_board.boards set goal_stamp=g.updated_at,rev=rev+1 where owner_id=u and id=k returning * into b;
    end if;
  end if;

  if op='open' then return jsonb_build_object('board',goal_board.view(u,k)); end if;
  if op='items' then
    n := coalesce((a->>'after')::integer,-1);
    if not exists(select from goal_board.parts where owner_id=u and board_id=k and id=(a->>'part')::uuid) then
      return '{"error":"missing"}'; end if;
    with page as (select x as item,x.pos from goal_board.items x
      where x.owner_id=u and x.board_id=k and x.part_id=(a->>'part')::uuid and x.pos>n order by x.pos limit 101),
      shown as (select * from page order by pos limit 100)
    select jsonb_build_object('items',coalesce((select jsonb_agg(goal_board.item_view(s.item) order by s.pos) from shown s),'[]'),
      'more',case when (select count(*) from page)>100 then (select max(pos)::text from shown) end) into out;
    return out;
  end if;

  if op in ('begin','edit','remove') and b.rev is distinct from (a->>'rev')::integer then
    return jsonb_build_object('error','stale','board',goal_board.view(u,k)); end if;

  if op in ('make','add') then
    fresh := case when op='make' then k else (a->>'batch')::uuid end;
    if (op='add' and not exists(select from goal_board.parts where owner_id=u and board_id=k and batch=fresh)) or mark then
      select count(*) into n from goal_board.items where owner_id=u and board_id=k;
      select coalesce(sum(jsonb_array_length(p->'items')),0) into things from jsonb_array_elements(a->'parts') p;
      if things>2000 then raise check_violation; end if;
      if n+things>5000 or jsonb_array_length(a->'parts')+
        (select count(*) from goal_board.parts where owner_id=u and board_id=k)>400 then raise unique_violation; end if;
      select coalesce(max(pos)+1,0) into n from goal_board.parts where owner_id=u and board_id=k;
      insert into goal_board.parts(owner_id,board_id,batch,pos,title)
        select u,k,fresh,n+p.at::integer,p.part->>'title'
        from jsonb_array_elements(a->'parts') with ordinality p(part,at);
      -- A task that is not this person's, or not there, stops everything.
      if exists(select from jsonb_array_elements(a->'parts') p,jsonb_array_elements(p->'items') x
        where x->>'task' is not null and not exists(select from public.tasks where user_id=u
          and id=(x->>'task')::uuid and deleted_at is null and status<>'cancelled')) then raise no_data_found; end if;
      insert into goal_board.items(owner_id,board_id,part_id,pos,title,kind,task_id,medicine,done,total,steps,days,said)
        select u,k,p.id,x.at::integer,x.item->>'title',x.item->>'kind',(x.item->>'task')::uuid,(x.item->>'medicine')::boolean,
          v.done,(x.item->>'total')::integer,nullif(x.item->'steps','null'),
          case when task.status='done' and not (x.item->>'done')::integer>0 then goal_board.moved('{}',0,1,coalesce(
            (to_timestamp(task.completed_at/1000.0) at time zone tz)::date,today)) else '{}' end,
          case when v.done>0 then case when task.status='done' then 'task' else 'you' end end
        from jsonb_array_elements(a->'parts') with ordinality q(part,at)
        join goal_board.parts p on p.owner_id=u and p.board_id=k and p.batch=fresh and p.pos=n+q.at::integer
        cross join lateral jsonb_array_elements(q.part->'items') with ordinality x(item,at)
        left join public.tasks task on task.user_id=u and task.id=(x.item->>'task')::uuid
        cross join lateral (select case when task.status='done' then 1 else (x.item->>'done')::integer end as done) v;
      update goal_board.boards set rev=case when op='add' then rev+1 else rev end where owner_id=u and id=k returning * into b;
      insert into goal_board.log(owner_id,board_id,what,before,rev)
        values(u,k,op,jsonb_build_object('batch',fresh),b.rev);
    end if;

  elsif op='begin' then
    if not b.begun then
      update goal_board.boards set begun=true,rev=rev+1 where owner_id=u and id=k;
      insert into goal_board.log(owner_id,board_id,what,rev) values(u,k,op,b.rev+1);
    end if;

  elsif op='edit' then
    old := jsonb_build_object('title',coalesce(b.title,g.title),'means',b.means,'day',b.day,'target',g.target_date);
    if b.goal_id is not null then
      stamp := greatest(stamp,g.updated_at+1);
      update public.goals set updated_at=stamp,title=case when a ? 'title' then a->>'title' else title end,
        target_date=case when a ? 'date' then extract(epoch from ((a->>'date')::date::timestamp at time zone tz))*1000 else target_date end
        where user_id=u and id=b.goal_id and deleted_at is null and (a ? 'title' or a ? 'date') returning * into g;
    end if;
    update goal_board.boards set rev=rev+1,goal_stamp=coalesce(g.updated_at,goal_stamp),
      title=case when a ? 'title' and goal_id is null then a->>'title' else title end,
      day=case when a ? 'date' and goal_id is null then (a->>'date')::date else day end,
      means=case when a ? 'means' then a->>'means' else means end where owner_id=u and id=k;
    insert into goal_board.log(owner_id,board_id,what,before,rev) values(u,k,op,old,b.rev+1);

  elsif op='remove' then
    stamp := greatest(stamp,g.updated_at+1);
    update public.goals set deleted_at=stamp,updated_at=stamp where user_id=u and id=b.goal_id;
    update goal_board.boards set removed_at=stamp,goal_stamp=case when goal_id is not null then stamp end,rev=rev+1
      where owner_id=u and id=k;
    insert into goal_board.log(owner_id,board_id,what,rev) values(u,k,op,b.rev+1);
    return jsonb_build_object('gone',k,'undo',goal_board.offer(u,k));

  elsif op in ('tick','untick','count','item') then
    -- The task first, then the item: the same order as a tick in Today.
    select x.task_id into fresh from goal_board.items x where x.owner_id=u and x.board_id=k and x.id=(a->>'item')::uuid;
    if fresh is not null then
      select * into t from public.tasks where user_id=u and id=fresh and deleted_at is null and status<>'cancelled' for update;
    end if;
    select * into was from goal_board.items where owner_id=u and board_id=k and id=(a->>'item')::uuid for update;
    if not found then return '{"error":"missing"}'; end if;
    if was.rev is distinct from (a->>'rev')::integer or was.task_id is distinct from fresh then
      return jsonb_build_object('error','stale','board',goal_board.view(u,k),'item',goal_board.item_view(was)); end if;
    i := was;
    if op in ('tick','untick') then
      mark := op='tick';
      n := (a->>'step')::integer;
      if (was.kind='steps') is distinct from (n is not null) or was.kind='count' then return '{"error":"validation"}'; end if;
      if was.kind='steps' then
        if n not between 0 and jsonb_array_length(was.steps)-1 then return '{"error":"validation"}'; end if;
        i.steps := jsonb_set(was.steps,array[n::text,'done'],to_jsonb(mark));
        select count(*) into i.done from jsonb_array_elements(i.steps) s where (s->>'done')::boolean;
      else
        -- The first finish of a repeating task stays. Undo of the tick, or taking the link off, is the way back.
        if not mark and t.id is not null and goal_board.repeats(t) then
          return jsonb_build_object('board',goal_board.view(u,k),'item',goal_board.item_view(was)); end if;
        i.done := mark::integer;
        old := jsonb_build_object('task',to_jsonb(t.status),'completed',t.completed_at);
        if t.id is not null and (t.status='done')<>mark then
          stamp := greatest(stamp,t.updated_at+1);
          previous := public.swap_transaction_note('goal_item',to_jsonb(was.id));
          update public.tasks set status=case when mark then 'done' else 'todo' end,
            completed_at=case when mark then stamp end,updated_at=stamp where user_id=u and id=t.id;
          perform public.swap_transaction_note('goal_item',previous);
          old := old||jsonb_build_object('stamp',stamp);
        end if;
      end if;
      -- To take a tick back is to know where you are.
      if not mark and not b.begun then update goal_board.boards set begun=true where owner_id=u and id=k; end if;
    elsif op='count' then
      if was.kind<>'count' then return '{"error":"validation"}'; end if;
      i.done := (a->>'have')::integer;
      i.total := (a->>'total')::integer;
    else
      if a ? 'title' then i.title := a->>'title'; i.medicine := (a->>'medicine')::boolean; end if;
      if a ? 'task' then
        if was.kind<>'tick' then return '{"error":"validation"}'; end if;
        i.task_id := (a->>'task')::uuid;
        if i.task_id is not null and i.task_id is distinct from was.task_id then
          select * into t from public.tasks where user_id=u and id=i.task_id and deleted_at is null and status<>'cancelled';
          if not found then return '{"error":"missing"}'; end if;
          if t.status='done' and was.done=0 then
            i.done := 1;
            today := coalesce((to_timestamp(t.completed_at/1000.0) at time zone tz)::date,today);
          end if;
        end if;
      end if;
    end if;
    if to_jsonb(i) is distinct from to_jsonb(was) then
      if i.done is distinct from was.done then
        i.days := goal_board.moved(was.days,was.done,i.done,today);
        i.said := case when i.done>0 then case when op='item' then 'task' else 'you' end end;
      end if;
      update goal_board.items set title=i.title,medicine=i.medicine,task_id=i.task_id,done=i.done,total=i.total,
        steps=i.steps,days=i.days,said=i.said,rev=rev+1 where owner_id=u and board_id=k and id=was.id returning * into i;
      insert into goal_board.log(owner_id,board_id,item_id,what,before,rev)
        values(u,k,was.id,op,to_jsonb(was)||jsonb_build_object('linked',old),i.rev);
    end if;
    return jsonb_build_object('board',goal_board.view(u,k),'item',goal_board.item_view(i));

  elsif op='undo' then
    select * into l from goal_board.log where owner_id=u and board_id=k order by id desc limit 1;
    if l.id::text is distinct from a->>'undo' or l.what in ('undo','task') then
      return jsonb_build_object('error','stale','board',goal_board.view(u,k)); end if;
    if l.item_id is null and l.rev<>b.rev then
      return jsonb_build_object('error','stale','board',goal_board.view(u,k)); end if;
    if l.what='make' then
      stamp := greatest(stamp,g.updated_at+1);
      delete from goal_board.boards where owner_id=u and id=k;
      update public.goals set deleted_at=stamp,updated_at=stamp where user_id=u and id=b.goal_id;
      return jsonb_build_object('gone',k,'undo',null);
    elsif l.what='add' then
      delete from goal_board.parts where owner_id=u and board_id=k and batch=(l.before->>'batch')::uuid;
    elsif l.what='begin' then
      update goal_board.boards set begun=false where owner_id=u and id=k;
    elsif l.what in ('edit','remove') then
      if b.goal_id is not null then
        stamp := greatest(stamp,g.updated_at+1);
        update public.goals set updated_at=stamp,deleted_at=null,
          title=case when l.what='edit' then l.before->>'title' else title end,
          target_date=case when l.what='edit' then (l.before->>'target')::bigint else target_date end
          where user_id=u and id=b.goal_id;
        update goal_board.boards set goal_stamp=stamp where owner_id=u and id=k;
      elsif l.what='edit' then
        update goal_board.boards set title=l.before->>'title',day=(l.before->>'day')::date where owner_id=u and id=k;
      end if;
      update goal_board.boards set removed_at=null,means=case when l.what='edit' then l.before->>'means' else means end
        where owner_id=u and id=k;
    else
      was := jsonb_populate_record(null::goal_board.items,l.before-'linked');
      if was.task_id is not null then
        select * into t from public.tasks where user_id=u and id=was.task_id and deleted_at is null and status<>'cancelled' for update;
      end if;
      select * into i from goal_board.items where owner_id=u and board_id=k and id=l.item_id for update;
      if not found or i.rev<>l.rev then
        return jsonb_build_object('error','stale','board',goal_board.view(u,k)); end if;
      -- The task goes back too, unless its own next turn has begun since.
      if l.what in ('tick','untick') and t.id is not null and l.before->'linked' ? 'stamp'
        and t.status is distinct from l.before#>>'{linked,task}'
        and (t.updated_at=(l.before#>>'{linked,stamp}')::bigint or not goal_board.repeats(t)) then
        previous := public.swap_transaction_note('goal_item',to_jsonb(i.id));
        update public.tasks set status=l.before#>>'{linked,task}',completed_at=(l.before#>>'{linked,completed}')::bigint,
          updated_at=greatest(stamp,updated_at+1) where user_id=u and id=t.id;
        perform public.swap_transaction_note('goal_item',previous);
      end if;
      update goal_board.items set title=was.title,medicine=was.medicine,task_id=was.task_id,done=was.done,total=was.total,
        steps=was.steps,days=was.days,said=was.said,rev=rev+1 where owner_id=u and board_id=k and id=i.id;
    end if;
    if l.item_id is null then update goal_board.boards set rev=rev+1 where owner_id=u and id=k; end if;
    insert into goal_board.log(owner_id,board_id,item_id,what) values(u,k,l.item_id,'undo');
  else
    return '{"error":"validation"}';
  end if;
  return jsonb_build_object('board',goal_board.view(u,k));
exception
  when no_data_found then return '{"error":"missing"}';
  when unique_violation or foreign_key_violation then return '{"error":"conflict"}';
  when check_violation or not_null_violation then return '{"error":"validation"}';
end $$;
revoke execute on function public.flow_goals(uuid,text,jsonb) from public, anon, authenticated;
revoke execute on all functions in schema goal_board from public, anon, authenticated;
