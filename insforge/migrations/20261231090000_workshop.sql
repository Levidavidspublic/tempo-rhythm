-- Only the Flow server can call these functions. The caller supplies the verified session owner.
create table public.workshop_pages (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 versions jsonb[] not null default '{}',
 unique(user_id,id)
);
create table public.workshop_links (
 digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
 user_id uuid not null,
 page uuid not null,
 snapshot jsonb not null,
 expires date not null,
 foreign key(user_id,page) references public.workshop_pages(user_id,id) on delete cascade
);
alter table public.workshop_pages enable row level security;
alter table public.workshop_links enable row level security;
revoke all on public.workshop_pages,public.workshop_links from public,anon,authenticated;

create function public.flow_workshop(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
 p public.workshop_pages;
 k uuid := (a->>'id')::uuid;
 expiry date;
begin
 perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
 where g.user_id=u and g.approval_status='approved' and g.is_active is not false
 and g.deleted_at is null and person.email_verified for share of g;
 if not found then return '{"error":"approval"}'; end if;
 if op='list' then
   return jsonb_build_object('pages',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'title',versions[cardinality(versions)]->>'title') order by id)
   from public.workshop_pages where user_id=u),'[]'));
 end if;
 if op='save' and k is null then
   insert into public.workshop_pages(user_id) values(u) returning id into k;
 end if;
 select * into p from public.workshop_pages where user_id=u and id=k for update;
 if not found then return '{"error":"missing"}'; end if;
 if op='save' then
   if cardinality(p.versions) is distinct from (a->>'version')::int
     or octet_length((a->'sheet')::text)>32000 then raise exception 'stale or invalid'; end if;
   update public.workshop_pages set versions=array_append(versions,a->'sheet')
     where user_id=u and id=k returning * into p;
 elsif op='share' then
   expiry := (a->>'expires')::date;
   if expiry<=current_date or expiry>current_date+90 then return '{"error":"validation"}'; end if;
   insert into public.workshop_links values(a->>'digest',u,k,a->'snapshot',expiry);
 elsif op='stop' then
   delete from public.workshop_links where user_id=u and page=k;
 elsif op<>'open' then return '{"error":"validation"}';
 end if;
 return jsonb_build_object('id',k,'versions',p.versions,'links',
   (select count(*) from public.workshop_links where user_id=u and page=k and expires>current_date));
end $$;

create function public.workshop_read(d text) returns jsonb
language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('snapshot',(select l.snapshot from public.workshop_links l
 join public.account_gate g on g.user_id=l.user_id join auth.users person on person.id=g.user_id
 where l.digest=d and l.expires>current_date and g.approval_status='approved'
 and g.is_active is not false and g.deleted_at is null and person.email_verified))
$$;
revoke all on function public.flow_workshop(uuid,text,jsonb),public.workshop_read(text) from public,anon,authenticated;
