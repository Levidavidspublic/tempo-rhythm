-- Agent Hub tables (Tempo prototype P12, TRD 3.3). Additive only: six new tables, one new function.
-- Undo: insforge/undo/tempo_rooms.sql
-- File name: the contract says 20261221060000, but that time is taken by tempo-vectors (P09) and
-- 070000 by tempo-chat-extras (P11), so this file runs after them at 080000.
-- PR #2331 style: timestamptz with clock_timestamp(), user_id on every row, row security on,
-- no browser grants, and one service-role function room(u, op, a) that scopes every op to u.
-- Nothing is ever hard-deleted here: agents and rules get deleted_at, rooms get archived_at.
-- Handles: ^[a-z][a-z0-9-]{1,30}$ (2 to 31 characters), unique per room among active agents.
-- Reserved words (all, everyone, here, you, me, human, system) cannot be agent handles.
--
-- room(u, op, a):
--   create:       a = {title, purpose?, answer_rule?, max_hops?}  new room plus its brief (version 1).
--   list:         a = {archived?}  the user's rooms, newest activity first, up to 200.
--   get:          a = {id}  one room with its agents, rules, brief and newest 200 messages (oldest first).
--   add_agent:    a = {room, handle, display_name, kind, connection_ref?, model_label?, timeout_s?}
--                 {agent:null, error:'handle_taken'} when the handle is used in that room.
--   remove_agent: a = {room, handle}  sets deleted_at.
--   post:         a = {room, sender_kind, sender_handle?, verb, body, mentions?, hop?, task_id?, artifact?}
--                 an agent sender must be an active agent of that room.
--   set_status:   a = {room, handle, status}
--   rule_add:     a = {room, from_handle, to_handle, verbs, needs_approval}   ('*' allowed for handles)
--   rule_remove:  a = {room, rule}  sets deleted_at on that rule.
--   brief_get:    a = {room}
--   brief_put:    a = {room, version, purpose?, roles?, decisions?, open_questions?}
--                 writes only when version is the stored one; else {ok:false, conflict:true, brief:<current>}.
--   approval_add: a = {room, reason, payload?, message_id?, connect_job_id?}
--                 connect_job_id links an Executor "needs you" job instead of copying it.
--   approvals:    a = {room?}  pending approvals, one room or all rooms, oldest first, up to 100.
--   decide:       a = {id, decision: 'approved'|'declined'}  only a pending approval changes, once.
--   archive / unarchive: a = {id}
create table if not exists public.rooms(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 120),
  purpose text check (purpose is null or length(purpose) <= 2000),
  answer_rule text not null default 'conductor' check (answer_rule in ('conductor','all','none')),
  max_hops integer not null default 6 check (max_hops between 1 and 20),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz,
  constraint rooms_user_id_key unique (user_id, id)
);
create index if not exists rooms_by_user on public.rooms(user_id, updated_at desc);

create table if not exists public.room_agents(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  room_id uuid not null,
  handle text not null check (handle ~ '^[a-z][a-z0-9-]{1,30}$'
    and handle not in ('all','everyone','here','you','me','human','system')),
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  kind text not null check (kind in ('builtin','executor','webhook','mcp','email')),
  connection_ref text check (connection_ref is null or length(connection_ref) <= 200),
  model_label text check (model_label is null or length(model_label) <= 120),
  status text not null default 'idle' check (status in ('idle','working','waiting','failed','offline')),
  timeout_s integer not null default 120 check (timeout_s between 5 and 900),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  constraint room_agents_room_fk foreign key (user_id, room_id) references public.rooms(user_id, id)
);
create unique index if not exists room_agents_handle_live on public.room_agents(room_id, handle)
  where deleted_at is null;

