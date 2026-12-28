create table public.connect_skills (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check(length(name) between 1 and 100),
 description text not null check(length(description) between 1 and 1500),
 body text not null check(length(body) between 1 and 131072),
 enabled boolean not null default true,
 deleted_at timestamptz
);
create unique index connect_skills_names on public.connect_skills(user_id,lower(name)) where deleted_at is null;
alter table public.connect_skills enable row level security;
revoke all on public.connect_skills from public,anon,authenticated;

create function public.connect_library(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare item jsonb; chosen public.connect_skills;
begin
 if not public.connect_allowed(u) then raise insufficient_privilege; end if;
 if op='import' then
   for item in select value from jsonb_array_elements(a->'items') loop
     insert into public.connect_skills(user_id,name,description,body)
       values(u,item->>'name',item->>'description',item->>'body')
       on conflict(user_id,lower(name)) where deleted_at is null do update set
         description=excluded.description,body=excluded.body;
   end loop;
 elsif op in ('toggle','remove') then
   update public.connect_skills set enabled=case when op='toggle' then (a->>'enabled')::boolean else false end,
     deleted_at=case when op='remove' then clock_timestamp() end
     where user_id=u and id=(a->>'id')::uuid and deleted_at is null;
   if not found then raise no_data_found; end if;
 elsif op='load' then
   select * into strict chosen from public.connect_skills where user_id=u and enabled and deleted_at is null
     and id=(a->>'id')::uuid and description=a->>'description';
   return jsonb_build_object('name',chosen.name,'body',chosen.body);
 elsif op not in ('list','index') then raise invalid_parameter_value;
 end if;
 return jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'name',name,'description',description,'enabled',enabled) order by name)
   from public.connect_skills where user_id=u and deleted_at is null and (op<>'index' or enabled)),'[]'));
end $$;
revoke execute on function public.connect_library(uuid,text,jsonb) from public,anon,authenticated;
