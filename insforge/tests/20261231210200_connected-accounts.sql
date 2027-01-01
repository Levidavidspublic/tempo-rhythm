-- Run after migrations, or inside the disposable browser setup transaction.
\if :{?browser_setup}
\else
begin;
\endif
do $$
declare r text;
begin
  if not (select relrowsecurity from pg_class where oid='public.tempo_account_grants'::regclass)
    then raise exception 'grant RLS disabled'; end if;
  foreach r in array array['anon','authenticated'] loop
    if has_table_privilege(r,'public.tempo_account_grants','select,insert,update,delete,truncate,references,trigger')
       or has_any_column_privilege(r,'public.tempo_account_grants','select,insert,update,references')
       or has_function_privilege(r,'public.connected_accounts(uuid,text,jsonb)','execute')
       or has_function_privilege(r,'public.executor_cleanup(text,jsonb)','execute')
      then raise exception 'unexpected grant access for %',r; end if;
  end loop;
end $$;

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
  insert into auth.users(id,email,email_verified) values
    (owner_id,'fern@example.invalid',true),(other_id,'mint@example.invalid',true);
  update account_gate set approval_status='approved' where user_id in (owner_id,other_id);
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
  -- A direct deletion (including a cascade) must queue exactly the deleted seal.
  update tempo_account_grants set access_token_cipher='cascade' where user_id=other_id;
  delete from tempo_account_grants where user_id=other_id;
  if (select count(*) from executor_retired where user_id=other_id and sealed='cascade') <> 1
    then raise exception 'missing retirement trigger'; end if;

  begin
    perform connected_accounts(owner_id,'disconnect',grant_data);
    raise exception 'stale sign-out removed replacement';
  exception when invalid_parameter_value then null;
  end;
  assert connected_accounts(owner_id,'read','{}')->'imports' ? (mint->>'url');
  assert not exists(select from executor_retired where sealed='third' and user_id=owner_id);
  saved:=connected_accounts(owner_id,'disconnect',next_grant);
  if exists(select from tempo_account_grants where user_id=owner_id) then raise exception 'sign-out retained metadata'; end if;
  if (select count(*) from executor_retired where user_id=owner_id and sealed='third')<>1
     or not exists(select from executor_retired where user_id=owner_id and sealed='third' and id=(saved->>'retired')::uuid)
    then raise exception 'wrong retired id'; end if;
  if executor_cleanup('claim',jsonb_build_object('first',saved->>'retired'))#>>'{rows,0,id}'
     is distinct from saved->>'retired' then raise exception 'new grant not first'; end if;
  update executor_retired set created_at=created_at-interval '2 days' where user_id=owner_id;
  perform executor_cleanup('claim','{}');
  if not exists(select from executor_retired where id=(saved->>'retired')::uuid)
    then raise exception 'unconfirmed grant expired'; end if;
  if connected_accounts(other_id,'signout_status','{}') ? 'retired'
    then raise exception 'cross-owner retry'; end if;
  if connected_accounts(owner_id,'signout_status','{}')->>'retired' is distinct from saved->>'retired'
    then raise exception 'retry unavailable'; end if;
  update executor_retired set next_try=now()-interval '1 second' where id=(saved->>'retired')::uuid;
  if executor_cleanup('claim',jsonb_build_object('first',saved->>'retired'))#>>'{rows,0,sealed}'
     is distinct from 'third' then raise exception 'retry did not claim the same grant'; end if;
  perform executor_cleanup('finish',jsonb_build_object('ids',jsonb_build_array(saved->>'retired')));
  if exists(select from executor_retired where id=(saved->>'retired')::uuid)
    then raise exception 'confirmed grant retained'; end if;
  if exists(select from account_retries where retired=(saved->>'retired')::uuid)
    then raise exception 'confirmed retry retained'; end if;
  if not (select relrowsecurity from pg_class where oid='public.account_retries'::regclass)
    or has_table_privilege('authenticated','public.account_retries','select,insert,update,delete,truncate,references,trigger')
    or has_table_privilege('anon','public.account_retries','select,insert,update,delete,truncate,references,trigger')
    then raise exception 'retry metadata exposed'; end if;
  delete from auth.users where id=owner_id;
  perform executor_cleanup('claim','{}');
  if exists(select from executor_retired where user_id=owner_id)
    then raise exception 'account deletion retained expired grants'; end if;
end $$;
\if :{?browser_setup}
\else
rollback;
\endif
