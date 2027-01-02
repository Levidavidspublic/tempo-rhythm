create or replace function public.flow_today(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

-- Retain the original data for recovery.
do $$
declare tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
begin
  execute format('alter table public.today_fresh rename to %I','_to_delete_today_fresh_'||tag);
  execute format('alter table public.day_plans rename column done_keys to %I','_to_delete_done_keys_'||tag);
  execute format('alter table public.day_plans rename column mood to %I','_to_delete_mood_'||tag);
  execute format('alter table public.day_plans rename column mode to %I','_to_delete_mode_'||tag);
  execute format('alter table public.time_blocks rename column buffer_minutes to %I','_to_delete_buffer_minutes_'||tag);
  execute format('alter table public.time_blocks rename column first_step to %I','_to_delete_first_step_'||tag);
end $$;