create table if not exists public.room_messages(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  room_id uuid not null,
  sender_kind text not null check (sender_kind in ('human','agent','system')),
  sender_handle text check (sender_handle is null or sender_handle ~ '^[a-z][a-z0-9-]{1,30}$'),
  verb text not null default 'chat' check (verb in ('chat','instruct','report','ask')),
  body text not null check (length(body) between 1 and 20000),
  mentions text[] not null default '{}' check (cardinality(mentions) <= 20),
  hop integer not null default 0 check (hop between 0 and 100),
  task_id uuid,
  artifact jsonb check (artifact is null or length(artifact::text) <= 65536),
  created_at timestamptz not null default clock_timestamp(),
  constraint room_messages_user_id_key unique (user_id, id),
  constraint room_messages_room_fk foreign key (user_id, room_id) references public.rooms(user_id, id),
  constraint room_messages_agent_has_handle check (sender_kind <> 'agent' or sender_handle is not null)
);
create index if not exists room_messages_by_room on public.room_messages(user_id, room_id, created_at desc);

create table if not exists public.room_rules(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  room_id uuid not null,
  from_handle text not null check (from_handle = '*' or from_handle ~ '^[a-z][a-z0-9-]{1,30}$'),
  to_handle text not null check (to_handle = '*' or to_handle ~ '^[a-z][a-z0-9-]{1,30}$'),
  verbs text[] not null check (cardinality(verbs) between 1 and 4
    and verbs <@ array['chat','instruct','report','ask']::text[]),
  needs_approval boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  constraint room_rules_room_fk foreign key (user_id, room_id) references public.rooms(user_id, id)
);
create index if not exists room_rules_by_room on public.room_rules(user_id, room_id);

create table if not exists public.room_briefs(
  room_id uuid primary key,
  user_id uuid not null,
  purpose text check (purpose is null or length(purpose) <= 2000),
  roles jsonb not null default '[]' check (jsonb_typeof(roles) = 'array' and jsonb_array_length(roles) <= 50),
  decisions jsonb not null default '[]'
    check (jsonb_typeof(decisions) = 'array' and jsonb_array_length(decisions) <= 100),
  open_questions jsonb not null default '[]'
    check (jsonb_typeof(open_questions) = 'array' and jsonb_array_length(open_questions) <= 50),
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default clock_timestamp(),
  constraint room_briefs_size check (length(roles::text) + length(decisions::text) + length(open_questions::text) <= 65536),
  constraint room_briefs_room_fk foreign key (user_id, room_id) references public.rooms(user_id, id)
);

create table if not exists public.room_approvals(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  room_id uuid not null,
  message_id uuid,
  connect_job_id uuid,
  reason text not null check (reason in ('instruct','send','buy','post','delete','hop_limit','plan')),
  payload jsonb not null default '{}' check (length(payload::text) <= 32768),
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  created_at timestamptz not null default clock_timestamp(),
  decided_at timestamptz,
  constraint room_approvals_room_fk foreign key (user_id, room_id) references public.rooms(user_id, id),
  constraint room_approvals_message_fk foreign key (user_id, message_id) references public.room_messages(user_id, id)
);
create index if not exists room_approvals_pending on public.room_approvals(user_id, status, created_at);

alter table public.rooms enable row level security;
alter table public.room_agents enable row level security;
alter table public.room_messages enable row level security;
alter table public.room_rules enable row level security;
alter table public.room_briefs enable row level security;
alter table public.room_approvals enable row level security;
revoke all on table public.rooms from public, anon, authenticated;
revoke all on table public.room_agents from public, anon, authenticated;
revoke all on table public.room_messages from public, anon, authenticated;
revoke all on table public.room_rules from public, anon, authenticated;
revoke all on table public.room_briefs from public, anon, authenticated;
revoke all on table public.room_approvals from public, anon, authenticated;

