begin;
update public.account_gate set approval_status = 'approved' where user_id in (:'owner_id', :'other_id');
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', :'owner_id')::text, true);
insert into public.user_preferences (user_id, larger_type, friendly_letters, extra_spacing, less_motion, warm_paper, save_sound)
values (:'owner_id', true, true, true, true, true, true);
do $$
begin
  if not exists (select from public.user_preferences where larger_type and friendly_letters
    and extra_spacing and less_motion and warm_paper and save_sound) then
    raise exception 'Missing display choices';
  end if;
end $$;
select set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', :'other_id')::text, true);
do $$
begin
  if not public.account_is_active() then
    raise exception 'The second account must be active';
  end if;
  update public.user_preferences set save_sound = false where user_id <> auth.uid();
  if found or exists (select from public.user_preferences where user_id <> auth.uid()) then
    raise exception 'Another person could see or change preferences';
  end if;
end $$;
rollback;
