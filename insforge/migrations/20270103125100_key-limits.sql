-- The day and month limits of a named key count every paid call: chat, reading aloud, lists, jobs and rooms.
-- One place decides, right before a call goes out, so two calls at once cannot both take the last cents.
alter table public.ai_usage add column key_id uuid,add column counted_usd numeric check(counted_usd>=0);
create index ai_usage_key on public.ai_usage(user_id,key_id,created_at) where key_id is not null;

-- Agent steps in a room share the same limits. Only the sums of this step change.
do $$
declare
  given text:=pg_get_functiondef('public.part_accounts(uuid,text,jsonb)'::regprocedure);
  body text;
begin
  body:=replace(given,'    where h.user_id=u),',
'    where h.user_id=u
    union all select null,g.key_id,null,g.created_at,g.counted_usd*100
    from public.ai_usage g where g.user_id=u and g.key_id=j.account and g.own_state in (''held'',''settled'')),');
  if body=given then raise exception 'part_accounts has another text'; end if;
  given:=body;
  body:=replace(replace(given,'coalesce(sum(n) filter(where account=key_id and started>=d),0) ad',
      'ceil(coalesce(sum(n) filter(where account=key_id and started>=d),0)) ad'),
    'coalesce(sum(n) filter(where account=key_id and started>=m),0) am',
    'ceil(coalesce(sum(n) filter(where account=key_id and started>=m),0)) am');
  if body=given then raise exception 'part_accounts has another text'; end if;
  execute body;
end $$;

create or replace function public.account_book(u uuid) returns jsonb language sql stable set search_path=pg_catalog as $$
with p as (select * from public.account_preferences where user_id=u),
 spend as (select c.*,j.room,coalesce(c.cost,c.held) amount,
 c.started>=date_trunc('day',now(),p.zone) today,
 c.started>=date_trunc('month',now(),p.zone) this_month
 from public.account_calls c join public.account_jobs j on (j.user_id,j.id)=(c.user_id,c.job),p where c.user_id=u),
 used as (select account,started,amount,today,this_month from spend
 union all select g.key_id,g.created_at,g.counted_usd*100,
 g.created_at>=date_trunc('day',now(),p.zone),g.created_at>=date_trunc('month',now(),p.zone)
 from public.ai_usage g,p where g.user_id=u and g.key_id is not null and g.own_state in ('held','settled'))
select jsonb_build_object('plan',p.tier,'allowances',jsonb_build_object('included20',p.included20,'included50',p.included50),'zone',p.zone,'revision',p.revision,
 'defaults',jsonb_build_object('job',p.per_job,'daily',p.daily,'monthly',p.monthly),
 'keys',coalesce((select jsonb_agg(jsonb_build_object('id',k.id,'provider',k.provider,'hint',k.secret_hint,'version',k.version))
 from public.ai_keys k where k.user_id=u and k.deleted_at is null
 and not exists(select from public.account_profiles f where f.user_id=u and f.id=k.id)),'[]'),
 'accounts',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'provider',k.provider,'hint',k.secret_hint,
 'version',k.version,'tested',k.version=f.version,'name',f.name,'word',f.word,'colour',f.colour,
 'daily',f.daily,'monthly',f.monthly,'paused',f.paused,'empty',f.empty,'fallback',coalesce(f.fallback::text,''),
 'today',coalesce((select sum(amount) from used where account=f.id and today),0),
 'month',coalesce((select sum(amount) from used where account=f.id and this_month),0),
 'last',(select max(started) from used where account=f.id)) order by f.position)
 from public.account_profiles f join public.ai_keys k using(user_id,id) where f.user_id=u and k.deleted_at is null),'[]'),
 'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'title',r.title,'account',coalesce(b.bindings->>'',''),
 'job',coalesce(b.per_job,p.per_job),'daily',coalesce(b.daily,p.daily),'monthly',coalesce(b.monthly,p.monthly),
 'today',coalesce((select sum(amount) from spend where room=r.id and today),0),
 'month',coalesce((select sum(amount) from spend where room=r.id and this_month),0),
 'agents',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.display_name,'account',coalesce(b.bindings->>g.id::text,'')))
 from public.room_agents g where g.user_id=u and g.room_id=r.id and g.deleted_at is null),'[]')) order by r.title)
 from public.rooms r left join public.account_rooms b on b.user_id=u and b.room=r.id where r.user_id=u and r.archived_at is null),'[]'),
 'jobs',coalesce((select jsonb_agg(jsonb_build_object('id',id,'room',room,'account',account,'state',state,'unknown',unknown_ok,'reason',reason,'maximum',unknown_cap,'model',unknown_model))
 from public.account_jobs where user_id=u and state not in ('done','stopped')),'[]'),
 'history',coalesce((select jsonb_agg(jsonb_build_object('id',id,'account',account,'job',job,'model',model,'payer','metered','cost',cost,'state',state)
 order by started desc) from spend),'[]')) from p
