-- Old rows, and the new project columns, on a real Postgres.
do $$
declare
  a uuid := '00000000-0000-4000-8000-00000000000a';
  b uuid := '00000000-0000-4000-8000-00000000000b';
  stamp bigint := 1000;
  standalone boolean := not exists(select from auth.users where id=a);
begin
  -- The local SQL harness seeds a different pair than the Projects browser suite.
  if standalone then
    a := '00000000-0000-4000-8000-000000000001';
    b := '00000000-0000-4000-8000-000000000002';
  end if;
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
  -- Keep the shared harness clean for the following fixtures. The isolated Projects
  -- suite has its own accounts and needs these rows for its subsequent assertions.
  if standalone then raise sqlstate 'PT001'; end if;
exception when sqlstate 'PT001' then null;
end $$;
