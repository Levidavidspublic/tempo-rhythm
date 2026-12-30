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
  -- Both rows share now(). Sort the path first to catch positional wish checks.
  item jsonb:=jsonb_build_object('id','00000000-0000-4000-8000-000000000011','kind','path','content','{"goal":"Garden"}'::jsonb);
  old_item jsonb;
  page_id uuid;
begin
  if has_table_privilege('authenticated','public.part_roadmap','select')
    or has_function_privilege('authenticated','public.part_roadmap_op(uuid,text,jsonb)','execute')
    or has_function_privilege('anon','public.part_roadmap_op(uuid,text,jsonb)','execute')
    then raise exception 'open'; end if;
  insert into public.notes(user_id,title,body,page_type,created_at,updated_at)
    values(a,'Seeds','Plant a seed','plain',1,1) returning id into page_id;
  old_item:=public.part_roadmap_op(a,'save',item)#>'{items,0}';
  if old_item->>'revision' is null
    or public.part_roadmap_op(b,'mine','{}')->'items' is distinct from '[]'::jsonb
    or public.part_roadmap_op(b,'page',jsonb_build_object('id',page_id))->>'error' is distinct from 'missing'
    or public.part_roadmap_op(b,'remove',old_item)->>'error' is distinct from 'conflict'
    or public.part_roadmap_op(b,'save',old_item)->>'error' is distinct from 'conflict'
    or public.part_roadmap_op(a,'save',item)->>'error' is distinct from 'conflict'
    then raise exception 'isolation'; end if;
  perform public.part_roadmap_op(a,'save',old_item);
  if public.part_roadmap_op(a,'remove',old_item)->>'error' is distinct from 'conflict'
    then raise exception 'stale'; end if;
  perform public.part_roadmap_op(a,'save',jsonb_build_object('id','00000000-0000-4000-8000-000000000012','kind','wish','content','{"words":"Blue"}'::jsonb));
  update public.part_roadmap set state='looking' where user_id=a and kind='wish';
  if (select entry->>'state'
      from jsonb_array_elements(public.part_roadmap_op(a,'mine','{}')->'items') entry
      where entry->>'kind'='wish') is distinct from 'looking'
    then raise exception 'wish'; end if;
  update public.account_gate set is_active=false where user_id=a;
  if public.part_roadmap_op(a,'mine','{}')->>'error' is distinct from 'approval'
    then raise exception 'inactive'; end if;
end $$;
reset role;
delete from auth.users where id=:'owner_id';
do $$
begin
  if exists(select from public.part_roadmap where user_id=current_setting('test.a')::uuid)
    then raise exception 'cascade'; end if;
  raise notice 'Roadmap isolation, stale revisions, wishes, inactive access and cascade passed';
end $$;
rollback;
