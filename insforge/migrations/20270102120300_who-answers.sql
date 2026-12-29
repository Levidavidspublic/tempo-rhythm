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
create function public.answer_settings(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare kid uuid := (a->>'id')::uuid; v integer := (a->>'version')::integer;
 result jsonb;
begin
 if u is null then raise insufficient_privilege; end if;
 if op='history' then
   return jsonb_build_object('providers',coalesce((select jsonb_object_agg(m.id,m.provider) from
     (select id,provider from public.messages where user_id=u and conversation_id=kid and deleted_at is null
       and role='assistant' and byok order by created_at desc,id desc limit 200) m),'{}'::jsonb));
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
   return jsonb_build_object('key',(select public.ai_key(u,'get',a)->'key' from public.ai_keys where user_id=u and id=kid and version=v and deleted_at is null));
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
