drop function public.crew_journal(uuid,uuid,text,text,bigint);
drop index public.crew_children;
drop function public.crew_member(uuid,uuid,uuid,uuid,boolean);
drop function public.crew_limit(uuid,uuid,uuid,uuid);
alter function crew_internal.crew_limit(uuid,uuid,uuid,uuid) set schema public;
-- Restore the single-recipient guard before dropping the extra pins.
create or replace function public.crew(u uuid,h text,op text,a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare gate jsonb;
begin
  if h is not null and op='offer' then
    gate := crew_internal.crew(null,h,'inbox','{}');
    if gate ? 'status' then return gate; end if;
    if not exists(select 1 from public.crew_agents where digest=h and delegate
      and (recipient is null or recipient=(a->>'to')::uuid)) then
      return '{"status":403}';
    end if;
  end if;
  return crew_internal.crew(u,h,op,a);
end $$;
alter table public.crew_agents drop constraint crew_pin_required, drop column revision, drop column additional;
