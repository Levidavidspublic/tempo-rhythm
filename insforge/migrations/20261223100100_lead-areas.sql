-- One empty function per area (docs/contracts/tempo-wave.md section 6). Additive only.
-- Undo: insforge/undo/lead_areas.sql
-- Each wave 1 branch fills its own function with `create or replace` in its own migration block, and its
-- undo file puts this empty version back. Server only: u is the owner the server read from the session.
-- A refusal is {error: FailureCode}, with the codes in apps/web/lib/insforge/flow/contract.ts.
create function public.flow_today(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

create function public.flow_capture(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

create function public.flow_pages(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

create function public.flow_coach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

create function public.flow_reach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

revoke execute on function
  public.flow_today(uuid,text,jsonb),
  public.flow_capture(uuid,text,jsonb),
  public.flow_pages(uuid,text,jsonb),
  public.flow_coach(uuid,text,jsonb),
  public.flow_reach(uuid,text,jsonb),
  public.flow_jobs(uuid,text,jsonb)
  from public, anon, authenticated;
