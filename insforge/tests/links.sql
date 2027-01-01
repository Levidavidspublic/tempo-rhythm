\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
  u uuid := current_setting('test.a')::uuid;
  b uuid := current_setting('test.b')::uuid;
  one uuid := gen_random_uuid(); two uuid := gen_random_uuid(); theirs uuid := gen_random_uuid();
  note uuid := gen_random_uuid(); goal uuid := gen_random_uuid(); habit uuid := gen_random_uuid(); chat uuid := gen_random_uuid();
  r jsonb;
begin
  assert not has_table_privilege('authenticated','public.part_links','select');
  assert not has_function_privilege('authenticated','public.part_links(uuid,text,jsonb)','execute');
  insert into public.tasks(id,user_id,title,status,priority,created_at,updated_at) values
    (one,u,'Zebra *paint* [x]','todo','medium',1,3),(two,u,'Zebra paint x','todo','medium',1,2),(theirs,b,'Zebra of the other','todo','medium',1,9);
  insert into public.goals(id,user_id,title,created_at,updated_at) values(goal,u,'Big zebra',1,1);
  insert into public.habits(id,user_id,name,cadence,created_at,updated_at) values(habit,u,'zebra walk','daily',1,1);
  r := public.part_links(u,'find','{"query":"ZEBRA"}')->'matches';
  assert jsonb_array_length(r)=4, r::text;
  assert r->0->>'id'=one::text and r->0->>'name'='Zebra paint x' and not r::text like '%other%', r::text;
  assert public.part_links(u,'find','{"query":"%"}')->'matches'='[]';
  -- The name is saved once. A second item with the same name gets a number.
  assert public.part_links(u,'pick',jsonb_build_object('kind','task','id',one,'name','Zebra paint x'))='{}';
  assert public.part_links(u,'pick',jsonb_build_object('kind','task','id',one,'name','Zebra paint x'))='{}';
  assert public.part_links(u,'pick',jsonb_build_object('kind','task','id',two,'name','Zebra paint x'))->>'error'='conflict';
  assert public.part_links(u,'pick',jsonb_build_object('kind','task','id',two,'name','Anything'))->>'error'='conflict';
  assert public.part_links(u,'pick',jsonb_build_object('kind','task','id',theirs,'name','Zebra of the other'))->>'error'='missing';
  r := public.part_links(u,'find','{"query":"zebra p"}')->'matches';
  assert r->0->>'name'='Zebra paint x' and r->1->>'name'='Zebra paint x (2)', r::text;
  assert public.part_links(u,'pick',jsonb_build_object('kind','task','id',two,'name','Zebra paint x (2)'))='{}';
  -- The other side.
  insert into public.notes(id,user_id,title,body,created_at,updated_at) values(note,u,'Plan','Ask @Zebra paint x today',1,1);
  insert into public.notes(id,user_id,title,body,created_at,updated_at) values(gen_random_uuid(),b,'Theirs','@Zebra paint x',1,1);
  insert into public.conversations(id,user_id,title,created_at,updated_at) values(chat,u,'Talk',1,1);
  insert into public.messages(id,user_id,conversation_id,role,content,created_at,updated_at)
    values(gen_random_uuid(),u,chat,'user','Help with @Zebra paint x',1,1);
  r := public.part_links(u,'mentions',jsonb_build_object('kind','task','id',one));
  assert jsonb_array_length(r->'places')=2 and not r::text like '%Theirs%', r::text;
  assert public.part_links(b,'mentions',jsonb_build_object('kind','task','id',one))='{"names":[],"places":[]}';
  assert public.part_links(b,'names','{}')->'names'='[]';
  -- A page that stands behind an old page link counts too.
  insert into public.notes(id,user_id,title,body,created_at,updated_at) values(gen_random_uuid(),u,'Old link','[Plan](/notes/'||note||')',1,1);
  r := public.part_links(u,'mentions',jsonb_build_object('kind','page','id',note));
  assert r->'places'->0->>'sure'='true', r::text;
  -- A removed item keeps only its name.
  update public.tasks set deleted_at=5 where id=one;
  r := public.part_links(u,'names','{}')->'names';
  assert r @> '[{"name":"Zebra paint x","id":null,"kind":null}]', r::text;
  assert public.part_links(u,'pick',jsonb_build_object('kind','task','id',one,'name','Zebra paint x'))->>'error'='missing';
  update public.account_gate set is_active=false where user_id=u;
  assert public.part_links(u,'names','{}')->>'error'='approval';
end $$;
rollback;
