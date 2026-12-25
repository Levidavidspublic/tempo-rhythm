-- The keys area: replace a key, and whose key answered (docs/specs/tempo-wave/wave3.md, keys). Additive only.
-- Undo: insforge/undo/keys_replace.sql
alter table public.ai_keys add column version integer not null default 1;
-- What the form held that wrote this row, as a mark that only the server can make. Empty once anybody else changes the
-- row, so a mark says: this is still what that form made.
alter table public.ai_keys add column form_mark text check(form_mark ~ '^[0-9a-f]{64}$');
-- The highest send of that form that was seen. An older one that arrives late changes nothing.
alter table public.ai_keys add column form_turn integer check(form_turn > 0);

-- The function of 20261221020000_tempo-ai-keys.sql, with:
-- add:     also a.mark and a.turn (which send of this form it is). For an id that is known, one update decides and writes:
--          the same content, still there: {id}. The key and its version stay.
--          other content, a higher turn, and the row is still what this form made: {id, replaced:true}, all of it at once.
--          anything else, so also when somebody replaced or removed the row since: {changed:true}, and nothing is written.
-- list:    also the version of each row, and as_sent: it is still what its form made.
-- replace: a = {id, sealed, hint, version?}. Only the sealed key and its hint change, in one statement.
--          With provider, label, base_url and models too, those change in the same statement.
-- remove:  a = {id, version?}. As before.
-- With a version, a row that changed since answers {stale:true}. A row that is gone, or not this person's: {missing:true}.
create or replace function public.ai_key(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare k public.ai_keys;
 want integer := (a->>'version')::integer;
 turn integer := (a->>'turn')::integer;
begin
 if u is null then raise insufficient_privilege; end if;
 if op='add' then
   -- One at a time for each person, so two taps at once make one key and nobody passes 20.
   perform pg_advisory_xact_lock(hashtextextended('ai_key:'||u::text,0));
   if exists(select from public.ai_keys where user_id=u and id=(a->>'id')::uuid) then
     -- Each condition stands in the update itself. When another tab has the row, the update waits for it, and then
     -- looks at the row as that tab left it.
     update public.ai_keys set form_turn=greatest(form_turn,turn)
       where user_id=u and id=(a->>'id')::uuid and deleted_at is null and form_mark = a->>'mark'
         and provider = a->>'provider' and label = a->>'label' and base_url = a->>'base_url'
         and model_list = a->'models' and secret_hint = a->>'hint';
     if found then return jsonb_build_object('id',a->>'id'); end if;
     update public.ai_keys set provider=a->>'provider',label=a->>'label',base_url=a->>'base_url',model_list=a->'models',
       secret_ciphertext=a->>'sealed',secret_hint=a->>'hint',form_mark=a->>'mark',form_turn=turn,version=version+1
       where user_id=u and id=(a->>'id')::uuid and deleted_at is null and form_mark is not null and form_turn < turn;
     if found then return jsonb_build_object('id',a->>'id','replaced',true); end if;
     return jsonb_build_object('changed',true);
   end if;
   if (select count(*) from public.ai_keys where user_id=u and deleted_at is null) >= 20 then
     return jsonb_build_object('full',true);
   end if;
   insert into public.ai_keys(id,user_id,provider,label,base_url,model_list,secret_ciphertext,secret_hint,form_mark,form_turn)
   values((a->>'id')::uuid,u,a->>'provider',a->>'label',a->>'base_url',coalesce(a->'models','[]'::jsonb),
     a->>'sealed',a->>'hint',a->>'mark',turn);
   return jsonb_build_object('id',a->>'id');
 elsif op='list' then
   return jsonb_build_object('keys',coalesce((select jsonb_agg(jsonb_build_object('id',id,'provider',provider,
     'label',label,'base_url',base_url,'models',model_list,'hint',secret_hint,'version',version,'as_sent',form_mark is not null,
     'created_at',floor(extract(epoch from created_at)*1000)) order by created_at desc)
     from public.ai_keys where user_id=u and deleted_at is null),'[]'::jsonb));
 elsif op in ('replace','remove') then
   if op='remove' then
     update public.ai_keys set deleted_at=clock_timestamp(),secret_ciphertext=null,form_mark=null,version=version+1
       where user_id=u and id=(a->>'id')::uuid and deleted_at is null and (want is null or version=want);
     if found then return jsonb_build_object('removed',true); end if;
   else
     if a->>'sealed' is null or a->>'hint' is null then raise invalid_parameter_value; end if;
     update public.ai_keys set secret_ciphertext=a->>'sealed',secret_hint=a->>'hint',form_mark=null,version=version+1,
       provider=coalesce(a->>'provider',provider),label=coalesce(a->>'label',label),
       base_url=coalesce(a->>'base_url',base_url),model_list=coalesce(a->'models',model_list)
       where user_id=u and id=(a->>'id')::uuid and deleted_at is null and (want is null or version=want);
     if found then return jsonb_build_object('id',a->>'id','hint',a->>'hint'); end if;
   end if;
   -- Nothing was written. Say why.
   if exists(select from public.ai_keys where user_id=u and id=(a->>'id')::uuid and deleted_at is null)
     then return jsonb_build_object('stale',true); end if;
   return jsonb_build_object('missing',true,'removed',false);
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

-- Server only: u is the owner the server read from the session.
-- providers: the person's live keys, newest first. The server puts them under their providers.
-- answered:  a = {messageIds: 1 to 200}. Whose key each of the person's own saved answers used. Others are left out.
create or replace function public.flow_keys(u uuid, op text, a jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  ids jsonb := a->'messageIds';
begin
  if u is null then raise insufficient_privilege; end if;
  if op = 'providers' then
    return jsonb_build_object('keys',coalesce((select jsonb_agg(jsonb_build_object('id',id,'provider',provider,
      'label',label,'hint',secret_hint,'models',model_list,
      'createdAt',floor(extract(epoch from created_at)*1000)) order by created_at desc,id)
      from public.ai_keys where user_id=u and deleted_at is null),'[]'::jsonb));
  elsif op = 'answered' and jsonb_typeof(ids) = 'array' then
    if jsonb_array_length(ids) not between 1 and 200 or exists(select from jsonb_array_elements(ids) x
      where jsonb_typeof(x) <> 'string' or x#>>'{}' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
      then return jsonb_build_object('error','validation'); end if;
    return jsonb_build_object('answers',coalesce((select jsonb_agg(jsonb_build_object('messageId',m.id,
      'whose',case when m.byok then 'yours' else 'tempo' end,'provider',m.provider) order by asked.place)
      from (select x.id::uuid as id,min(x.place) as place
        from jsonb_array_elements_text(ids) with ordinality x(id,place) group by 1) asked
      join public.messages m on m.id=asked.id
      where m.user_id=u and m.role='assistant' and m.deleted_at is null),'[]'::jsonb));
  end if;
  return jsonb_build_object('error','validation');
end $$;
revoke execute on function public.ai_key(uuid,text,jsonb), public.flow_keys(uuid,text,jsonb)
  from public, anon, authenticated;