create or replace function public.room(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 r public.rooms;
 ag public.room_agents;
 m public.room_messages;
 b public.room_briefs;
 ap public.room_approvals;
 rid uuid;
 want_archived boolean := coalesce((a->>'archived')::boolean,false);
begin
 if u is null or not public.connect_allowed(u) then raise insufficient_privilege; end if;
 a := coalesce(a,'{}'::jsonb);
 if op is null or op not in ('create','list','get','add_agent','remove_agent','post','set_status','rule_add','rule_remove','brief_get','brief_put','approval_add','approvals','decide','archive','unarchive') then raise invalid_parameter_value; end if;

 if op='create' then
   insert into public.rooms(user_id,title,purpose,answer_rule,max_hops)
   values(u,btrim(a->>'title'),nullif(btrim(a->>'purpose'),''),coalesce(a->>'answer_rule','conductor'),
     coalesce((a->>'max_hops')::int,6))
   returning * into r;
   insert into public.room_briefs(room_id,user_id,purpose) values(r.id,u,r.purpose);
   return jsonb_build_object('room',to_jsonb(r)-'user_id');

 elsif op='list' then
   return jsonb_build_object('rooms',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,
     'purpose',x.purpose,'answer_rule',x.answer_rule,'updated_at',x.updated_at,'archived_at',x.archived_at,
     'agents',(select count(*) from public.room_agents g where g.user_id=u and g.room_id=x.id and g.deleted_at is null),
     'pending',(select count(*) from public.room_approvals p where p.user_id=u and p.room_id=x.id and p.status='pending'))
     order by x.updated_at desc,x.id)
     from (select * from public.rooms where user_id=u and (archived_at is not null)=want_archived
       order by updated_at desc,id limit 200) x),'[]'::jsonb));

 elsif op in ('archive','unarchive') then
   update public.rooms set archived_at=case when op='archive' then clock_timestamp() else null end,
     updated_at=clock_timestamp()
     where user_id=u and id=(a->>'id')::uuid;
   return jsonb_build_object('ok',found);

 elsif op='approvals' then
   return jsonb_build_object('approvals',coalesce((select jsonb_agg(to_jsonb(x)-'user_id' order by x.created_at,x.id)
     from (select * from public.room_approvals where user_id=u and status='pending'
       and (a->>'room' is null or room_id=(a->>'room')::uuid) order by created_at,id limit 100) x),'[]'::jsonb));

 elsif op='decide' then
   if coalesce(a->>'decision','') not in ('approved','declined') then raise invalid_parameter_value; end if;
   update public.room_approvals set status=a->>'decision',decided_at=clock_timestamp()
     where user_id=u and id=(a->>'id')::uuid and status='pending' returning * into ap;
   if ap.id is null then return jsonb_build_object('ok',false,'approval',null); end if;
   return jsonb_build_object('ok',true,'approval',to_jsonb(ap)-'user_id');
 end if;

 -- Every op below works inside one room of this user.
 select * into r from public.rooms where user_id=u and id=coalesce(a->>'room',a->>'id')::uuid;
 if r.id is null then
   return jsonb_build_object('ok',false,'room',null,'agent',null,'message',null,'brief',null,'approval',null);
 end if;

 if op='get' then
   return jsonb_build_object('room',to_jsonb(r)-'user_id',
     'agents',coalesce((select jsonb_agg(to_jsonb(g)-'user_id'-'deleted_at' order by g.created_at,g.id)
       from public.room_agents g where g.user_id=u and g.room_id=r.id and g.deleted_at is null),'[]'::jsonb),
     'rules',coalesce((select jsonb_agg(to_jsonb(x)-'user_id'-'deleted_at' order by x.created_at,x.id)
       from public.room_rules x where x.user_id=u and x.room_id=r.id and x.deleted_at is null),'[]'::jsonb),
     'brief',(select to_jsonb(x)-'user_id' from public.room_briefs x where x.user_id=u and x.room_id=r.id),
     'messages',coalesce((select jsonb_agg(to_jsonb(x)-'user_id' order by x.created_at,x.id)
       from (select * from public.room_messages where user_id=u and room_id=r.id
         order by created_at desc,id desc limit 200) x),'[]'::jsonb));

 elsif op='brief_get' then
   return jsonb_build_object('brief',(select to_jsonb(x)-'user_id' from public.room_briefs x
     where x.user_id=u and x.room_id=r.id));
 end if;

 -- Writes below need a room that is not archived.
 if r.archived_at is not null then return jsonb_build_object('ok',false,'archived',true); end if;

 if op='add_agent' then
   begin
     insert into public.room_agents(user_id,room_id,handle,display_name,kind,connection_ref,model_label,timeout_s)
     values(u,r.id,a->>'handle',btrim(a->>'display_name'),a->>'kind',a->>'connection_ref',a->>'model_label',
       coalesce((a->>'timeout_s')::int,120))
     returning * into ag;
   exception when unique_violation then
     return jsonb_build_object('agent',null,'error','handle_taken');
   end;
   update public.rooms set updated_at=clock_timestamp() where id=r.id;
   return jsonb_build_object('agent',to_jsonb(ag)-'user_id'-'deleted_at');

 elsif op='remove_agent' then
   update public.room_agents set deleted_at=clock_timestamp(),updated_at=clock_timestamp()
     where user_id=u and room_id=r.id and handle=a->>'handle' and deleted_at is null;
   return jsonb_build_object('ok',found);

 elsif op='set_status' then
   update public.room_agents set status=a->>'status',updated_at=clock_timestamp()
     where user_id=u and room_id=r.id and handle=a->>'handle' and deleted_at is null returning * into ag;
   return jsonb_build_object('ok',ag.id is not null,'agent',case when ag.id is null then null
     else to_jsonb(ag)-'user_id'-'deleted_at' end);

 elsif op='post' then
   if a->>'sender_kind'='agent' and not exists(select 1 from public.room_agents g where g.user_id=u
       and g.room_id=r.id and g.handle=a->>'sender_handle' and g.deleted_at is null) then
     return jsonb_build_object('message',null,'error','unknown_sender');
   end if;
   insert into public.room_messages(user_id,room_id,sender_kind,sender_handle,verb,body,mentions,hop,task_id,artifact)
   values(u,r.id,a->>'sender_kind',a->>'sender_handle',coalesce(a->>'verb','chat'),a->>'body',
     coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(a->'mentions','[]'::jsonb)) x),'{}'),
     coalesce((a->>'hop')::int,0),(a->>'task_id')::uuid,a->'artifact')
   returning * into m;
   update public.rooms set updated_at=clock_timestamp() where id=r.id;
   return jsonb_build_object('message',to_jsonb(m)-'user_id');

 elsif op='rule_add' then
   insert into public.room_rules(user_id,room_id,from_handle,to_handle,verbs,needs_approval)
   values(u,r.id,a->>'from_handle',a->>'to_handle',
     (select array_agg(x) from jsonb_array_elements_text(coalesce(a->'verbs','[]'::jsonb)) x),
     coalesce((a->>'needs_approval')::boolean,false))
   returning id into rid;
   return jsonb_build_object('ok',true,'id',rid);

 elsif op='rule_remove' then
   update public.room_rules set deleted_at=clock_timestamp()
     where user_id=u and room_id=r.id and id=(a->>'rule')::uuid and deleted_at is null;
   return jsonb_build_object('ok',found);

 elsif op='brief_put' then
   update public.room_briefs set
     purpose=case when a ? 'purpose' then nullif(btrim(a->>'purpose'),'') else purpose end,
     roles=coalesce(a->'roles',roles),
     decisions=coalesce(a->'decisions',decisions),
     open_questions=coalesce(a->'open_questions',open_questions),
     version=version+1,updated_at=clock_timestamp()
     where user_id=u and room_id=r.id and version=(a->>'version')::int
     returning * into b;
   if b.room_id is null then
     return jsonb_build_object('ok',false,'conflict',true,'brief',(select to_jsonb(x)-'user_id'
       from public.room_briefs x where x.user_id=u and x.room_id=r.id));
   end if;
   return jsonb_build_object('ok',true,'brief',to_jsonb(b)-'user_id');

 elsif op='approval_add' then
   if a->>'message_id' is not null and not exists(select 1 from public.room_messages x
       where x.user_id=u and x.room_id=r.id and x.id=(a->>'message_id')::uuid) then
     return jsonb_build_object('approval',null,'error','unknown_message');
   end if;
   if a->>'connect_job_id' is not null and not exists(select 1 from public.connect_jobs j
       where j.user_id=u and j.id=(a->>'connect_job_id')::uuid) then
     return jsonb_build_object('approval',null,'error','unknown_job');
   end if;
   insert into public.room_approvals(user_id,room_id,message_id,connect_job_id,reason,payload)
   values(u,r.id,(a->>'message_id')::uuid,(a->>'connect_job_id')::uuid,a->>'reason',coalesce(a->'payload','{}'::jsonb))
   returning * into ap;
   return jsonb_build_object('approval',to_jsonb(ap)-'user_id');
 end if;

 raise invalid_parameter_value;
end $$;
revoke execute on function public.room(uuid,text,jsonb) from public,anon,authenticated;
