-- Only project_admin can execute. No callback can restore a disconnected generation.
create function public.connect_executor(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 stamp bigint:=floor(extract(epoch from clock_timestamp())*1000);
 p public.oauth_pending; c public.connections; client public.oauth_clients; s public.connection_secrets;
begin
 perform from public.account_gate where user_id=u for update;
 if not public.connect_allowed(u) then raise insufficient_privilege; end if;
 if op='client' then
   select * into client from public.oauth_clients where issuer=a->>'issuer' and redirect_uri=a->>'redirect'
     and deleted_at is null and token_endpoint=a->>'endpoint';
   return jsonb_build_object('client',client.client_secret_cipher);
 elsif op='start' then
   insert into public.oauth_clients(issuer,redirect_uri,client_id,client_secret_cipher,key_version,
     token_endpoint_auth_method,authorization_endpoint,token_endpoint,code_challenge_s256,created_at,updated_at)
   values(a->>'issuer',a->>'redirect',a->>'clientId',a->>'client',1,a->>'method',a->>'authorize',a->>'endpoint',true,stamp,stamp)
   on conflict(issuer,redirect_uri) where deleted_at is null do update set updated_at=stamp
   where oauth_clients.client_id=excluded.client_id and oauth_clients.token_endpoint=excluded.token_endpoint
   returning * into strict client;
   update public.oauth_pending set deleted_at=stamp,code_verifier_cipher=null where user_id=u and deleted_at is null;
   insert into public.oauth_pending(user_id,provider,state_hash,code_verifier_cipher,key_version,issuer,
     resource,redirect_uri,client_row_id,return_to,expires_at,created_at,updated_at)
   values(u,'executor',a->>'hash',a->>'pending',1,client.issuer,a->>'resource',client.redirect_uri,
     client.id,'settings',stamp+600000,stamp,stamp);
   return '{}';
 elsif op in ('consume','commit') then
   select * into strict p from public.oauth_pending where user_id=u and state_hash=a->>'hash'
     and deleted_at is null and expires_at>stamp for update;
   if op='consume' and p.used_at is null then
     update public.oauth_pending set used_at=stamp,code_verifier_cipher=null where id=p.id;
     return jsonb_build_object('pending',p.code_verifier_cipher);
   end if;
   if op<>'commit' or p.used_at is null then raise insufficient_privilege; end if;
   update public.oauth_pending set deleted_at=stamp where id=p.id;
 end if;
 select * into c from public.connections where user_id=u and provider='executor' and deleted_at is null
   and status in ('connected','needs_reauth','unavailable') for update;
 select * into s from public.connection_secrets where user_id=u and connection_id=c.id and deleted_at is null;
 if op='disconnect' or op='commit' then
   update public.connection_secrets set access_token_cipher=null,refresh_token_cipher=null,deleted_at=stamp,
     updated_at=stamp where user_id=u and deleted_at is null;
   update public.connections set status='disconnected',deleted_at=stamp,updated_at=stamp
     where user_id=u and provider='executor' and deleted_at is null;
   if op='disconnect' then
     update public.oauth_pending set deleted_at=stamp,code_verifier_cipher=null where user_id=u and deleted_at is null;
     return jsonb_build_object('sealed',s.access_token_cipher);
   end if;
   insert into public.connections(id,user_id,provider,status,mcp_url,issuer,client_row_id,connected_at,created_at,updated_at)
     values((a->>'id')::uuid,u,'executor','connected',p.resource,p.issuer,p.client_row_id,stamp,stamp,stamp);
   insert into public.connection_secrets(user_id,connection_id,key_version,access_token_cipher,created_at,updated_at)
     values(u,(a->>'id')::uuid,1,a->>'sealed',stamp,stamp);
 elsif op='read' then
   if c.status is distinct from 'connected' then raise no_data_found; end if;
   return jsonb_build_object('sealed',s.access_token_cipher,'id',c.id);
 elsif op='refresh' then
   update public.connection_secrets set access_token_cipher=a->>'sealed',updated_at=stamp
     where id=s.id and connection_id=(a->>'id')::uuid and access_token_cipher=a->>'before';
   if not found then raise no_data_found; end if;
 elsif op='reauth' then
   -- A late refusal of an older grant leaves the one saved since then connected.
   update public.connections set status='needs_reauth',updated_at=stamp where id=c.id and id=(a->>'id')::uuid
     and (a->>'before' is null or s.access_token_cipher=a->>'before');
 else raise invalid_parameter_value;
 end if;
 return '{}';
end $$;
revoke execute on function public.connect_executor(uuid,text,jsonb) from public,anon,authenticated;
