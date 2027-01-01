-- Service only, like ai_key. Keep broken references so removal never changes who pays.
create table public.answer_choices (
 user_id uuid not null references auth.users(id) on delete cascade,
 job text not null check(job in ('chat','plans','voice','agents')),
 key_id uuid, key_version integer, model text not null check(length(model) between 1 and 200),
 primary key(user_id,job),
 check((key_id is null and key_version is null and model in ('quick','deep'))
    or (key_id is not null and key_version is not null))
);
alter table public.answer_choices enable row level security;
revoke all on public.answer_choices from public,anon,authenticated;

alter table public.ai_keys add column catalog_at timestamptz;
-- Permission to retry one paused agent step belongs to that run version only.
alter table public.harness_runs add column tempo_once_version integer;
-- Snapshot the answering endpoint on the rows that own the answer. Removal of
-- a key does not rewrite history. No credential or endpoint URL is copied.
alter table public.messages add column answer_source jsonb;
alter table public.room_messages add column answer_source jsonb;
alter table public.flow_proposals add column answer_source jsonb;
alter table public.harness_runs add column answer_source jsonb;

-- Triggers and column defaults run inside older functions that do not return
-- the inserted row id. Each caller restores the previous note before returning.
-- On error PostgreSQL rolls back the swap along with the write.
create table public.transaction_notes (
  xact_id xid8 not null,
  name text not null,
  value jsonb not null,
  primary key (xact_id,name)
);
alter table public.transaction_notes enable row level security;
revoke all on public.transaction_notes from public,anon,authenticated;

create function public.transaction_note(note_name text) returns jsonb
language sql security definer set search_path=pg_catalog,pg_temp as $$
  select value from public.transaction_notes where xact_id=pg_current_xact_id() and name=note_name
$$;
revoke execute on function public.transaction_note(text) from public,anon,authenticated;

