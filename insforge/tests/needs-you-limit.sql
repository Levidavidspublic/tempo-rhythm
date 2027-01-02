begin;
do $$
declare
  u uuid;
  gone uuid;
  live uuid;
  client uuid;
  conn uuid;
  jobs jsonb;
begin
  insert into auth.users(email,email_verified) values('needs-limit@example.invalid',true) returning id into u;
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  insert into public.oauth_clients(issuer,redirect_uri,client_id,key_version,token_endpoint_auth_method,
    authorization_endpoint,token_endpoint,code_challenge_s256,created_at,updated_at)
    values ('https://limit.invalid','https://limit.invalid/callback','fixture',1,'none',
      'https://limit.invalid/auth','https://limit.invalid/token',true,1,1) returning id into client;
  insert into public.connections(user_id,provider,status,mcp_url,issuer,client_row_id,connected_at,created_at,updated_at)
    values(u,'executor','connected','https://limit.invalid/mcp','https://limit.invalid',client,1,1,1) returning id into conn;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at,deleted_at)
    values(u,'Gone','todo','low',1,1,2) returning id into gone;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(u,'Live','todo','low',1,1) returning id into live;
  insert into public.connect_jobs(user_id,task_id,connection_id,path,input,state,created_at)
    select u,case when i<=100 then gone else live end,conn,i::text,'{}','needs you',now()+i*interval '1 second'
    from generate_series(1,201) i;
  jobs := public.connect_needs_you(u)->'jobs';
  assert jsonb_array_length(jobs)=100 and jobs#>>'{0,path}'='101' and jobs#>>'{99,path}'='200',
    'deleted tasks crowded out live jobs';
end $$;
rollback;
