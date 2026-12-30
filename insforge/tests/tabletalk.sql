-- Run in a disposable database with two invented accounts.
begin;
do $$
declare
  u uuid; stranger uuid; room uuid:=gen_random_uuid(); k uuid:=gen_random_uuid();
  seats jsonb; input jsonb; first_read jsonb; saved jsonb;
begin
  if has_function_privilege('authenticated','public.table_talk_guest(text,uuid)','execute') or
     has_function_privilege('anon','public.table_talk_guest(text,uuid)','execute') or
     has_table_privilege('authenticated','public.table_talks','select') or
     has_function_privilege('anon','public.table_talk(uuid,jsonb)','execute') or
     has_function_privilege('authenticated','public.table_talk(uuid,jsonb)','execute')
    then raise exception 'unexpected access'; end if;
  select id into u from auth.users where email='reed@example.invalid';
  select id into stranger from auth.users where email='elm@example.invalid';
  if u is null or stranger is null then raise exception 'missing fixtures'; end if;
  update auth.users set email_verified=true where id in (u,stranger);
  update public.account_gate set approval_status='approved',is_active=true where user_id in (u,stranger);
  insert into public.rooms(id,user_id,title,answer_rule) values(room,u,'Garden','none');
  insert into public.room_agents(user_id,room_id,handle,display_name,kind)
    values(u,room,'reed','Reed','builtin'),(u,room,'elm','Elm','builtin');
  select x->'members' into seats from jsonb_array_elements(public.table_talk(u,'{}')->'rooms') x
    where x->>'id'=room::text;
  input:=jsonb_build_object('id',k,'revision',0,'talk',jsonb_build_object('id',k,'room',room,
    'members',seats,'turns',12,'count',0,'cents',25,'used',0,'topic','Trees'));
  if public.table_talk(stranger,input)->>'missing' is distinct from 'true' then raise exception 'foreign room'; end if;
  if public.table_talk(u,jsonb_set(input,'{talk,members,1,id}',to_jsonb(gen_random_uuid())))->>'missing'
    is distinct from 'true' then raise exception 'unknown member'; end if;
  first_read:=public.table_talk(u,input);
  if first_read->>'revision' is distinct from '1' then raise exception 'missing talk'; end if;
  if public.table_talk(stranger,jsonb_build_object('id',k))->>'missing' is distinct from 'true'
    then raise exception 'foreign talk'; end if;
  input:=input||'{"revision":1,"proposal":"More trees"}';
  saved:=public.table_talk(u,input);
  if saved#>>'{cards,0,status}' is distinct from 'pending' then raise exception 'card'; end if;
  if public.table_talk(u,input)->>'conflict' is distinct from 'true' then raise exception 'replay'; end if;
  if jsonb_array_length(public.table_talk(u,jsonb_build_object('id',k))->'cards')<>1 then raise exception 'duplicate'; end if;
  if public.table_talk(u,jsonb_build_object('id',k,'grantId',gen_random_uuid(),'member',seats#>>'{0,id}'))->>'missing'
    is distinct from 'true' then raise exception 'unknown grant'; end if;
  update public.rooms set archived_at=now() where id=room;
  if public.table_talk(u,jsonb_build_object('id',k))->>'missing' is distinct from 'true' then raise exception 'archived'; end if;
  update public.rooms set archived_at=null where id=room;
  update public.account_gate set is_active=false where user_id=u;
  if public.table_talk(u,input)->>'missing' is distinct from 'true' then raise exception 'inactive'; end if;
end $$;
rollback;
