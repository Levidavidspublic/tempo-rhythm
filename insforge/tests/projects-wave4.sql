-- Old rows, and the new project columns, on a real Postgres.
-- Keep the session-local seed available to the Projects suite after the fixture rolls back.
begin;
create or replace function pg_temp.seed_projects(a uuid, b uuid) returns void language plpgsql as $$
declare
  stamp bigint := 1000;
begin
  insert into public.notes(id, user_id, title, body, page_type, created_at, updated_at)
    values
      ('00000000-0000-4000-8000-0000000000bb', a, 'Kitchen', 'Paint.', 'project', stamp, stamp),
      ('00000000-0000-4000-8000-0000000000cc', a, 'Ukulele', 'Songs.', 'project', stamp, stamp);
  insert into public.tasks(id, user_id, title, status, priority, project_id, project_name, created_at, updated_at)
    values
      ('00000000-0000-4000-8000-0000000000d1', a, 'Old task', 'todo', 'medium', '00000000-0000-4000-8000-0000000000bb', 'Kitchen', stamp, stamp),
      ('00000000-0000-4000-8000-0000000000d2', a, 'Buy tape', 'todo', 'medium', '00000000-0000-4000-8000-0000000000bb', 'Kitchen', stamp, stamp),
      ('00000000-0000-4000-8000-0000000000d3', a, 'Cover the floor', 'todo', 'medium', '00000000-0000-4000-8000-0000000000bb', 'Kitchen', stamp, stamp),
      ('00000000-0000-4000-8000-0000000000d4', b, 'Other secret', 'todo', 'medium', null, null, stamp, stamp);
end $$;
commit;

begin;
set local role project_admin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
begin
  insert into auth.users(id, email, email_verified)
    values (a, a || '@example.invalid', true), (b, b || '@example.invalid', true);
  perform pg_temp.seed_projects(a, b);
end $$;
rollback;
