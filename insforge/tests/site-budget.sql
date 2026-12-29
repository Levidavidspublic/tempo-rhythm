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
rollback;
