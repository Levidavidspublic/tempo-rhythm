-- Undo: insforge/undo/dash_layouts.sql. The Workspace sends catalogue IDs only.
create table public.dash_layouts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preset text not null,
  orders jsonb not null check (jsonb_typeof(orders) = 'object'),
  version integer not null check (version > 0),
  updated_at bigint not null
);
alter table public.dash_layouts enable row level security;
revoke all on public.dash_layouts from public, anon, authenticated;

-- Called only by the approved server route. A stale device must reload before saving.
create function public.flow_dash(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  current_layout public.dash_layouts;
  stamp bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  perform 1 from public.account_gate where user_id = u and approval_status = 'approved'
    and is_active is not false and deleted_at is null for share;
  if not found then return '{"error":"approval"}'; end if;

  if op = 'read' then
    select * into current_layout from public.dash_layouts where user_id = u;
    if not found then return '{"preset":"calm","orders":{},"version":0}'; end if;
  elsif op = 'save' then
    if jsonb_typeof(a->'orders') is distinct from 'object'
      or jsonb_typeof(a->'preset') is distinct from 'string'
      or jsonb_typeof(a->'version') is distinct from 'number'
      or length(a::text) > 4096 then return '{"error":"validation"}'; end if;
    if (a->>'version')::integer = 0 then
      insert into public.dash_layouts(user_id,preset,orders,version,updated_at)
        values (u,a->>'preset',a->'orders',1,stamp)
        on conflict (user_id) do nothing returning * into current_layout;
    else
      update public.dash_layouts set preset=a->>'preset',orders=a->'orders',
        version=version+1,updated_at=greatest(updated_at+1,stamp)
        where user_id=u and version=(a->>'version')::integer returning * into current_layout;
    end if;
    if not found then return '{"error":"stale"}'; end if;
  else
    return '{"error":"validation"}';
  end if;
  return jsonb_build_object('preset',current_layout.preset,'orders',current_layout.orders,
    'version',current_layout.version);
end $$;
revoke execute on function public.flow_dash(uuid,text,jsonb) from public, anon, authenticated;
