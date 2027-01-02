create or replace function public.executor_cleanup(op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare stamp timestamptz := clock_timestamp(); batch jsonb;
begin
  if op='finish' then
    delete from public.executor_retired where id in (select value::uuid from jsonb_array_elements_text(a->'ids'));
    return '{}';
  end if;
  if op is distinct from 'claim' then raise invalid_parameter_value; end if;
  -- Account deletion still has a 24-hour limit. For an existing person,
  -- keep an unconfirmed management grant available for another attempt.
  delete from public.executor_retired r where created_at <= stamp-interval '24 hours'
    and not exists(select from public.account_retries t join auth.users person on person.id=r.user_id
      where t.retired=r.id);
  with due as (
    select id from public.executor_retired where next_try<=stamp
      or (id=(a->>'first')::uuid and user_id=(a->>'retryUser')::uuid
          and exists(select from public.account_retries t where t.retired=executor_retired.id))
    order by (id=(a->>'first')::uuid) desc,next_try,id limit 3 for update skip locked
  ), claimed as (
    update public.executor_retired r set tries=tries+1,next_try=stamp+interval '5 minutes'
    from due where r.id=due.id returning r.*
  )
  select jsonb_agg(jsonb_build_object('id',r.id,'user',r.user_id,'sealed',r.sealed,
    'current',case when t.retired is null then s.access_token_cipher else g.access_token_cipher end)
    order by (r.id=(a->>'first')::uuid) desc,r.id) into batch
    from claimed r
    left join public.account_retries t on t.retired=r.id
    left join public.tempo_account_grants g on g.user_id=r.user_id
    left join public.connections c on c.user_id=r.user_id and c.deleted_at is null
      and c.provider='executor' and c.status in ('connected','needs_reauth','unavailable')
    left join public.connection_secrets s on s.connection_id=c.id and s.user_id=r.user_id and s.deleted_at is null;
  return jsonb_build_object('rows',coalesce(batch,'[]'));
end $$;
revoke all on function public.executor_cleanup(text,jsonb) from public,anon,authenticated;
