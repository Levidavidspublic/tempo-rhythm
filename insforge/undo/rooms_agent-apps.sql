create or replace function public.flow_rooms(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;
drop trigger room_guard_change on public.room_approvals;
drop function public.room_guard_change();
drop index public.room_one_request;
alter table public.room_agents drop column role, drop column instructions, drop column apps, drop column rights_version, drop column version;
drop sequence public.room_setup_version;
