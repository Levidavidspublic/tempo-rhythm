begin;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.notes'::regclass
      and conname = 'notes_page_type_check' and convalidated
  ) then
    raise exception 'Expected the notes page-type check to have finished validation';
  end if;
end;
$$;

update public.account_gate set approval_status = 'approved'
where user_id in (:'owner_id', :'other_id');

set local role authenticated;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', :'other_id', 'role', 'authenticated')::text, true);

insert into public.notes (id, user_id, title, body, page_type, date, created_at, updated_at)
values ('24000000-0000-4000-8000-000000000151', auth.uid(), 'Neighbor journal',
  'Neighbor entry', 'journal', date '2026-12-05', 1, 1);

select set_config('request.jwt.claims',
  jsonb_build_object('sub', :'owner_id', 'role', 'authenticated')::text, true);

insert into public.notes (id, user_id, title, body, page_type, date, created_at, updated_at)
values
  ('24000000-0000-4000-8000-000000000152', auth.uid(), 'Journal',
    'My entry', 'journal', date '2026-12-05', 1, 1),
  ('24000000-0000-4000-8000-000000000153', auth.uid(), 'Brain dump',
    'My plan', 'brain-dump', date '2026-12-05', 1, 1),
  ('24000000-0000-4000-8000-000000000154', auth.uid(), 'Daily',
    'Daily note', 'daily', date '2026-12-05', 1, 1),
  ('24000000-0000-4000-8000-000000000155', auth.uid(), 'Unclassified',
    'Existing uncategorized shape', null, null, 1, 1);

do $$
begin
  if (select array_agg(page_type order by id)
      from public.notes
      where id between '24000000-0000-4000-8000-000000000151'
        and '24000000-0000-4000-8000-000000000155')
      is distinct from array['journal', 'brain-dump', 'daily', null]::text[] then
    raise exception 'Owner reads did not preserve new and existing page kinds';
  end if;

  update public.notes set body = 'Foreign update'
  where id = '24000000-0000-4000-8000-000000000151';
  if found then raise exception 'Owner could update a foreign journal'; end if;

  begin
    update public.notes set page_type = 'unsupported'
    where id = '24000000-0000-4000-8000-000000000152';
    raise exception 'The database accepted an unsupported page kind';
  exception when check_violation then null;
  end;

  begin
    insert into public.notes (user_id, title, body, page_type, date, created_at, updated_at)
    values (auth.uid(), 'Duplicate daily', '', 'daily', date '2026-12-05', 1, 1);
    raise exception 'The database accepted a duplicate live daily note';
  exception when unique_violation then null;
  end;
end;
$$;

rollback;
