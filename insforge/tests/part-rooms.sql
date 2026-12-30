begin;
insert into auth.users(id,email) values ('c0ffee00-0000-4000-8000-000000000306','rooms@example.invalid');
insert into auth.users(id,email) values ('c0ffee00-0000-4000-8000-000000000307','other-rooms@example.invalid');
set local role project_admin;
do $$
declare u uuid := 'c0ffee00-0000-4000-8000-000000000306';
begin
  assert public.life_rooms_state(u,0,'{"note":"tea"}')->>'revision'='1';
  assert public.life_rooms_state(u,0,'{}')->>'conflict'='true';
  assert public.life_rooms_state(u,1,'{"note":"rice"}')->>'revision'='2';
  assert public.life_rooms_state(u,1,'{}')->>'conflict'='true';
  assert public.life_rooms_state(u,null,null)#>>'{body,note}'='rice';
  assert public.life_rooms_state(u,2,'{"rooms":[{"id":"c0ffee00-0000-4000-8000-000000000308","title":"Study"}]}')->>'revision'='3';
  assert exists(select from public.rooms where user_id=u and title='Study' and answer_rule='none');
  begin
    perform public.life_rooms_state('c0ffee00-0000-4000-8000-000000000307',0,
      '{"rooms":[{"id":"c0ffee00-0000-4000-8000-000000000308","title":"Other"}]}');
    assert false;
  exception when raise_exception then
    assert sqlerrm='unavailable';
  end;
  assert (select title='Study' from public.rooms where id='c0ffee00-0000-4000-8000-000000000308');
end $$;
set local role authenticated;
set local request.jwt.claim.sub='c0ffee00-0000-4000-8000-000000000306';
do $$ begin
  assert (select count(*)=1 from public.life_rooms);
  assert not has_table_privilege('public.life_rooms','UPDATE');
  assert not has_function_privilege('public.life_rooms_state(uuid,bigint,jsonb)','EXECUTE');
end $$;
set local request.jwt.claim.sub='c0ffee00-0000-4000-8000-000000000307';
do $$ begin assert not exists(select from public.life_rooms); end $$;
reset role;
delete from auth.users where id='c0ffee00-0000-4000-8000-000000000306';
do $$ begin assert not exists(select from public.life_rooms where person='c0ffee00-0000-4000-8000-000000000306'); end $$;
rollback;
