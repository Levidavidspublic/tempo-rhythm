-- Only project_admin calls plans_op. No direct browser reads, including coupon rosters.
create table public.plan_prices (
  plan text primary key check (plan in ('essential','voice')),
  cents integer not null check (cents>0),
  dated date not null, price_id text unique check (price_id ~ '^pri_[a-z0-9]+$'),
  approved boolean not null default false check (not approved or price_id is not null)
);
insert into public.plan_prices(plan,cents,dated) values
 ('essential',2000,'2026-12-29'),('voice',5000,'2026-12-29');

create table public.plan_links (
  id uuid primary key default gen_random_uuid(),
  creator uuid not null references auth.users on delete cascade,
  plan text not null references public.plan_prices,
  cap int not null check (cap between 1 and 1000),
  percent int not null check (percent between 1 and 99),
  expires timestamptz not null, stopped boolean not null default false
);
create table public.plan_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  plan text not null references public.plan_prices,
  coupon uuid references public.plan_links on delete set null,
  price text, txn text unique, sub text unique, state text not null default 'opening',
  started timestamptz not null default clock_timestamp(),
  changed timestamptz, ends timestamptz, renews timestamptz, stopping boolean not null default false
);
create unique index plan_one on public.plan_orders(user_id) where state not in ('canceled','preview');
create unique index plan_use on public.plan_orders(user_id,coupon) where coupon is not null;
create table public.plan_events (
  event text primary key, purchase uuid not null references public.plan_orders on delete cascade,
  occurred timestamptz not null, receipt text unique
);
alter table public.plan_prices enable row level security;
alter table public.plan_links enable row level security;
alter table public.plan_orders enable row level security;
alter table public.plan_events enable row level security;
revoke all on public.plan_prices,public.plan_links,public.plan_orders,public.plan_events from public,anon,authenticated;

create function public.plans_op(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  o plan_orders; c plan_links; p plan_prices;
  boss boolean := coalesce((a->>'boss')::boolean,false);
  paid boolean := coalesce((a->>'paid')::boolean,false);
  code uuid := (a->>'code')::uuid;
  users jsonb; links jsonb; offer jsonb;
begin
  if op in ('bind','event') then
    -- A signed transaction can bind only a checkout created here. Never trust custom_data.
    select * into o from plan_orders where
      (txn=a->>'txn' or sub=a->>'sub') and state<>'preview' for update;
    if not found or exists(select from plan_events where event=a->>'event') then return '{}'; end if;
    if o.sub is null and o.txn=a->>'txn' and o.price=a->>'price' then
      update plan_orders set sub=a->>'sub' where id=o.id returning * into o;
    end if;
    if o.sub is null or o.sub is distinct from a->>'sub' then return '{}'; end if;
    if op='bind' then return jsonb_build_object('price',o.price); end if;
    insert into plan_events values(a->>'event',o.id,(a->>'occurred')::timestamptz,a->>'txn')
      on conflict do nothing;
    if found then
      -- Canonical subscription revision wins, even on a delayed first payment.
      update plan_orders set state=a->>'state', changed=(a->>'changed')::timestamptz,
        ends=(a->>'ends')::timestamptz, renews=(a->>'renews')::timestamptz,
        stopping=(a->>'stopping')::boolean
        where id=o.id and (changed is null or changed<(a->>'changed')::timestamptz);
    end if;
    return '{}';
  end if;

  perform 1 from account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false and g.deleted_at is null
      and person.email_verified and coalesce(g.legacy_convex_id,'') not like 'agent:%' for update of g;
  if not found then return '{"denied":true}'; end if;
  -- A crashed create request never returned a transaction to the browser.
  delete from plan_orders where user_id=u and state='opening' and sub is null and txn is null
    and started < clock_timestamp()-interval '2 minutes';
  select * into o from plan_orders where user_id=u and state not in ('preview','canceled') for update;
  select * into p from plan_prices where plan=a->>'plan';
  if code is not null then
    select * into c from plan_links where id=code for update;
    if c.id is not null and not c.stopped and c.expires>clock_timestamp()
      and (select count(*) from plan_orders where coupon=code)<c.cap
      and not exists(select from plan_orders where user_id=u and coupon=code) then
      offer:=jsonb_build_object('plan',c.plan,'percent',c.percent,'expires',c.expires);
    end if;
  end if;
  if op='make' and boss and (a->>'expires')::timestamptz>clock_timestamp() then
    insert into plan_links(creator,plan,cap,percent,expires)
      values(u,p.plan,(a->>'cap')::int,(a->>'percent')::int,(a->>'expires')::timestamptz);
  elsif op in ('stop','restart') and boss and c.creator=u then
    update plan_links set stopped=(op='stop') where id=code;
  elsif op='preview' and not paid and offer is not null then
    insert into plan_orders(user_id,coupon,plan,state) values(u,code,c.plan,'preview');
  elsif op='undo' then
    delete from plan_orders where user_id=u and coupon=code and state='preview';
  elsif op='reserve' and paid and p.approved and p.plan='essential' and o.id is null
    and (code is null or (offer is not null and c.plan=p.plan)) then
    insert into plan_orders(user_id,coupon,plan,price) values(u,code,p.plan,p.price_id) returning * into o;
    return jsonb_build_object('id',o.id,'price',o.price,'percent',c.percent,'cents',p.cents);
  elsif op='attach' and o.id=(a->>'id')::uuid and o.state='opening' then
    update plan_orders set txn=a->>'txn',state='pending' where id=o.id;
  elsif op='release' and o.id=(a->>'id')::uuid and o.sub is null and o.state in ('opening','pending') then
    delete from plan_orders where id=o.id;
  elsif op='schedule' and o.id=(a->>'id')::uuid and o.sub is not null then
    update plan_orders set stopping=(a->>'stopping')::boolean,renews=(a->>'renews')::timestamptz
      where id=o.id and (changed is null or changed<=(a->>'changed')::timestamptz);
  elsif op='receipt' then
    return jsonb_build_object('ok',exists(select from plan_events e join plan_orders r on r.id=e.purchase
      where r.user_id=u and e.receipt=a->>'txn'));
  elsif op='read' then
    if boss then
      select jsonb_agg(to_jsonb(l)||jsonb_build_object('uses',coalesce((
        select jsonb_agg(jsonb_build_object('person',r.user_id,'state',r.state,'at',r.started) order by r.started desc)
        from plan_orders r where r.coupon=l.id),'[]')) order by l.expires desc)
        into links from plan_links l where creator=u;
    end if;
    select jsonb_agg(coupon) into users from plan_orders where user_id=u and state='preview';
    return jsonb_build_object('owner',boss,'charging',paid,'links',coalesce(links,'[]'),
      'prices',(select jsonb_agg(to_jsonb(t)-'price_id' order by cents) from plan_prices t),
      'offer',offer,'saved',coalesce(users,'[]'),'order',case when o.id is not null then to_jsonb(o)-'user_id'-'price' end,
      'access',case when not paid then case when boss then 'voice' else 'essential' end
        when o.state='active' and o.ends>clock_timestamp() then o.plan else 'free' end,
      'receipts',coalesce((select jsonb_agg(jsonb_build_object('txn',receipt,'at',occurred) order by occurred desc)
        from plan_events e join plan_orders r on r.id=e.purchase where r.user_id=u and receipt is not null),'[]'));
  else return '{"denied":true}';
  end if;
  return '{"ok":true}';
end $$;
revoke all on function public.plans_op(uuid,text,jsonb) from public,anon,authenticated;
