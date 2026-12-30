\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true,deleted_at=null where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
 a uuid:=current_setting('test.a')::uuid;
 b uuid:=current_setting('test.b')::uuid;
 x jsonb:='{"version":0,"values":{"AI-ALL-ON":"on","AI-COACH-DAY":"0.02","AI-COACH-MONTH":"0.03"}}';
 debit jsonb:='{"version":1,"feature":"COACH","cents":2}';
begin
 if has_table_privilege('authenticated','public.part_controls','select') or
   has_function_privilege('anon','public.part_controls_op(uuid,text,jsonb)','execute') then raise exception 'open'; end if;
 if public.part_controls_op(a,'save',x)->>'version' is distinct from '1' then raise exception 'save'; end if;
 if public.part_controls_op(b,'read','{}')->'values' is distinct from '{}'::jsonb then raise exception 'cross read'; end if;
 if public.part_controls_op(a,'save',x)->>'error' is distinct from 'stale' then raise exception 'overwrite'; end if;
 if public.part_controls_op(a,'reserve',debit)->>'day' is distinct from '2' then raise exception 'reserve'; end if;
 if public.part_controls_op(a,'reserve',debit)->>'error' is distinct from 'rate-limit' then raise exception 'day'; end if;
 update public.part_controls set usage=jsonb_set(usage,'{COACH,day}','0') where user_id=a;
 if public.part_controls_op(a,'reserve',debit)->>'error' is distinct from 'rate-limit' then raise exception 'month'; end if;
 perform public.part_controls_op(b,'save','{"version":0,"values":{"AI-ALL-ON":"on","AI-ALL-DAY":"1","AI-ALL-MONTH":"1","AI-DUMP-DAY":"1","AI-DUMP-MONTH":"1"}}');
 if public.part_controls_op(b,'reserve',debit)->>'day' is distinct from '2' then raise exception 'inherit'; end if;
 if public.part_controls_op(b,'reserve','{"version":1,"feature":"DUMP","cents":99}')->>'error' is distinct from 'rate-limit' then raise exception 'combined day'; end if;
 update public.part_controls set usage=jsonb_set(usage,'{COACH,day}','0') where user_id=b;
 if public.part_controls_op(b,'reserve','{"version":1,"feature":"DUMP","cents":99}')->>'error' is distinct from 'rate-limit' then raise exception 'combined month'; end if;
 perform public.part_controls_op(b,'save','{"version":1,"values":{"AI-ALL-ON":"on","AI-ALL-DAY":"0","AI-COACH-DAY":"1"}}');
 if public.part_controls_op(b,'reserve','{"version":2,"feature":"COACH","cents":1}')->>'error' is distinct from 'rate-limit' then raise exception 'zero'; end if;
 update public.account_gate set is_active=false where user_id=b;
 if public.part_controls_op(b,'save',x)->>'error' is distinct from 'approval' then raise exception 'inactive'; end if;
end $$;
rollback;
