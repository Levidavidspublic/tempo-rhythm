-- Tempo bring-your-own AI keys (Tempo Flow TRD §3.1, §4.3). Additive only.
-- Undo: insforge/undo/tempo_ai_keys.sql
-- The secret is sealed on the server (AES-256-GCM, BYOK_ENCRYPTION_KEY) before it reaches this table.
-- It is stored as base64 text (not bytea) so it travels through the JSON rpc unchanged.
create table public.ai_keys (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 provider text not null check(provider ~ '^[a-z][a-z0-9-]{0,39}$'),
 label text not null check(length(label) between 1 and 80),
 base_url text not null check(base_url ~ '^https://' and length(base_url) <= 300),
 model_list jsonb not null default '[]'::jsonb
   check(jsonb_typeof(model_list)='array' and jsonb_array_length(model_list) between 1 and 50),
 secret_ciphertext text check(length(secret_ciphertext) between 1 and 8000),
 secret_hint text not null check(length(secret_hint) between 1 and 4),
 created_at timestamptz not null default clock_timestamp(),
 deleted_at timestamptz
);
create index ai_keys_user_live on public.ai_keys(user_id) where deleted_at is null;
alter table public.ai_keys enable row level security;
revoke all on public.ai_keys from public,anon,authenticated;

-- Service role only. Every op is scoped to the user id the server passes as u.
-- add:     a = {id, provider, label, base_url, models[], sealed, hint}. At most 20 live keys.
-- list:    the user's live keys, without the sealed secret.
-- remove:  soft delete; the sealed secret is cleared (the row stays).
-- get:     one live key of this user, with the sealed secret (for the Test button).
-- resolve: the newest live key of this user whose model list has a->>'model', with the sealed secret.
create function public.ai_key(u uuid,op text,a jsonb) returns jsonb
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
revoke execute on function public.ai_key(uuid,text,jsonb) from public,anon,authenticated;
