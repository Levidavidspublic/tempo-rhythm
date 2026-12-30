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
 k uuid:=gen_random_uuid();
 j uuid:=gen_random_uuid();
 x jsonb:=jsonb_build_object('id',k,'title','Bins','status','todo','series','{"cursor":"2027-01-01"}'::jsonb);
 y jsonb;
 r jsonb;
begin
 if has_table_privilege('authenticated','public.repeat_slots','select') or
   has_function_privilege('anon','public.flow_repeat(uuid,text,jsonb)','execute') or
   has_function_privilege('authenticated','public.flow_repeat(uuid,text,jsonb)','execute') then raise exception 'open'; end if;
 r:=public.flow_repeat(a,'create',x);
 y:=r#>'{tasks,0}';
 if y#>>'{series,cursor}' is distinct from '2027-01-01' then raise exception 'schedule'; end if;
 if public.flow_repeat(b,'list','{}')->'tasks' is distinct from '[]'::jsonb or
    public.flow_repeat(b,'save',y)->>'error' is distinct from 'stale' then raise exception 'owner'; end if;
 perform public.flow_repeat(a,'save',y||'{"status":"in_progress"}');
 if public.flow_repeat(a,'save',y)->>'error' is distinct from 'stale' then raise exception 'lost update'; end if;
 r:=public.flow_repeat(a,'create',x||jsonb_build_object('id',j));
 x:=jsonb_build_object('before',jsonb_build_array(r#>>'{tasks,0,id}',r#>>'{tasks,1,id}'),
                       'order',jsonb_build_array(r#>>'{tasks,1,id}',r#>>'{tasks,0,id}'));
 perform public.flow_repeat(a,'order',x);
 if public.flow_repeat(a,'list','{}')#>>'{tasks,0,id}' is distinct from x#>>'{order,0}' then raise exception 'order'; end if;
 update public.account_gate set is_active=false where user_id=a;
 if public.flow_repeat(a,'list','{}')->>'error' is distinct from 'approval' then raise exception 'inactive'; end if;
end $$;
reset role;
delete from auth.users where id=:'owner_id';
do $$ begin
 if exists(select from public.repeat_slots where user_id=current_setting('test.a')::uuid) then raise exception 'cascade'; end if;
end $$;
rollback;
