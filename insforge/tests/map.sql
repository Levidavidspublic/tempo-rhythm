\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
  a uuid:=current_setting('test.a')::uuid;
  b uuid:=current_setting('test.b')::uuid;
  x jsonb:='{"version":0,"board":{"nodes":[],"cards":[]},"raw":"  my words  "}';
  k uuid;
  kind text;
  v int:=2;
begin
  assert not has_table_privilege('authenticated','public.mind_maps','select');
  assert not has_function_privilege('anon','public.flow_map(uuid,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.flow_map(uuid,text,jsonb)','execute');
  assert public.flow_map(a,'save',x)->>'version'='1';
  assert public.flow_map(b,'read','{}')->'originals'='[]'::jsonb;
  assert public.flow_map(a,'save',x)->>'error'='stale';
  assert public.flow_map(a,'undo','{"version":1}')->'originals'->>0='  my words  ';
  foreach kind in array array['task','goal','page','event'] loop
    k:=gen_random_uuid();
    assert public.flow_map(a,'save',(x-'raw')||jsonb_build_object('version',v,'create',
      jsonb_build_object('id',k,'kind',kind,'title','Garden','day','2027-01-02')))->>'version'=(v+1)::text;
    assert public.flow_map(a,'undo',jsonb_build_object('version',v+1))->>'version'=(v+2)::text;
    v:=v+2;
  end loop;
  assert exists(select from public.calendar_events where user_id=a and id=k and deleted_at is not null);
  update public.account_gate set is_active=false where user_id=a;
  assert public.flow_map(a,'read','{}')->>'error'='approval';
  assert public.flow_map(b,'save',x)->>'version'='1';
end $$;
reset role;
delete from auth.users where id=:'owner_id';
do $$ begin
  assert not exists(select from public.mind_maps where user_id=current_setting('test.a')::uuid);
  assert exists(select from public.mind_maps where user_id=current_setting('test.b')::uuid);
end $$;
rollback;
