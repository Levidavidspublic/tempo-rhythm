-- Serialize setup across job restarts. Never replace an existing grant.
begin;
lock table public.account_gate in share row exclusive mode;
update public.account_gate g
set approval_status='approved', role='admin', approval_updated_by='self-host',
    approval_updated_at=(extract(epoch from now())*1000)::bigint,
    updated_at=(extract(epoch from now())*1000)::bigint
where not exists (select from public.account_gate where role='admin' or approval_status='approved')
  and g.user_id = (
    select u.id from auth.users u
    where :'owner' <> '' and lower(u.email)=lower(:'owner') and u.email_verified
    order by u.id limit 1
  )
  and g.approval_status='pending' and g.is_active is not false and g.deleted_at is null;
select case when exists (select from public.account_gate where role='admin' or approval_status='approved')
            then 'close' else 'waiting' end;
commit;
