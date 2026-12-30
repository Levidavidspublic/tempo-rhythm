\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
 u uuid:=current_setting('test.a')::uuid;
 b uuid:=current_setting('test.b')::uuid;
 k uuid:=gen_random_uuid();
 j uuid:=gen_random_uuid();
 r jsonb;
 a jsonb:='{"version":0,"company":"google","way":"key","wake":"none"}';
begin
 if has_table_privilege('authenticated','public.ai_ways','select') or
    has_table_privilege('anon','public.ai_calls','insert') or
    has_function_privilege('authenticated','public.part_ways(uuid,text,jsonb)','execute') then raise exception 'open'; end if;
 if public.part_ways(u,'save',a)->>'version' is distinct from '1' or
    public.part_ways(b,'read','{}')->>'way' is not null then raise exception 'owner'; end if;
 if public.part_ways(u,'clear',a)->>'error' is distinct from 'stale' then raise exception 'lost update'; end if;
 if to_regclass('public.agent_links') is not null then
   if to_regclass('public.account_preferences') is null then
     create table public.account_preferences(user_id uuid primary key,tier int);
   end if;
   insert into public.account_preferences(user_id,tier) values(u,50),(b,50) on conflict(user_id) do update set tier=50;
   insert into public.agent_links(id,user_id,digest,program,rights,expires) values(k,u,k::text,'Codex','{}',now()+interval '1 day');
   a:=jsonb_build_object('company','openai','way','message','wake','webhook','link',k,'sealed','fixture','version',0);
   if public.part_ways(b,'save',a)->>'error' is distinct from 'validation' then raise exception 'cross link'; end if;
   r:=public.part_ways(u,'save',a||'{"version":1}');
   if r ? 'sealed' or r->>'version' is distinct from '2' then raise exception 'view'; end if;
   insert into public.agent_letters(link,kind,job,words) values(k,'send',j,'Example');
   update public.account_preferences set tier=20 where user_id=u;
   if public.part_ways(null,'claim','{}')<>'{}' then raise exception 'downgrade'; end if;
   update public.account_preferences set tier=50 where user_id=u;
   r:=public.part_ways(null,'claim','{}');
   if r->>'job' is distinct from j::text or r::text like '%Example%' then raise exception 'claim'; end if;
   perform public.part_ways(u,'finish',r||'{"ok":false}');
   if public.part_ways(null,'claim','{}')<>'{}' then raise exception 'early'; end if;
   update public.ai_calls set started=started-interval '2 minutes' where job=j;
   r:=public.part_ways(null,'claim','{}');
   if r->>'attempt' is distinct from '2' then raise exception 'retry'; end if;
   perform public.part_ways(u,'finish',r||'{"ok":true}');
   if public.part_ways(u,'read','{}')->>'status' is distinct from 'called' then raise exception 'status'; end if;
   update public.ai_calls set started=started-interval '6 minutes' where job=j;
   if public.part_ways(null,'claim','{}')<>'{}' then raise exception 'duplicate'; end if;
   insert into public.ai_calls(user_id,job,link,attempt) select u,gen_random_uuid(),k,1 from generate_series(1,18);
   insert into public.agent_letters(link,kind,job) values(k,'send',gen_random_uuid());
   if public.part_ways(null,'claim','{}')<>'{}' then raise exception 'budget'; end if;
   update public.agent_links set polled=clock_timestamp() where id=k;
   if public.part_ways(u,'read','{}')->>'status' is distinct from 'seen' then raise exception 'seen'; end if;
   perform public.part_ways(u,'clear','{"version":2}');
   if exists(select from public.ai_ways where user_id=u and sealed is not null) then raise exception 'clear'; end if;
 end if;
end $$;
reset role;
delete from auth.users where id=:'owner_id';
do $$ begin
 if exists(select from public.ai_ways where user_id=current_setting('test.a')::uuid) or
    exists(select from public.ai_calls where user_id=current_setting('test.a')::uuid) then raise exception 'cascade'; end if;
end $$;
rollback;