$$;
revoke execute on function public.account_book(uuid) from public,anon,authenticated;

alter function public.ai_budget(text,jsonb) rename to ai_plan_budget;
create function public.ai_budget(op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  who uuid:=nullif(a->>'user_id','')::uuid;
  kid uuid:=(a#>>'{key,id}')::uuid;
  counted numeric:=(a#>>'{key,usd}')::numeric;
  prefs public.account_preferences;
  k public.ai_keys;
  f public.account_profiles;
  now_at timestamptz;
  used_day numeric;
  used_month numeric;
  result jsonb;
begin
  if op='reserve_own' and kid is not null then
    if who is null or counted is null or counted<=0 then return '{"ok":false}'; end if;
    insert into public.account_preferences(user_id) values(who) on conflict do nothing;
    -- The same lock as every other spend and change of a person's accounts.
    select * into strict prefs from public.account_preferences where user_id=who for update;
    select * into k from public.ai_keys where user_id=who and id=kid and deleted_at is null
      and secret_ciphertext is not null for share;
    if not found or k.version is distinct from (a#>>'{key,version}')::int then
      return '{"ok":false,"why":"removed"}';
    end if;
    select * into f from public.account_profiles where user_id=who and id=kid;
    if found then
      if f.version<>k.version then return '{"ok":false,"why":"untested"}'; end if;
      if f.paused then return '{"ok":false,"why":"paused"}'; end if;
      now_at:=clock_timestamp();
      select coalesce(sum(n) filter(where at>=date_trunc('day',now_at,prefs.zone)),0),coalesce(sum(n),0)
        into used_day,used_month from (
          select created_at at,counted_usd*100 n from public.ai_usage
            where user_id=who and key_id=kid and own_state in ('held','settled')
          union all select started,coalesce(cost,held) from public.account_calls where user_id=who and account=kid
        ) spent where at>=date_trunc('month',now_at,prefs.zone);
      if used_day+counted*100>f.daily then return '{"ok":false,"why":"day"}'; end if;
      if used_month+counted*100>f.monthly then return '{"ok":false,"why":"month"}'; end if;
    end if;
    result:=public.ai_plan_budget(op,a);
    if result->>'ok'='true' then
      update public.ai_usage set key_id=kid,counted_usd=counted where id=(result->>'hold')::uuid and user_id=who;
    end if;
    return result;
  end if;
  result:=public.ai_plan_budget(op,a);
  if op='record' and result->>'ok'='true' and (a->>'byok')::boolean and a->>'hold' is not null
    and (a->>'counted_usd')::numeric>0 then
    update public.ai_usage set counted_usd=(a->>'counted_usd')::numeric
      where id=(a->>'hold')::uuid and user_id=who and key_id is not null;
  end if;
  return result;
end $$;
revoke execute on function public.ai_budget(text,jsonb) from public,anon,authenticated;
