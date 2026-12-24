-- Undo for 20261225120000_updates-agents.sql. Saved updates and the setting go. Jobs and rooms are not touched.
-- Puts back the empty function of 20261225100000_lead3-areas.sql.
create or replace function public.flow_updates(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;
drop function public.updates_map(uuid);
drop function public.updates_person(uuid,bigint);
drop function public.updates_save(uuid,public.agent_updates,bigint);
drop function public.updates_moment(bigint,integer,bigint);
drop function public.updates_agents(uuid);
drop function public.updates_job_says(public.harness_runs,text,text,boolean);
drop function public.updates_draft(uuid,uuid);
drop function public.updates_json(public.agent_updates);
drop function public.updates_clip(text,integer);
drop function public.updates_ms(timestamptz);
drop table public.agent_updates;
drop table public.update_settings;
