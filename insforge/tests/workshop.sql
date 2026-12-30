-- Disposable Postgres only. Exercise the installed schema and the standalone round trip.
begin;
\if :{?owner_id}
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
\else
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key,email_verified boolean);
create table public.account_gate(user_id uuid,approval_status text,is_active boolean,deleted_at bigint);
insert into auth.users values (gen_random_uuid(),true),(gen_random_uuid(),true);
insert into public.account_gate select id,'approved',true,null from auth.users;
\ir ../migrations/20261231090000_workshop.sql
\ir ../undo/workshop.sql
\ir ../migrations/20261231090000_workshop.sql
\endif
do $$
declare
 a uuid := (select id from auth.users where email_verified limit 1);
 b uuid := (select id from auth.users where id<>a);
 p jsonb := flow_workshop(a,'save','{"version":0,"sheet":{"title":"Trip"}}');
 key jsonb := jsonb_build_object('id',p->>'id');
 link jsonb := key||jsonb_build_object('digest',repeat('a',64),'expires',current_date+1,'snapshot','Trip');
begin
 assert not has_function_privilege('anon','workshop_read(text)','execute');
 assert not has_table_privilege('authenticated','workshop_pages','select');
 assert flow_workshop(b,'open',key)->>'error'='missing';
 perform flow_workshop(a,'share',link);
 assert workshop_read(repeat('a',64))->>'snapshot'='Trip';
 assert flow_workshop(b,'stop',key)->>'error'='missing';
 update workshop_links set expires=current_date;
 assert workshop_read(repeat('a',64))->>'snapshot' is null;
 perform flow_workshop(a,'stop',key);
 assert not exists(select from workshop_links);
 perform flow_workshop(a,'share',link);
 delete from auth.users where id=a;
 assert not exists(select from workshop_pages) and not exists(select from workshop_links);
end $$;
rollback;
