-- Agent talk keeps one JSON book per person. Revision checks stop a second tab
-- from spending past the limit or putting a late answer back after a stop.
create table public.part_agenttalk (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1,
  body jsonb not null check (jsonb_typeof(body)='object' and octet_length(body::text)<=262144)
);
alter table public.part_agenttalk enable row level security;
revoke all on public.part_agenttalk from public, anon, authenticated;

create function public.part_agenttalk_state(u uuid, expected bigint, next_body jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare snapshot public.part_agenttalk;
begin
  perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified
      and coalesce(g.legacy_convex_id,'') not like 'agent:%' for share of g;
  if not found then return '{"error":"approval"}'; end if;
  if next_body is null then
    select * into snapshot from public.part_agenttalk where user_id=u;
  elsif expected=0 then
    insert into public.part_agenttalk(user_id,body) values(u,next_body)
      on conflict do nothing returning * into snapshot;
  else
    update public.part_agenttalk set body=next_body,revision=revision+1
      where user_id=u and revision=expected returning * into snapshot;
  end if;
  if not found and next_body is not null then return '{"conflict":true}'; end if;
  return jsonb_build_object('revision',coalesce(snapshot.revision,0),'body',snapshot.body);
end $$;
revoke all on function public.part_agenttalk_state(uuid,bigint,jsonb) from public,anon,authenticated;
