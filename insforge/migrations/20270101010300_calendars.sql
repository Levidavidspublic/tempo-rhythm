-- Only the server can open a feed. No client table privileges or RPC grants.
create table public.part_calendars (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision integer not null default 1,
 settings jsonb not null check (octet_length(settings::text)<=8000000),
 share_hash text unique check (share_hash ~ '^[0-9a-f]{64}$')
);
alter table public.part_calendars enable row level security;
revoke all on public.part_calendars from public, anon, authenticated;
create policy own_calendars on public.part_calendars for all to authenticated
 using (user_id=auth.uid() and public.account_is_active())
 with check (user_id=auth.uid() and public.account_is_active());

create function public.part_calendars_op(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare r public.part_calendars;
begin
 if op='publish' then
   select user_id into u from public.part_calendars where share_hash=a->>'hash';
 end if;
 if not exists(select from public.account_gate where user_id=u and approval_status='approved'
   and coalesce(is_active,true) and deleted_at is null) then return '{"denied":true}'; end if;
 if op='publish' then
   return jsonb_build_object('events',coalesce((select jsonb_agg(jsonb_build_object(
     'id',id,'title',title,'start',starts_at_ms,'end',ends_at_ms,
     'from',start_date,'until',end_date,'updated',updated_at))
     from public.calendar_events where user_id=u and deleted_at is null),'[]'));
 elsif op='save' then
   if (a->>'revision')::int=0 then
     insert into public.part_calendars(user_id,settings,share_hash)
       values(u,a->'settings',a->>'hash') on conflict(user_id) do nothing returning * into r;
   else
     update public.part_calendars set settings=a->'settings',share_hash=a->>'hash',revision=revision+1
       where user_id=u and revision=(a->>'revision')::int returning * into r;
   end if;
   if not found then return '{"stale":true}'; end if;
 elsif op='read' then
   select * into r from public.part_calendars where user_id=u;
 else raise invalid_parameter_value;
 end if;
 return jsonb_build_object('revision',coalesce(r.revision,0),'settings',r.settings,'hash',r.share_hash);
end $$;
revoke all on function public.part_calendars_op(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.part_calendars_op(uuid,text,jsonb) to project_admin;