create function public.swap_transaction_note(note_name text, replacement jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare previous jsonb;
begin
  delete from public.transaction_notes where xact_id=pg_current_xact_id() and name=note_name
    returning value into previous;
  if replacement is not null then
    insert into public.transaction_notes(xact_id,name,value) values(pg_current_xact_id(),note_name,replacement);
  end if;
  return previous;
end $$;
revoke execute on function public.swap_transaction_note(text,jsonb) from public,anon,authenticated;

create function public.stamp_answer() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare src jsonb:=public.transaction_note('answer_source');
begin
 if src is not null then
   new.answer_source:=case when tg_table_name='harness_runs' then jsonb_build_object('plan',src) else src end;
 end if;
 return new;
end $$;
revoke execute on function public.stamp_answer() from public,anon,authenticated;
create trigger stamp_answer before insert on public.messages for each row when (new.role='assistant') execute function public.stamp_answer();
create trigger stamp_answer before insert on public.room_messages for each row when (new.sender_kind='agent') execute function public.stamp_answer();
create trigger stamp_answer before insert on public.flow_proposals for each row execute function public.stamp_answer();
create trigger stamp_answer before insert on public.harness_runs for each row execute function public.stamp_answer();

-- Keep the existing RPCs responsible for access, leases, validation and deduplication.
-- Only newly inserted rows inherit the source, even if a call returns older cards too.
create function public.answer_write(u uuid,target text,op text,a jsonb,source jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare result jsonb; previous jsonb;
begin
 if u is null then raise insufficient_privilege; end if;
 previous:=public.swap_transaction_note('answer_source',source);
 if target='chat_thread' and op='save' then result:=public.chat_thread(u,op,a);
 elsif target='room' and op='post' then result:=public.room(u,op,a);
 elsif target='flow_today' and op='suggest_day' then result:=public.flow_today(u,op,a);
 elsif target='flow_self' and op='save_plan' then result:=public.flow_self(u,op,a);
 elsif target='flow_proposal' and op='propose' then result:=public.flow_proposal(u,op,a);
 elsif target='flow_jobs' and op in ('start','_team_start','_save','_finish') then
   result:=public.flow_jobs(u,op,a);
   if op in ('_save','_finish') and not result ? 'error' then
     update public.harness_runs set answer_source=coalesce(answer_source,'{}') ||
       jsonb_build_object(case when op='_save' then completed::text else 'draft' end,source)
       where user_id=u and id=(a->>'id')::uuid;
   end if;
 else raise invalid_parameter_value;
 end if;
 perform public.swap_transaction_note('answer_source',previous);
 return result;
end $$;
revoke execute on function public.answer_write(uuid,text,text,jsonb,jsonb) from public,anon,authenticated;

alter function public.jobs_json(public.harness_runs) rename to jobs_before_answers;
create function public.jobs_json(r public.harness_runs) returns jsonb
language sql stable set search_path=pg_catalog,pg_temp as $$
 select public.jobs_before_answers(r) || case when r.answer_source is null then '{}'::jsonb
   else jsonb_build_object('answers',r.answer_source) end
$$;
revoke execute on function public.jobs_json(public.harness_runs) from public,anon,authenticated;
alter function public.flow_proposal_json(public.flow_proposals) rename to proposal_before_answers;
create function public.flow_proposal_json(p public.flow_proposals) returns jsonb
language sql stable set search_path=pg_catalog,pg_temp as $$
 select public.proposal_before_answers(p) || case when p.answer_source is null then '{}'::jsonb
   else jsonb_build_object('answeredBy',p.answer_source->>'label') end
$$;
revoke execute on function public.flow_proposal_json(public.flow_proposals) from public,anon,authenticated;

create function public.answer_settings(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare kid uuid := (a->>'id')::uuid; v integer := (a->>'version')::integer;
 result jsonb;
begin
 if u is null then raise insufficient_privilege; end if;
 if op='history' then
   return (select jsonb_build_object('providers',coalesce(jsonb_object_agg(m.id,m.provider),'{}'),
     'sources',coalesce(jsonb_object_agg(m.id,m.answer_source) filter(where m.answer_source is not null),'{}')) from
     (select id,provider,answer_source from public.messages where user_id=u and conversation_id=kid and deleted_at is null
       and role='assistant' and byok order by created_at desc,id desc limit 200) m);
 elsif op='resume_tempo' then
   if not exists(select from public.harness_runs where id=kid and user_id=u and version=v
      and status='paused' and pause_reason like 'Your key: %') then return '{"error":"stale"}'; end if;
   result := public.flow_jobs(u,'resume',jsonb_build_object('id',kid,'version',v));
   if not result ? 'error' then
     update public.harness_runs set tempo_once_version=version where user_id=u and id=kid and status='running';
   end if;
   return result;
 elsif op='claim_choice' then
   update public.harness_runs set tempo_once_version=null where user_id=u and id=kid and status='running'
     and lease=(a->>'lease')::uuid and version=tempo_once_version;
   if found then return '{"choices":{"agents":{"provider":"tempo","model":"quick"}}}'; end if;
   if not exists(select from public.harness_runs where user_id=u and id=kid and status='running'
     and lease=(a->>'lease')::uuid) then raise insufficient_privilege; end if;
 elsif op='resolve' then
   return jsonb_build_object('key',(select (public.ai_key(u,'get',a)->'key') || jsonb_build_object('label',label) from public.ai_keys where user_id=u and id=kid and version=v and deleted_at is null));
 elsif op='catalog' then
   update public.ai_keys set catalog_at=clock_timestamp(),model_list=a->'models',form_mark=null
     where user_id=u and id=kid and version=v and provider='custom' and deleted_at is null;
   if not found then return jsonb_build_object('stale',true); end if;
 elsif op='choose' then
   if kid is not null then
     perform 1 from public.ai_keys where user_id=u and id=kid and version=v and deleted_at is null
       and provider=a->>'provider' and (provider<>'custom' or model_list ? (a->>'model')) for share;
     if not found then return jsonb_build_object('stale',true); end if;
   end if;
   insert into public.answer_choices values(u,a->>'job',kid,v,a->>'model')
     on conflict(user_id,job) do update set key_id=kid,key_version=v,model=excluded.model;
 elsif op<>'list' then raise invalid_parameter_value;
 end if;
 return jsonb_build_object('choices',coalesce((select jsonb_object_agg(c.job,
    jsonb_build_object('id',c.key_id,'model',c.model,'version',c.key_version,'provider',
      case when c.key_id is null then 'tempo' else coalesce(k.provider,'missing') end))
    from public.answer_choices c left join public.ai_keys k on k.user_id=u and k.id=c.key_id
      and k.version=c.key_version and k.deleted_at is null where c.user_id=u),'{}'::jsonb),
    'fresh',coalesce((select jsonb_agg(id) from public.ai_keys where user_id=u and deleted_at is null
      and catalog_at > clock_timestamp()-interval '24 hours'),'[]'::jsonb));
end $$;
revoke execute on function public.answer_settings(uuid,text,jsonb) from public,anon,authenticated;
