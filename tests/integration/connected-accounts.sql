-- Run with psql -X -v ON_ERROR_STOP=1 against an empty disposable Postgres database.
begin;
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key,email_verified boolean default true);
create table public.account_gate(user_id uuid,approval_status text default 'approved',is_active boolean,deleted_at bigint);
\ir ../../insforge/migrations/20261127160000_tempo-connections.sql
-- Gate fixture from connect-mcp. The rest of that migration needs unrelated task and note tables.
create function public.connect_allowed(u uuid) returns boolean language sql stable
set search_path = pg_catalog,pg_temp as $$
 select exists(select from public.account_gate g join auth.users a on a.id=g.user_id
   where g.user_id=u and a.email_verified and g.approval_status='approved'
     and coalesce(g.is_active,true) and g.deleted_at is null)
$$;
\ir ../../insforge/migrations/20261218170100_connect-executor.sql
\ir ../../insforge/migrations/20261228170000_connected-accounts.sql
\ir ../../insforge/migrations/20261229015500_account-reconnect.sql

do $$
declare
  owner_id uuid:=gen_random_uuid();
  other_id uuid:=gen_random_uuid();
  grant_data jsonb:=jsonb_build_object('id',gen_random_uuid(),'hash','stub','pending','stub',
    'subject','garden','sealed','first','digest','once','account','app_fern');
  fern jsonb:='{"url":"https://fern.example.org/mcp","entry":{"app":"app_fern","publicServer":true}}';
  mint jsonb:='{"url":"https://mint.example.org/mcp","entry":{"app":"app_mint","publicServer":false}}';
  saved jsonb;
  next_grant jsonb;
begin
  insert into auth.users(id) values(owner_id),(other_id);
  insert into account_gate(user_id) values(owner_id),(other_id);
  perform connected_accounts(owner_id,'start',grant_data);
  perform connected_accounts(owner_id,'consume',grant_data);
  perform connected_accounts(owner_id,'commit',grant_data);
  perform connected_accounts(owner_id,'import',grant_data||fern);
  perform connected_accounts(owner_id,'import',grant_data||mint);
  begin
    perform connected_accounts(owner_id,'import',grant_data||fern);
    raise exception 'duplicate accepted';
  exception when invalid_parameter_value then null; end;
  perform connected_accounts(owner_id,'used',grant_data);
  perform connected_accounts(owner_id,'prepare',grant_data);
  saved:=connected_accounts(owner_id,'read','{}');
  if connected_accounts(other_id,'read','{}') is distinct from '{"sealed":null}'::jsonb then raise exception 'cross-owner read'; end if;

  next_grant:=grant_data||jsonb_build_object('id',gen_random_uuid(),'sealed','second');
  perform connected_accounts(owner_id,'start',next_grant);
  perform connected_accounts(owner_id,'refresh',grant_data||'{"before":"first","sealed":"renewed"}');
  begin
    perform connected_accounts(owner_id,'reauth',grant_data||'{"before":"first"}');
    raise exception 'stale refusal accepted';
  exception when invalid_parameter_value then null; end;
  perform connected_accounts(owner_id,'reauth',grant_data||'{"before":"renewed"}');
  if connected_accounts(owner_id,'read','{}') is distinct from '{"sealed":null}'::jsonb then raise exception 'expired access'; end if;
  if not exists(select from executor_retired where user_id=owner_id and sealed='renewed') then
    raise exception 'expired grant not retired';
  end if;
  update account_gate set approval_status='revoked' where user_id=owner_id;
  begin
    perform connected_accounts(owner_id,'consume',next_grant);
    raise exception 'revoked callback';
  exception when insufficient_privilege then null; end;
  begin
    perform connected_accounts(owner_id,'read','{}');
    raise exception 'revoked read';
  exception when insufficient_privilege then null; end;
  update account_gate set approval_status='approved' where user_id=owner_id;
  perform connected_accounts(owner_id,'consume',next_grant);
  perform connected_accounts(owner_id,'commit',next_grant);
  if (connected_accounts(owner_id,'read','{}') - 'sealed' - 'id') is distinct from
     (saved - 'sealed' - 'id') then raise exception 'lost settings'; end if;
  begin
    perform connected_accounts(owner_id,'approve',next_grant);
    raise exception 'stale consent';
  exception when invalid_parameter_value then null; end;
  begin
    perform connected_accounts(owner_id,'forget',grant_data||fern);
    raise exception 'old grant removed app';
  exception when invalid_parameter_value then null; end;
  perform connected_accounts(other_id,'start',grant_data);
  perform connected_accounts(other_id,'consume',grant_data);
  begin
    perform connected_accounts(other_id,'commit',grant_data);
    raise exception 'duplicate Executor identity';
  exception when unique_violation then null; end;
  perform connected_accounts(owner_id,'forget',next_grant||fern);
  saved:=connected_accounts(owner_id,'read','{}');
  if saved->'imports' is distinct from jsonb_build_object(mint->>'url',mint->'entry')
     or saved->'used' is distinct from '{}'::jsonb then raise exception 'wrong removal'; end if;

  next_grant:=next_grant||jsonb_build_object('id',gen_random_uuid(),'subject','books','sealed','third');
  perform connected_accounts(owner_id,'start',next_grant);
  perform connected_accounts(owner_id,'consume',next_grant);
  perform connected_accounts(owner_id,'commit',next_grant);
  if connected_accounts(owner_id,'read','{}')->'imports' is distinct from '{}'::jsonb then
    raise exception 'imports crossed identities';
  end if;
  perform connected_accounts(owner_id,'import',next_grant||mint);
  perform connected_accounts(owner_id,'disconnect','{}');
  if exists(select from tempo_account_grants where user_id=owner_id) then raise exception 'sign-out retained metadata'; end if;
end $$;
rollback;
