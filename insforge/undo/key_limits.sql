drop function public.ai_budget(text,jsonb);
alter function public.ai_plan_budget(text,jsonb) rename to ai_budget;
create or replace function public.account_book(u uuid) returns jsonb language sql stable set search_path=pg_catalog as $$
with p as (select * from public.account_preferences where user_id=u),
 spend as (select c.*,j.room,coalesce(c.cost,c.held) amount,
 c.started>=date_trunc('day',now(),p.zone) today,
 c.started>=date_trunc('month',now(),p.zone) this_month
 from public.account_calls c join public.account_jobs j on (j.user_id,j.id)=(c.user_id,c.job),p where c.user_id=u)
select jsonb_build_object('plan',p.tier,'allowances',jsonb_build_object('included20',p.included20,'included50',p.included50),'zone',p.zone,'revision',p.revision,
 'defaults',jsonb_build_object('job',p.per_job,'daily',p.daily,'monthly',p.monthly),
 'keys',coalesce((select jsonb_agg(jsonb_build_object('id',k.id,'provider',k.provider,'hint',k.secret_hint,'version',k.version))
 from public.ai_keys k where k.user_id=u and k.deleted_at is null
 and not exists(select from public.account_profiles f where f.user_id=u and f.id=k.id)),'[]'),
 'accounts',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'provider',k.provider,'hint',k.secret_hint,
 'version',k.version,'tested',k.version=f.version,'name',f.name,'word',f.word,'colour',f.colour,
 'daily',f.daily,'monthly',f.monthly,'paused',f.paused,'empty',f.empty,'fallback',coalesce(f.fallback::text,''),
 'today',coalesce((select sum(amount) from spend where account=f.id and today),0),
 'month',coalesce((select sum(amount) from spend where account=f.id and this_month),0),
 'last',(select max(started) from spend where account=f.id)) order by f.position)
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
do $$
declare
  given text:=pg_get_functiondef('public.part_accounts(uuid,text,jsonb)'::regprocedure);
  body text;
begin
  body:=replace(replace(replace(given,'
    union all select null,g.key_id,null,g.created_at,g.counted_usd*100
    from public.ai_usage g where g.user_id=u and g.key_id=j.account and g.own_state in (''held'',''settled'')),','),'),
    'ceil(coalesce(sum(n) filter(where account=key_id and started>=d),0)) ad',
    'coalesce(sum(n) filter(where account=key_id and started>=d),0) ad'),
    'ceil(coalesce(sum(n) filter(where account=key_id and started>=m),0)) am',
    'coalesce(sum(n) filter(where account=key_id and started>=m),0) am');
  if body=given then raise exception 'part_accounts has another text'; end if;
  execute body;
end $$;
drop index public.ai_usage_key;
alter table public.ai_usage drop column key_id,drop column counted_usd;
