-- One empty function per wave 3 area (docs/specs/tempo-wave/wave3.md). Additive only.
-- Undo: insforge/undo/lead3_areas.sql
-- Each wave 3 branch fills its own function with `create or replace` in its own migration block, and its
-- undo file puts this empty version back. Server only: u is the owner the server read from the session.
-- A refusal is {error: FailureCode}, with the codes in apps/web/lib/insforge/flow/contract.ts.
create function public.flow_rooms(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

create function public.flow_updates(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

create function public.flow_keys(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

create function public.flow_guide(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

revoke execute on function
  public.flow_rooms(uuid,text,jsonb),
  public.flow_updates(uuid,text,jsonb),
  public.flow_keys(uuid,text,jsonb),
  public.flow_guide(uuid,text,jsonb)
  from public, anon, authenticated;
