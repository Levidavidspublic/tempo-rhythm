begin;
set local role project_admin;
do $$
declare
  req jsonb := '{"app":"one","feature":"coach","maximum":0.01}';
  r jsonb;
  s jsonb;
begin
  insert into public.ai_period(starts_at,ends_at,total_cents)
    values(clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',2);
  assert public.ai_budget('reserve',req)->>'ok'='false';
  update public.ai_period set starts_at=clock_timestamp();
  assert public.ai_budget('reserve',req-'maximum')->>'ok'='false';
  r := public.ai_budget('reserve',req);
  assert r->>'ok'='true';
  perform public.ai_budget('release',r);
  r := public.ai_budget('reserve',req);
  s := public.ai_budget('record',r || '{"provider":"stub","model":"test","exact_usd":0.009999}');
  assert jsonb_array_length(s->'alerts')=0;
  assert public.ai_budget('release',r)->>'ok'='false';
  assert public.ai_budget('record',r || '{"provider":"stub","model":"test","exact_usd":0.001}')->>'ok'='false';
  -- A UTC day change never replenishes the pool.
  update public.ai_holds set day=day-1 where id=(r->>'hold')::uuid;
  r := public.ai_budget('reserve',req || '{"app":"two","feature":"jobs"}');
  assert public.ai_budget('summary','{}') @> '{"budget":{"spent":0.009999,"reserved":0.01,"left":0.000001}}';
  update public.ai_holds set created_at=created_at-901000 where id=(r->>'hold')::uuid;
  assert public.ai_budget('release',r)->>'ok'='false';
  s := public.ai_budget('summary','{}');
  assert jsonb_array_length(s->'alerts')=2;
  assert s @> '{"budget":{"spent":0.019999,"reserved":0,"notices":[50,80],"features":{"jobs":{"spent":0.01}}}}';
  update public.ai_period set ends_at=clock_timestamp();
  s := public.ai_budget('reserve',req);
  assert s->>'ok'='false' and jsonb_array_length(s->'alerts')=1;
  assert public.ai_budget('summary','{}')->'alerts'='[]'::jsonb;
  assert public.ai_budget('record','{"byok":true,"provider":"own","model":"test"}')->>'ok'='true';
end $$;
do $$
declare
  u uuid := gen_random_uuid();
  v uuid := gen_random_uuid();
  req jsonb := jsonb_build_object('app','own-check','user_id',u,'maximum',0.01,'provider','own','model','test','byok',true);
  r jsonb;
begin
  assert not has_table_privilege('authenticated','public.ai_own_limits','select,insert,update,delete');
  assert not has_table_privilege('anon','public.ai_own_limits','select,insert,update,delete');
  insert into auth.users(id,email,email_verified) values(u,'budget-a@example.invalid',true),(v,'budget-b@example.invalid',true);
  insert into public.ai_own_limits(user_id,day_cents,month_cents) values(u,1,2);
  assert public.ai_budget('reserve_own',req-'maximum')->>'ok'='false';
  r := public.ai_budget('reserve_own',req);
  assert r->>'ok'='true';
  assert public.ai_budget('reserve_own',req)->>'ok'='false';
  assert public.ai_budget('record',req || r || jsonb_build_object('user_id',v))->>'ok'='false';
  assert public.ai_budget('record',req || r || '{"own_estimate_usd":0.0000038}')->>'ok'='true';
  assert (select cost_usd=0.0000038 from public.ai_usage where id=(r->>'hold')::uuid);
  assert public.ai_budget('spent_today',req) @> '{"usd":0}';
  assert public.ai_budget('reserve_own',req)->>'ok'='false';
  update public.ai_own_limits set day_cents=null,month_cents=1 where user_id=u;
  assert public.ai_budget('reserve_own',req)->>'ok'='false';
  update public.ai_usage set day=day-interval '1 month' where user_id=u;
  r := public.ai_budget('reserve_own',req);
  assert r->>'ok'='true';
  assert public.ai_budget('release_own',r)->>'ok'='true';
  assert public.ai_budget('release_own',r)->>'ok'='false';
  assert public.ai_budget('reserve_own',req)->>'ok'='true';
  r := public.ai_budget('reserve_own',(req-'maximum') || jsonb_build_object('user_id',v));
  assert r->>'ok'='true';
  assert public.ai_budget('record',req || r || jsonb_build_object('user_id',v))->>'ok'='true';
  assert (select cost_usd is null and not price_known from public.ai_usage where id=(r->>'hold')::uuid);
end $$;
rollback;
