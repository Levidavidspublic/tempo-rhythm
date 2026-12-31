begin;
insert into auth.users(email,email_verified) values ('modes-a@example.invalid',true) returning id as a \gset
insert into auth.users(email,email_verified) values ('modes-b@example.invalid',true) returning id as b \gset
update public.account_gate set approval_status='approved' where user_id in (:'a',:'b');
select set_config('request.jwt.claim.sub',:'a',true),set_config('tempo.other',:'b',true);
set local role authenticated;
insert into public.user_preferences(tempo_mode) values ('simple');
do $$
begin
  if has_function_privilege('public.mode_thread(uuid,text,jsonb)','execute') then raise exception 'service only'; end if;
  begin
    update public.user_preferences set tempo_mode='wrong';
    raise exception 'invalid accepted';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('tempo.other'),true);
do $$
begin
  update public.user_preferences set tempo_mode='advanced';
  if found or exists(select from public.user_preferences) then raise exception 'other owner'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',:'a',true);
do $$
declare cid jsonb; answer jsonb;
begin
  cid := public.mode_thread(auth.uid(),'save','{"user":"Garden","assistant":"Water","model":"test","provider":"fake","intensity":"fast","actualModel":"example","costUsd":0}')->'id';
  answer := public.mode_thread(auth.uid(),'open',jsonb_build_object('id',cid))#>'{chat,messages,1}';
  if answer->>'provider' is distinct from 'fake' or answer->>'costUsd' is distinct from '0' then raise exception 'missing receipt'; end if;
  if public.mode_thread(current_setting('tempo.other')::uuid,'open',jsonb_build_object('id',cid))#>>'{chat,id}' is not null then raise exception 'other chat'; end if;
end $$;
delete from auth.users where id=:'a';
do $$
begin
  if exists(select from public.user_preferences where user_id=auth.uid()) or
     exists(select from public.messages where user_id=auth.uid()) then raise exception 'cascade'; end if;
end $$;
rollback;
