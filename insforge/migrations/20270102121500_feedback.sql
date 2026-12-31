-- Only the server may supply u, after checking the signed session.
create table public.part_feedback (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  report jsonb not null check (octet_length(report::text) <= 150000),
  state text not null default 'new' check (state in ('new','looking','repaired')),
  answer text not null default '' check (length(answer)<=1000),
  consent boolean not null default false
);
create index feedback_by_person on public.part_feedback(user_id,created_at desc);
alter table public.part_feedback enable row level security;
create policy feedback_self on public.part_feedback using (user_id=auth.uid()) with check (user_id=auth.uid());
revoke all on public.part_feedback from public,anon,authenticated;

create function public.part_feedback_op(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  manager boolean;
  k uuid := (a->>'id')::uuid;
  result jsonb;
  wrote integer;
  waiting integer;
  stamp bigint;
begin
  select coalesce(g.role='admin',false) into manager
    from public.account_gate g join auth.users p on p.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and p.email_verified and not public.access_is_agent(u)
    for share of g;
  if not found then return '{"error":"approval"}'; end if;
  if op='send' then
    -- One send at a time, so the limits and the single notice count right.
    perform pg_advisory_xact_lock(hashtextextended('feedback.send',0));
    if not exists(select from public.part_feedback where id=k and user_id=u) then
      if (select count(*) from public.part_feedback
            where user_id=u and created_at > clock_timestamp() - interval '1 hour') >= 10
        or (select count(*) from public.part_feedback
            where user_id=u and created_at > clock_timestamp() - interval '1 day') >= 30
      then return '{"error":"limit"}'; end if;
    end if;
    insert into public.part_feedback(id,user_id,report,consent)
      values(k,u,a-'id'-'consent',coalesce((a->>'consent')::boolean,false))
      on conflict do nothing;
    get diagnostics wrote = row_count;
    if not exists(select from public.part_feedback where id=k and user_id=u
      and report=(a-'id'-'consent')) then return '{"error":"conflict"}'; end if;
    if wrote > 0 then
      stamp := trunc(extract(epoch from clock_timestamp()) * 1000)::bigint;
      insert into public.notifications(user_id,title,body,kind,created_at,updated_at)
        select g.user_id, 'A message is waiting', 'Open Tell us to read it.', 'system', stamp, stamp
        from public.account_gate g join auth.users p on p.id=g.user_id
        where g.role='admin' and g.approval_status='approved' and g.is_active is not false
          and g.deleted_at is null and p.email_verified and not public.access_is_agent(g.user_id)
          and g.user_id is distinct from u
          and not exists (
            select from public.notifications n
            where n.user_id=g.user_id and n.title='A message is waiting'
              and n.read_at is null and n.deleted_at is null
          );
    end if;
  elsif op='undo' then
    delete from public.part_feedback where id=k and user_id=u;
  elsif op='answer' and manager then
    update public.part_feedback set state=a->>'state',answer=a->>'answer' where id=k;
    if not found then return '{"error":"missing"}'; end if;
  elsif op='counts' then
    -- Server-only research operation. No filters or small cohorts.
    select coalesce(jsonb_object_agg(kind,n),'{}') into result from (
      select report->>'kind' kind,count(*) n from public.part_feedback
      where consent group by 1 having count(distinct user_id)>=5
    ) totals;
    return jsonb_build_object('counts',result);
  elsif op='mine' or (op='inbox' and manager) then
    select coalesce(jsonb_agg(report || jsonb_build_object('id',id,'state',state,
      'answer',answer) order by created_at desc),'[]') into result
      from public.part_feedback where user_id=u or (op='inbox' and manager);
    if manager then
      select count(*) into waiting from public.part_feedback where state='new';
      return jsonb_build_object('items',result,'manager',manager,'waiting',waiting);
    end if;
    return jsonb_build_object('items',result,'manager',manager);
  else return '{"error":"forbidden"}';
  end if;
  return '{"ok":true}';
end $$;
revoke all on function public.part_feedback_op(uuid,text,jsonb) from public,anon,authenticated;
