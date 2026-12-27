-- Undo: insforge/undo/study_review.sql. One immutable receipt per explicit action.
-- The latest receipt is the card's state. Even Undo to unrated has a fresh version.
create table public.study_reviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid not null references public.flow_items(id) on delete cascade,
  request_id uuid not null,
  sequence_id bigint generated always as identity,
  action text not null check (action in ('again','knew','undo')),
  prior_id uuid,
  review jsonb,
  primary key(user_id,card_id,request_id),
  check (review is not null or action='undo'),
  check (review is null or (
    jsonb_typeof(review)='object' and
    review ?& array['rating','reviewedAt','repetitions','ease','intervalDays','dueOn'] and
    review - array['rating','reviewedAt','repetitions','ease','intervalDays','dueOn']='{}'::jsonb and
    review->>'rating' in ('again','knew') and
    jsonb_typeof(review->'reviewedAt')='number' and
    jsonb_typeof(review->'repetitions')='number' and
    jsonb_typeof(review->'ease')='number' and
    jsonb_typeof(review->'intervalDays')='number' and
    jsonb_typeof(review->'dueOn')='string' and
    (review->>'dueOn')::date is not null
  ))
);
create index study_reviews_latest on public.study_reviews(user_id,card_id,sequence_id desc);
alter table public.study_reviews enable row level security;
revoke all on public.study_reviews from public, anon, authenticated;

create function public.flow_study(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  zone text;
  items jsonb;
  card uuid;
  version bigint;
  rid uuid;
  gesture text;
  prior public.study_reviews%rowtype;
  existing text;
  snapshot jsonb;
  previous_id uuid;
begin
  if u is null then raise insufficient_privilege; end if;
  select coalesce((select time_zone from public.user_preferences where user_id=u and deleted_at is null),
    (select name from pg_timezone_names where name=a->>'browserZone'),'UTC') into zone;
  if op='list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'version',c.updated_at,
      'seen',r.request_id,'review',r.review) order by c.created_at,c.id),'[]') into items
    from public.flow_items c left join lateral (
      select request_id,review from public.study_reviews where user_id=u and card_id=c.id
      order by sequence_id desc limit 1
    ) r on true
    where c.user_id=u and c.kind='card' and c.deleted_at is null;
    return jsonb_build_object('items',items,'zone',zone);
  end if;

  card := (a->>'id')::uuid;
  rid := (a->>'request')::uuid;
  gesture := case when op='undo' then 'undo' else a->>'rating' end;
  if op is null or op not in ('prepare','rate','undo') or rid is null or gesture is null
    or (op<>'undo' and gesture not in ('again','knew')) then raise invalid_parameter_value; end if;

  -- Serialize with card edits and archive, including when there is no first receipt yet.
  select updated_at into strict version from public.flow_items
    where user_id=u and id=card and kind='card' and deleted_at is null for update;
  select action into existing from public.study_reviews
    where user_id=u and card_id=card and request_id=rid;
  if found then
    if existing<>gesture then return '{"error":"conflict"}'; end if;
    return '{"replayed":true}';
  end if;
  select * into prior from public.study_reviews where user_id=u and card_id=card
    order by sequence_id desc limit 1;
  if version is distinct from (a->>'version')::bigint
    or prior.request_id is distinct from (a->>'seen')::uuid then return '{"error":"stale"}'; end if;
  if op='prepare' then return jsonb_build_object('review',prior.review,'zone',zone); end if;

  if op='undo' then
    if prior.review is null then return '{"error":"stale"}'; end if;
    if prior.prior_id is not null then
      select review,prior_id into strict snapshot,previous_id from public.study_reviews
        where user_id=u and card_id=card and request_id=prior.prior_id;
    end if;
  else
    if zone is distinct from a->>'zone' then return '{"error":"stale"}'; end if;
    snapshot := a->'review';
    if snapshot->>'rating' is distinct from gesture then raise invalid_parameter_value; end if;
    previous_id := prior.request_id;
  end if;
  insert into public.study_reviews(user_id,card_id,request_id,action,prior_id,review)
    values(u,card,rid,gesture,previous_id,snapshot);
  return jsonb_build_object('seen',rid,'review',snapshot);
exception
  when no_data_found then return '{"error":"missing"}';
  when data_exception or check_violation or not_null_violation then return '{"error":"validation"}';
end $$;
revoke execute on function public.flow_study(uuid,text,jsonb) from public, anon, authenticated;
