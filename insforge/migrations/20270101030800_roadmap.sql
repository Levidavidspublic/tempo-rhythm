-- Only the signed-session server calls this function. Revision tokens prevent
-- a stale tab (including Undo) from replacing another tab's work.
create table public.part_roadmap (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  revision uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('path','wish')),
  content jsonb not null check (jsonb_typeof(content)='object' and octet_length(content::text)<=131072),
  state text not null default 'new' check(state in ('new','looking','repaired')),
  primary key(user_id,id)
);
alter table public.part_roadmap enable row level security;
create policy roadmap_owner on public.part_roadmap for all
  using (auth.uid()=user_id) with check (auth.uid()=user_id);
revoke all on public.part_roadmap from public, anon, authenticated;

create function public.part_roadmap_op(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  k uuid := (a->>'id')::uuid;
  rev uuid := (a->>'revision')::uuid;
  result jsonb;
begin
  perform from public.account_gate where user_id=u for share;
  if not public.connect_allowed(u) or public.access_is_agent(u) then
    return '{"error":"approval"}';
  end if;
  if op='pages' then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title) order by updated_at desc),'[]')
      into result from public.notes where user_id=u and deleted_at is null;
    return jsonb_build_object('pages',result);
  elsif op='page' then
    select jsonb_build_object('title',title,'body',body) into result from public.notes
      where user_id=u and id=k and deleted_at is null;
    return coalesce(result,'{"error":"missing"}'::jsonb);
  elsif op='save' and rev is null then
    insert into public.part_roadmap(user_id,id,kind,content)
      values(u,k,a->>'kind',a->'content') on conflict do nothing;
    if not found then return '{"error":"conflict"}'; end if;
  elsif op='save' then
    update public.part_roadmap set content=a->'content',revision=gen_random_uuid()
      where user_id=u and id=k and revision=rev and kind='path' and a->>'kind'='path';
    if not found then return '{"error":"conflict"}'; end if;
  elsif op='remove' then
    delete from public.part_roadmap where user_id=u and id=k and revision=rev;
    if not found then return '{"error":"conflict"}'; end if;
  elsif op is distinct from 'mine' then
    return '{"error":"invalid"}';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision,
    'kind',kind,'content',content,'state',state) order by created_at desc,id),'[]')
    into result from public.part_roadmap where user_id=u;
  return jsonb_build_object('items',result);
end $$;
revoke all on function public.part_roadmap_op(uuid,text,jsonb) from public,anon,authenticated;
