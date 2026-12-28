\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
  a uuid:=current_setting('test.a')::uuid;
  b uuid:=current_setting('test.b')::uuid;
  x jsonb:='{"definition":{"name":"Mine","purpose":"Plan.","layout":"stack","blocks":[{"kind":"number","source":"open","settings":{"limit":5}}]}}';
  r jsonb;
  s jsonb;
begin
  if has_table_privilege('authenticated','public.saved_dashboards','select') or
    has_function_privilege('anon','public.flow_dashboards(uuid,text,jsonb)','execute') then raise exception 'open'; end if;
  s:=public.flow_dashboards(a,'suggest',x||'{"origin":"coach"}');
  if public.flow_dashboards(a,'list','{}')->'boards' is distinct from '[]'::jsonb then raise exception 'auto-save'; end if;
  x:=x||jsonb_build_object('proposal',s->'id');
  if public.flow_dashboards(b,'accept',x)->>'error' is distinct from 'missing' then raise exception 'cross accept'; end if;
  r:=public.flow_dashboards(a,'accept',x);
  if r->>'version' is distinct from '1' then raise exception 'accept %',r; end if;
  if public.flow_dashboards(b,'list','{}')->'boards' is distinct from '[]'::jsonb then raise exception 'cross read'; end if;
  if public.flow_dashboards(b,'save',r)->>'error' is distinct from 'stale' or
    public.flow_dashboards(b,'delete',r)->>'error' is distinct from 'stale' then raise exception 'cross write'; end if;
  s:=public.flow_dashboards(a,'save',jsonb_set(r,'{definition,name}','"Changed"'));
  if public.flow_dashboards(a,'delete',r)->>'error' is distinct from 'stale' then raise exception 'old version'; end if;
  r:=public.flow_dashboards(a,'undo',s);
  if r#>>'{definition,name}' is distinct from 'Mine' then raise exception 'undo'; end if;
  s:=public.flow_dashboards(a,'delete',r);
  if public.flow_dashboards(a,'list','{}')->'boards' is distinct from '[]'::jsonb then raise exception 'delete'; end if;
  if public.flow_dashboards(b,'restore',s)->>'error' is distinct from 'stale' then raise exception 'cross restore'; end if;
  if public.flow_dashboards(a,'restore',s)->>'version' is distinct from '5' then raise exception 'restore'; end if;
  update public.account_gate set is_active=false where user_id=a;
  if public.flow_dashboards(a,'list','{}')->>'error' is distinct from 'approval' then raise exception 'inactive'; end if;
  raise notice 'B reads 0, cannot change, accept, delete or restore A. Undo, stale and inactive checks passed.';
end $$;
rollback;
