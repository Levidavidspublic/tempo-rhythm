-- Only accepted lines, explicit feedback and private owner review records. The authenticated server supplies u.
create table public.part_skills (
  user_id uuid primary key references auth.users(id) on delete cascade,
  version int not null default 1 check(version>0),
  reviews jsonb not null default '{}' check(jsonb_typeof(reviews)='object' and octet_length(reviews::text)<=32768),
  book jsonb not null default '{"lines":[],"hidden":[],"unhelpful":{}}' check(
    jsonb_typeof(book)='object' and book ?& array['lines','hidden','unhelpful']
    and book - 'lines' - 'hidden' - 'unhelpful' = '{}'::jsonb
    and jsonb_array_length(book->'lines')<=128 and jsonb_array_length(book->'hidden')<=105
    and octet_length(book::text)<=262144)
);
alter table public.part_skills enable row level security;
revoke all on public.part_skills from public,anon,authenticated;

create function public.flow_part_skills(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare result public.part_skills; is_owner boolean;
begin
  select coalesce(g.role='admin',false) and not public.access_is_agent(u) into is_owner from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified for share of g;
  if not found then return '{"error":"approval"}'; end if;
  if op='skills.read' then
    select * into result from public.part_skills where user_id=u;
    if not found then
      result.version:=0;
      result.book:='{"lines":[],"hidden":[],"unhelpful":{}}';
      result.reviews:='{}';
    end if;
  elsif op='skills.review' then
    if is_owner is not true then return '{"error":"forbidden"}'; end if;
    if a->>'version'='0' then
      insert into public.part_skills(user_id,reviews) values(u,a->'reviews')
        on conflict do nothing returning * into result;
    else
      update public.part_skills set version=version+1,reviews=a->'reviews'
        where user_id=u and version=(a->>'version')::int returning * into result;
    end if;
    if not found then return '{"error":"stale"}'; end if;
  elsif op='skills.save' then
    if a->>'version'='0' then
      insert into public.part_skills(user_id,book) values(u,a->'book')
        on conflict do nothing returning * into result;
    else
      update public.part_skills set version=version+1,book=a->'book'
        where user_id=u and version=(a->>'version')::int returning * into result;
    end if;
    if not found then return '{"error":"stale"}'; end if;
  else return '{"error":"validation"}'; end if;
  return jsonb_build_object('version',result.version,'book',result.book,'owner',is_owner,
    'reviews',case when is_owner then result.reviews else '{}'::jsonb end);
end $$;
revoke all on function public.flow_part_skills(uuid,text,jsonb) from public,anon,authenticated;
