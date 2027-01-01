-- Undo: insforge/undo/week_apply.sql. Both functions leave existing rows intact.
create function public.pending_coach_card(u uuid, op text, a jsonb) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('proposal', (
    select public.flow_proposal_json(p) from public.flow_proposals p
    where p.user_id=u and p.id=(a->>'id')::uuid and p.status='pending' and p.from_area='coach'
  ))
$$;
revoke execute on function public.pending_coach_card(uuid,text,jsonb) from public, anon, authenticated;

-- One transaction, including the final calendar check. A lost reply can be retried by ID.
create function public.flow_apply_week(p_owner uuid, p_rows jsonb, p_range jsonb, p_before jsonb)
returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  item jsonb;
  after_range jsonb;
  prior_blocks jsonb;
begin
  if auth.uid() is null or auth.uid() is distinct from p_owner or not public.flow_ready()
    then raise insufficient_privilege; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 21
    then raise invalid_parameter_value; end if;
  if public.flow_today(p_owner,'range',p_range) is distinct from p_before then raise serialization_failure; end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    perform public.flow_write_time_block('create',(item->>'id')::uuid,null,(item->>'date')::date,
      item->>'title',(item->>'startMinute')::integer,(item->>'durationMinutes')::integer,
      (item->>'startsAtMs')::bigint,(item->>'endsAtMs')::bigint,'focus');
  end loop;
  after_range := public.flow_today(p_owner,'range',p_range);
  select coalesce(jsonb_agg(b order by n),'[]') into prior_blocks
    from jsonb_array_elements(after_range->'blocks') with ordinality as entries(b,n)
    where not exists (select 1 from jsonb_array_elements(p_rows) r where r->>'id'=b->>'id');
  if after_range->'events' is distinct from p_before->'events' or prior_blocks is distinct from p_before->'blocks'
    or jsonb_array_length(after_range->'blocks') <> jsonb_array_length(prior_blocks) + jsonb_array_length(p_rows)
    then raise serialization_failure; end if;
  return true;
end $$;
revoke execute on function public.flow_apply_week(uuid,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.flow_apply_week(uuid,jsonb,jsonb,jsonb) to authenticated;
