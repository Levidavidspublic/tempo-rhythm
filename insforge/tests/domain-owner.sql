begin;
do $$
declare
  missing uuid := gen_random_uuid();
begin
  begin
    insert into public.life_domains(user_id,revision,choices)
      values(missing,1,'{"domains":[],"assigned":{}}');
    raise exception 'A filing without an account was accepted';
  exception when foreign_key_violation then null;
  end;
end $$;
rollback;
