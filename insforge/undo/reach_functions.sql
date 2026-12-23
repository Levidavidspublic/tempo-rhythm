-- Undo for 20261223150100_reach-functions.sql. Puts the empty flow_reach of 20261223100100_lead-areas.sql back.
create or replace function public.flow_reach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;
drop function public.reach_person(uuid,bigint);
drop function public.reach_evening(uuid,date,text,bigint);
drop function public.reach_start(uuid,public.time_blocks,text);
drop function public.reach_morning(uuid,date,text,bigint);
drop function public.reach_phrase(uuid,text,boolean,text);
drop function public.reach_list(text[]);
drop function public.reach_title(text);
drop function public.reach_item_json(public.coach_outreach);
drop function public.reach_settings_json(public.outreach_settings);
drop function public.reach_quiet(time,time,time);
drop function public.reach_ms(timestamptz);
