-- Undo for 20261225130000_keys-replace.sql. Keeps the data: the three columns are renamed, never dropped. A replaced key still works.
create or replace function public.ai_key(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare k public.ai_keys;
begin
 if u is null then raise insufficient_privilege; end if;
 if op='add' then
   if (select count(*) from public.ai_keys where user_id=u and deleted_at is null) >= 20 then
     return jsonb_build_object('full',true);
   end if;
   insert into public.ai_keys(id,user_id,provider,label,base_url,model_list,secret_ciphertext,secret_hint)
   values((a->>'id')::uuid,u,a->>'provider',a->>'label',a->>'base_url',coalesce(a->'models','[]'::jsonb),
     a->>'sealed',a->>'hint');
   return jsonb_build_object('id',a->>'id');
 elsif op='list' then
   return jsonb_build_object('keys',coalesce((select jsonb_agg(jsonb_build_object('id',id,'provider',provider,
     'label',label,'base_url',base_url,'models',model_list,'hint',secret_hint,
     'created_at',floor(extract(epoch from created_at)*1000)) order by created_at desc)
     from public.ai_keys where user_id=u and deleted_at is null),'[]'::jsonb));
 elsif op='remove' then
   update public.ai_keys set deleted_at=clock_timestamp(),secret_ciphertext=null
     where user_id=u and id=(a->>'id')::uuid and deleted_at is null;
   return jsonb_build_object('removed',found);
 elsif op in ('get','resolve') then
   if op='get' then
     select * into k from public.ai_keys where user_id=u and id=(a->>'id')::uuid and deleted_at is null;
   else
     select * into k from public.ai_keys where user_id=u and deleted_at is null
       and model_list ? (a->>'model') order by created_at desc limit 1;
   end if;
   if k.id is null then return jsonb_build_object('key',null); end if;
   return jsonb_build_object('key',jsonb_build_object('id',k.id,'provider',k.provider,'base_url',k.base_url,
     'models',k.model_list,'sealed',k.secret_ciphertext));
 end if;
 raise invalid_parameter_value;
end $$;

create or replace function public.flow_keys(u uuid, op text, a jsonb) returns jsonb
language plpgsql volatile set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

do $$
begin
  execute format('alter table public.ai_keys rename column version to %I',
    '_to_delete_version_'||to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS'));
  execute format('alter table public.ai_keys rename column form_mark to %I',
    '_to_delete_form_mark_'||to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS'));
  execute format('alter table public.ai_keys rename column form_turn to %I',
    '_to_delete_form_turn_'||to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS'));
end $$;
