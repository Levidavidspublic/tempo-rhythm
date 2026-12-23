create or replace function public.flow_today(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

-- Retain the original data for recovery.
alter table public.today_fresh rename to _to_delete_today_fresh;
alter table public.day_plans rename column mood to _to_delete_mood;
alter table public.day_plans rename column mode to _to_delete_mode;
alter table public.time_blocks rename column buffer_minutes to _to_delete_buffer_minutes;
alter table public.time_blocks rename column first_step to _to_delete_first_step;
